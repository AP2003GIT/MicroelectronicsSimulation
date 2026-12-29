import { I18n, TrPipe } from './i18n';
import {
  afterRenderEffect, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild,
} from '@angular/core';
import type { ExperimentState, PlotSnapshot } from './experiment-state';
import {
  LINE_HEIGHT, MAX_CAPTION_LENGTH, MAX_TEXT_LENGTH, PAPER_HEIGHT, PAPER_WIDTH, TEXT_PAD, paintInk, renderPaper, textLines, webLink,
  type ImageItem, type PaperItem, type Point, type Stroke, type TextItem,
} from './notebook-paper';
import { NotebookStore } from './notebook-store';

type Tool = 'write' | Stroke['tool'];
const margin = 20;
const rasterImage = /^image\/(png|jpe?g|webp|gif|bmp)$/i;

function clipboardLink(plain: string, urls: string) {
  const firstUrl = urls.split(/\r?\n/).map(line => line.trim()).find(line => line && !line.startsWith('#'));
  return webLink(firstUrl) ?? webLink(plain.trim());
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

@Component({
  imports: [TrPipe],
  selector: 'nano-notebook',
  templateUrl: './notebook.html',
  styleUrl: './notebook.css',
  providers: [NotebookStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Notebook {
  readonly pendingSnapshot = input<PlotSnapshot | null>(null);
  readonly restoring = input(false);
  readonly docked = input(false);
  readonly captureAvailable = input(false);
  readonly capture = output<void>();
  readonly closeDock = output<void>();
  readonly openFull = output<void>();
  readonly snapshotHandled = output<void>();
  readonly reopen = output<ExperimentState>();
  private readonly i18n = inject(I18n);
  protected readonly store = inject(NotebookStore);
  protected readonly tools: readonly { id: Tool; label: string }[] = [
    { id: 'write', label: 'Write' },
    { id: 'pen', label: 'Pen' },
    { id: 'highlighter', label: 'Highlighter' },
    { id: 'eraser', label: 'Eraser' },
  ];
  protected readonly colors = [
    { name: 'Graphite', hex: '#282139' },
    { name: 'Purple', hex: '#7547b3' },
    { name: 'Blue', hex: '#275eaa' },
    { name: 'Green', hex: '#237f65' },
    { name: 'Pink', hex: '#bf487a' },
    { name: 'Amber', hex: '#c57821' },
  ];
  protected readonly pageWidth = PAPER_WIDTH;
  protected readonly pageHeight = PAPER_HEIGHT;
  protected readonly maxText = MAX_TEXT_LENGTH;
  protected readonly scale = signal(1);
  protected readonly tool = signal<Tool>('write');
  private readonly textColor = signal('#282139');
  private readonly inkColor = signal('#282139');
  protected readonly color = computed(() => this.tool() === 'write' ? this.textColor() : this.inkColor());
  protected readonly size = signal(5);
  protected readonly selected = signal<string | undefined>(undefined);
  protected readonly dragPreview = signal<{ id: string; point: Point } | undefined>(undefined);
  protected readonly notice = signal('');
  protected readonly dockDrafts = signal<Partial<Record<string, string>>>({});
  protected readonly dockNoteLimit = 800;
  protected readonly dockItems = computed(() => (this.store.active()?.items ?? [])
    .filter(item => item.kind === 'text' || item.kind === 'image' && !!item.snapshot).slice(-3));
  private readonly dockHeading = viewChild<ElementRef<HTMLHeadingElement>>('dockHeading');
  protected readonly exporting = signal(false);
  protected readonly reportOpen = signal(false);
  protected readonly reportSelection = signal<ReadonlySet<string>>(new Set());
  protected readonly reportMessage = signal('');
  protected readonly captionLimit = MAX_CAPTION_LENGTH;
  protected readonly reportPapers = computed(() => {
    const active = this.store.active();
    const saved = this.store.papers();
    return active ? [active, ...saved.filter(entry => entry.id !== active.id)] : saved;
  });
  protected readonly selectedItem = computed(() => this.store.active()?.items.find(item => item.id === this.selected()));
  protected readonly canAddSnapshot = computed(() => {
    const snapshot = this.pendingSnapshot();
    if (!snapshot || !this.store.active() || this.store.conflict()) return false;
    return this.nextPosition().y + this.snapshotSize(snapshot).height <= PAPER_HEIGHT - margin;
  });
  protected readonly paperStatus = computed(() => this.store.saving() ? 'Saving…'
    : this.store.dirty() ? 'Unsaved changes' : 'Saved on this device');
  private readonly fit = viewChild<ElementRef<HTMLDivElement>>('fit');
  private readonly board = viewChild<ElementRef<HTMLDivElement>>('board');
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('ink');
  private readonly focusItem = signal<string | undefined>(undefined);
  private drawFrame = 0;
  private ink?: { pointer: number; stroke: Stroke };
  private drag?: { pointer: number; item: PaperItem; origin: Point };

  constructor() {
    afterRenderEffect({ write: () => this.dockHeading()?.nativeElement.focus() });
    afterRenderEffect({
      read: onCleanup => {
        const fit = this.fit()?.nativeElement;
        if (!fit) return;
        const observer = new ResizeObserver(([entry]) => {
          if (entry.contentRect.width) this.scale.set(Math.min(1, entry.contentRect.width / PAPER_WIDTH));
        });
        observer.observe(fit);
        onCleanup(() => observer.disconnect());
      },
    });
    afterRenderEffect({
      write: () => {
        this.redraw();
        const id = this.focusItem();
        if (!id) return;
        const editor = this.board()?.nativeElement.querySelector<HTMLElement>('[data-item-id="' + CSS.escape(id) + '"]');
        if (editor) {
          editor.focus({ preventScroll: true });
          if (editor instanceof HTMLTextAreaElement) editor.setSelectionRange(editor.value.length, editor.value.length);
          this.focusItem.set(undefined);
        }
      },
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.drawFrame));
    void this.store.initialize();
  }

  protected newPaper() {
    this.resetSelection();
    void this.store.create();
  }

  protected addDockNote(id: string) {
    if (this.store.busy() || this.store.active()?.id !== id) return;
    const text = this.dockDrafts()[id]?.trim();
    if (!text) return;
    const position = this.nextPosition();
    const width = Math.min(580, PAPER_WIDTH - position.x - margin);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const height = Math.max(48, textLines(ctx, text, width - 2 * TEXT_PAD).length * LINE_HEIGHT + 2 * TEXT_PAD);
    if (position.y + height > PAPER_HEIGHT - margin) {
      this.notice.set('Make room on this paper or use a new paper.');
      return;
    }
    this.addText(position, text);
    this.focusItem.set(undefined);
    this.dockDrafts.update(drafts => ({ ...drafts, [id]: '' }));
    this.notice.set('Note added to paper.');
  }

  protected writeDockDraft(id: string, text: string) {
    this.dockDrafts.update(drafts => ({ ...drafts, [id]: text }));
  }

  protected async addSnapshot(newPaper: boolean) {
    const snapshot = this.pendingSnapshot();
    if (!snapshot || this.store.busy()) return;
    if (newPaper ? !(await this.store.create(snapshot.title.slice(0, 80))) : !this.canAddSnapshot()) return;
    const item: ImageItem = {
      kind: 'image', id: crypto.randomUUID(), source: snapshot.source,
      ...this.nextPosition(), ...this.snapshotSize(snapshot),
      snapshot: { title: snapshot.title, state: snapshot.state },
    };
    this.chooseTool('write');
    this.store.edit(paper => ({ ...paper, items: [...paper.items, item] }));
    this.selected.set(item.id);
    this.snapshotHandled.emit();
    const saved = await this.store.save();
    if (saved && this.docked()) this.notice.set('Plot and settings added to paper.');
  }

  private snapshotSize(snapshot: PlotSnapshot) {
    const scale = Math.min(648 / snapshot.width, 700 / snapshot.height, 1);
    return { width: Math.round(snapshot.width * scale), height: Math.round(snapshot.height * scale) };
  }

  protected openPaper(id: string) {
    this.resetSelection();
    void this.store.open(id);
  }

  protected deletePaper() {
    const title = this.store.active()?.title.trim() || this.i18n.t('Untitled paper');
    if (!window.confirm(this.i18n.t('Delete “{title}” from your notebook?', { title }))) return;
    this.resetSelection();
    void this.store.remove();
  }

  protected rename(title: string) {
    this.store.edit(paper => paper.title === title ? paper : { ...paper, title }, 'title');
  }

  protected chooseTool(tool: Tool) {
    this.tool.set(tool);
    if (tool !== 'write') this.selected.set(undefined);
  }

  protected chooseColor(color: string) {
    if (this.tool() !== 'write') {
      this.inkColor.set(color);
      return;
    }
    this.textColor.set(color);
    const item = this.selectedItem();
    if (item?.kind === 'text') this.updateItem({ ...item, color });
  }

  protected selectItem(item: PaperItem) {
    if (this.tool() !== 'write') return;
    this.selected.set(item.id);
    if (item.kind === 'text') this.textColor.set(item.color);
  }

  protected paperClick(event: MouseEvent) {
    if (event.target !== this.board()?.nativeElement || this.tool() !== 'write' || this.store.busy()) return;
    this.addText(this.point(event), '');
  }

  protected writeFromKeyboard(event: Event) {
    if (event.target !== this.board()?.nativeElement || this.store.busy()) return;
    event.preventDefault();
    this.chooseTool('write');
    this.addText(this.nextPosition(), '');
  }

  protected writeText(item: TextItem, event: Event) {
    const field = event.target as HTMLTextAreaElement;
    field.style.height = '0';
    const height = clamp(field.scrollHeight + 2, 48, PAPER_HEIGHT - item.y);
    field.style.height = '';
    this.updateItem({ ...item, text: field.value, height }, item.id);
  }

  protected removeItem() {
    const id = this.selected();
    if (!id) return;
    this.store.edit(paper => ({ ...paper, items: paper.items.filter(item => item.id !== id) }));
    this.selected.set(undefined);
    this.board()?.nativeElement.focus({ preventScroll: true });
  }

  protected paste(event: ClipboardEvent) {
    const clipboard = event.clipboardData;
    if (!clipboard || !this.store.active() || this.store.busy() ||
        event.target instanceof HTMLInputElement || (event.target as HTMLElement | null)?.closest('.capture-entry')) return;
    const image = Array.from(clipboard.files).find(file => file.type.startsWith('image/'))
      ?? Array.from(clipboard.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
    if (image) {
      event.preventDefault();
      void this.insertImage(image);
      return;
    }
    const text = clipboard.getData('text/plain');
    const link = clipboardLink(text, clipboard.getData('text/uri-list'));
    if (link && (!(event.target instanceof HTMLTextAreaElement) || !event.target.value)) {
      event.preventDefault();
      this.insertLink(link);
      return;
    }
    if (event.target instanceof HTMLTextAreaElement) return;
    if (!text) return;
    event.preventDefault();
    this.insertText(text);
  }

  protected async pasteClipboard() {
    const id = this.store.active()?.id;
    if (!id || this.store.busy()) return;
    this.notice.set('');
    try {
      const items = await navigator.clipboard.read();
      const image = items.find(item => item.types.some(type => rasterImage.test(type)));
      if (image) {
        const type = image.types.find(type => rasterImage.test(type))!;
        const blob = await image.getType(type);
        if (this.store.active()?.id === id && !this.store.busy()) await this.insertImage(blob);
        return;
      }
      const [plain, urls] = await Promise.all(['text/plain', 'text/uri-list'].map(async type => {
        const item = items.find(item => item.types.includes(type));
        return item ? (await item.getType(type)).text() : '';
      }));
      if (this.store.active()?.id !== id || this.store.busy()) return;
      const link = clipboardLink(plain, urls);
      if (link) this.insertLink(link);
      else if (plain) this.insertText(plain);
      else this.notice.set('Copy a screenshot, link, or text to paste.');
    } catch {
      if (this.store.active()?.id !== id || this.store.busy()) return;
      this.board()?.nativeElement.focus({ preventScroll: true });
      this.notice.set('Press Ctrl+V to paste onto the paper.');
    }
  }

  protected openLink(event: MouseEvent, url: string) {
    const desktop = (window as Window & { chrome?: { webview?: { postMessage(message: string): void } } }).chrome?.webview;
    if (!desktop) return;
    event.preventDefault();
    desktop.postMessage('notebook-link:' + url);
  }

  protected chooseImage(field: HTMLInputElement) {
    const image = field.files?.[0];
    if (image) void this.insertImage(image);
    field.value = '';
  }

  protected beginInk(event: PointerEvent) {
    const tool = this.tool();
    if (tool === 'write' || !event.isPrimary || event.button !== 0 || this.store.busy() || this.ink) return;
    (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);
    const width = tool === 'highlighter' ? Math.max(16, 3 * this.size())
      : tool === 'eraser' ? Math.max(22, 3 * this.size()) : this.size();
    this.ink = { pointer: event.pointerId, stroke: { tool, width, color: this.inkColor(), points: [this.point(event)] } };
    this.queueDraw();
  }

  protected moveInk(event: PointerEvent) {
    if (this.ink?.pointer !== event.pointerId) return;
    const points = this.ink.stroke.points;
    const point = this.point(event);
    const last = points[points.length - 1];
    if (Math.hypot(point.x - last.x, point.y - last.y) < 0.8) return;
    points.push(point);
    this.queueDraw();
  }

  protected endInk(event: PointerEvent, cancelled = false) {
    if (this.ink?.pointer !== event.pointerId) return;
    const { stroke } = this.ink;
    this.ink = undefined;
    if (!cancelled) this.store.edit(paper => ({ ...paper, strokes: [...paper.strokes, stroke] }));
    this.queueDraw();
  }

  protected undoInk() {
    this.store.edit(paper => ({ ...paper, strokes: paper.strokes.slice(0, -1) }));
  }

  protected startMove(event: PointerEvent, item: PaperItem) {
    if (!event.isPrimary || event.button !== 0 || this.store.busy()) return;
    this.selectItem(item);
    this.drag = { pointer: event.pointerId, item, origin: this.point(event) };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected moveItem(event: PointerEvent) {
    if (this.drag?.pointer !== event.pointerId) return;
    const { item, origin } = this.drag;
    const point = this.point(event);
    this.dragPreview.set({ id: item.id, point: this.boundItem(item, item.x + point.x - origin.x, item.y + point.y - origin.y) });
  }

  protected endMove(event: PointerEvent, cancelled = false) {
    if (this.drag?.pointer !== event.pointerId) return;
    const preview = this.dragPreview();
    if (!cancelled && preview) this.updateItem({ ...this.drag.item, ...preview.point });
    this.drag = undefined;
    this.dragPreview.set(undefined);
  }

  protected nudge(event: KeyboardEvent, item: PaperItem) {
    const offsets: Record<string, Point> = {
      ArrowLeft: { x: -4, y: 0 }, ArrowRight: { x: 4, y: 0 },
      ArrowUp: { x: 0, y: -4 }, ArrowDown: { x: 0, y: 4 },
    };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    const step = event.shiftKey ? 4 : 1;
    this.updateItem({ ...item, ...this.boundItem(item, item.x + offset.x * step, item.y + offset.y * step) });
  }

  protected shortcut(event: KeyboardEvent) {
    if (event.key === 'Delete' && this.selectedItem() && !this.store.busy() &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
      event.preventDefault();
      this.removeItem();
      return;
    }
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      event.preventDefault();
      this.history(key === 'y' || event.shiftKey);
    } else if (key === 's') {
      event.preventDefault();
      void this.store.save();
    }
  }

  protected history(redo: boolean) {
    this.store.stepHistory(redo);
    if (!this.selectedItem()) this.selected.set(undefined);
  }

  protected editCaption(item: ImageItem, value: string) {
    this.updateItem({ ...item, caption: value.slice(0, MAX_CAPTION_LENGTH) }, 'caption:' + item.id);
  }

  protected openReport() {
    const active = this.store.active();
    this.reportSelection.set(new Set(active ? [active.id] : []));
    this.reportMessage.set('');
    this.reportOpen.set(true);
  }

  protected selectReportPaper(id: string, checked: boolean) {
    const selection = new Set(this.reportSelection());
    if (checked) selection.add(id);
    else selection.delete(id);
    this.reportSelection.set(selection);
  }

  protected async downloadReport() {
    const ids = this.reportPapers().filter(paper => this.reportSelection().has(paper.id)).map(paper => paper.id);
    if (!ids.length || this.exporting()) return;
    this.exporting.set(true);
    this.reportMessage.set('');
    try {
      const { createLabReport } = await import('./notebook-report');
      const pdf = await createLabReport(ids, id => this.store.reportPaper(id), label => this.i18n.t(label));
      this.downloadFile(pdf, 'NanoLab lab report.pdf');
      this.reportOpen.set(false);
    } catch {
      this.reportMessage.set('NanoLab could not export this lab report.');
    } finally {
      this.exporting.set(false);
    }
  }

  protected async download() {
    const paper = this.store.active();
    if (!paper || this.exporting()) return;
    this.exporting.set(true);
    this.notice.set('');
    try {
      const canvas = await renderPaper(paper);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error();
      this.downloadFile(blob, (paper.title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '-') || 'NanoLab paper') + '.png');
    } catch {
      this.notice.set('NanoLab could not export this paper.');
    } finally {
      this.exporting.set(false);
    }
  }

  private downloadFile(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private addText(position: Point, text: string) {
    const x = clamp(position.x, margin, PAPER_WIDTH - 112);
    const y = clamp(position.y, 42, PAPER_HEIGHT - 68);
    const width = Math.min(580, PAPER_WIDTH - x - margin);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const height = clamp(textLines(ctx, text, width - 2 * TEXT_PAD).length * LINE_HEIGHT + 2 * TEXT_PAD, 48, PAPER_HEIGHT - y - 2);
    const item: TextItem = { kind: 'text', id: crypto.randomUUID(), x, y, width, height, text, color: this.textColor() };
    this.appendItem(item);
  }

  private insertText(text: string) {
    this.notice.set('');
    const position = this.nextPosition();
    if (position.y + 48 > PAPER_HEIGHT - margin) {
      this.notice.set('Make room on this paper or use a new paper.');
      return;
    }
    this.addText(position, text.slice(0, MAX_TEXT_LENGTH));
  }

  private insertLink(url: string) {
    const position = this.pastePosition();
    const width = 540;
    const height = 48;
    if (position.y + height > PAPER_HEIGHT - margin) {
      this.notice.set('Make room on this paper or use a new paper.');
      return;
    }
    this.notice.set('');
    this.appendItem({ kind: 'link', id: crypto.randomUUID(), url, width, height,
      ...this.boundItem({ width, height }, position.x, position.y) }, position.replace);
  }

  private async insertImage(file: Blob) {
    const id = this.store.active()?.id;
    if (!id) return;
    this.notice.set('');
    if (!rasterImage.test(file.type) || file.size > 20 * 1024 * 1024) {
      this.notice.set('Choose a raster image smaller than 20 MB.');
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (this.store.active()?.id !== id || this.store.busy()) return;
      const factor = Math.min(1, 1400 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * factor));
      canvas.height = Math.max(1, Math.round(image.height * factor));
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      const source = canvas.toDataURL('image/webp', 0.9);
      if (source.length > 2_000_000) {
        this.notice.set('Try a smaller image.');
        return;
      }
      const position = this.pastePosition();
      const room = PAPER_HEIGHT - margin - position.y;
      if (room < Math.min(96, image.height)) {
        this.notice.set('Make room on this paper or use a new paper.');
        return;
      }
      const display = Math.min(1, 570 / image.width, 570 / image.height, room / image.height);
      const width = Math.max(1, image.width * display);
      const height = Math.max(1, image.height * display);
      const item: ImageItem = { kind: 'image', id: crypto.randomUUID(), source, width, height,
        ...this.boundItem({ width, height }, position.x, position.y) };
      this.appendItem(item, position.replace);
    } catch {
      this.notice.set('NanoLab could not open that image.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private appendItem(item: PaperItem, replace?: string) {
    this.chooseTool('write');
    this.store.edit(paper => ({ ...paper, items: [...paper.items.filter(existing => existing.id !== replace), item] }));
    this.selected.set(item.id);
    this.focusItem.set(item.id);
  }

  private updateItem(replacement: PaperItem, group?: string) {
    this.store.edit(paper => ({ ...paper, items: paper.items.map(item => item.id === replacement.id ? replacement : item) }), group);
  }

  private point(event: MouseEvent): Point {
    const rect = this.board()!.nativeElement.getBoundingClientRect();
    const x = (event.clientX - rect.left) / this.scale();
    const y = (event.clientY - rect.top) / this.scale();
    return { x: Math.round(clamp(x, 0, PAPER_WIDTH) * 10) / 10, y: Math.round(clamp(y, 0, PAPER_HEIGHT) * 10) / 10 };
  }

  private nextPosition(): Point {
    const items = this.store.active()?.items ?? [];
    return { x: 56, y: Math.max(55, ...items.map(item => item.y + item.height + 22)) };
  }

  private pastePosition(): Point & { replace?: string } {
    const item = this.selectedItem();
    return item?.kind === 'text' && !item.text ? { x: item.x, y: item.y, replace: item.id } : this.nextPosition();
  }

  private boundItem(item: { width: number; height: number }, x: number, y: number): Point {
    return { x: clamp(x, margin, PAPER_WIDTH - item.width), y: clamp(y, 32, PAPER_HEIGHT - item.height) };
  }

  private resetSelection() {
    this.chooseTool('write');
    this.selected.set(undefined);
    this.focusItem.set(undefined);
    this.notice.set('');
  }

  private queueDraw() {
    if (this.drawFrame) return;
    this.drawFrame = requestAnimationFrame(() => {
      this.drawFrame = 0;
      this.redraw();
    });
  }

  private redraw() {
    const canvas = this.canvas()?.nativeElement;
    const paper = this.store.active();
    if (canvas && paper) paintInk(canvas, paper.strokes, this.ink?.stroke);
  }
}
