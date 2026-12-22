import { computed, Injectable, signal } from '@angular/core';
import { decodePaper, type Paper } from './notebook-paper';

export interface PaperSummary {
  id: string;
  title: string;
  updatedAt: number;
}

const endpoint = '/api/notebook';

@Injectable()
export class NotebookStore {
  readonly papers = signal<PaperSummary[]>([]);
  readonly active = signal<Paper | undefined>(undefined);
  readonly busy = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly conflict = signal(false);
  private readonly saved = signal<Paper | undefined>(undefined);
  private readonly past = signal<Paper[]>([]);
  private readonly future = signal<Paper[]>([]);
  readonly dirty = computed(() => !!this.active() && this.active() !== this.saved());
  readonly canUndo = computed(() => this.past().length > 0 && !this.busy());
  readonly canRedo = computed(() => this.future().length > 0 && !this.busy());
  private editGroup?: string;
  private revision?: string;
  private timer?: ReturnType<typeof setTimeout>;
  private inFlight?: Promise<boolean>;

  async initialize() {
    this.busy.set(true);
    this.error.set('');
    try {
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error('NanoLab could not open the notebook.');
      const papers: PaperSummary[] = await response.json();
      this.papers.set(papers);
      if (papers.length) await this.load(papers[0].id);
    } catch (error) {
      this.report(error);
    } finally {
      this.busy.set(false);
    }
  }

  async open(id: string) {
    if (id === this.active()?.id || this.busy()) return;
    this.busy.set(true);
    try {
      if (await this.save()) await this.load(id);
    } catch (error) {
      this.report(error);
    } finally {
      this.busy.set(false);
    }
  }

  async create(title = '') {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      if (!(await this.save())) return false;
      this.start({ version: 1, id: crypto.randomUUID(), title, items: [], strokes: [] });
      this.schedule();
      return true;
    } finally {
      this.busy.set(false);
    }
  }

  edit(edit: (paper: Paper) => Paper, group?: string) {
    const paper = this.active();
    if (!paper || this.busy()) return;
    const next = edit(paper);
    if (next === paper) return;
    if (!group || group !== this.editGroup) this.past.update(history => [...history.slice(-29), paper]);
    this.editGroup = group;
    this.future.set([]);
    this.active.set(next);
    this.schedule();
  }

  endEdit() { this.editGroup = undefined; }

  stepHistory(redo: boolean) {
    const current = this.active();
    if (!current || this.busy()) return;
    const from = redo ? this.future : this.past;
    const to = redo ? this.past : this.future;
    const previous = from().at(-1);
    if (!previous) return;
    from.update(entries => entries.slice(0, -1));
    to.update(entries => [...entries, current]);
    this.endEdit();
    this.active.set(previous);
    this.schedule();
  }

  private clearHistory() {
    this.endEdit();
    this.past.set([]);
    this.future.set([]);
  }

  async save(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.inFlight) return (await this.inFlight) && this.save();
    const paper = this.active();
    if (!paper || paper === this.saved()) return true;
    if (this.conflict()) return false;
    this.saving.set(true);
    this.error.set('');
    const request = this.persist(paper);
    this.inFlight = request;
    try {
      return await request;
    } finally {
      this.inFlight = undefined;
      this.saving.set(false);
    }
  }

  async saveCopy() {
    const paper = this.active();
    if (!paper || this.saving() || this.busy()) return;
    this.start({ ...paper, id: crypto.randomUUID(), title: ('Copy of ' + (paper.title.trim() || 'Untitled paper')).slice(0, 80) });
    await this.save();
  }

  async remove() {
    const paper = this.active();
    if (!paper || this.busy()) return;
    clearTimeout(this.timer);
    this.busy.set(true);
    try {
      if (this.inFlight && !(await this.inFlight)) return;
      if (this.revision) {
        const response = await fetch(endpoint + '/' + paper.id, { method: 'DELETE', headers: { 'If-Match': this.revision } });
        if (response.status === 412) this.conflict.set(true);
        if (!response.ok) throw new Error(await this.failure(response, 'NanoLab could not delete the paper.'));
      }
      this.papers.update(papers => papers.filter(item => item.id !== paper.id));
      this.active.set(undefined);
      this.saved.set(undefined);
      this.clearHistory();
      this.revision = undefined;
      this.conflict.set(false);
      this.error.set('');
      const next = this.papers()[0];
      if (next) await this.load(next.id);
    } catch (error) {
      this.report(error);
    } finally {
      this.busy.set(false);
    }
  }

  async reportPaper(id: string) {
    const active = this.active();
    return active?.id === id ? active : (await this.readPaper(id)).paper;
  }

  private async readPaper(id: string) {
    const response = await fetch(endpoint + '/' + id);
    if (!response.ok) throw new Error(await this.failure(response, 'NanoLab could not open this paper.'));
    const revision = response.headers.get('ETag');
    if (!revision) throw new Error('The saved paper version could not be read.');
    return { paper: decodePaper(await response.json(), id), revision };
  }

  private async load(id: string) {
    const { paper, revision } = await this.readPaper(id);
    this.start(paper, revision);
    this.saved.set(paper);
  }

  private start(paper: Paper, revision?: string) {
    this.revision = revision;
    this.clearHistory();
    this.saved.set(undefined);
    this.active.set(paper);
    this.conflict.set(false);
    this.error.set('');
  }

  private async persist(paper: Paper): Promise<boolean> {
    try {
      const headers = new Headers({ 'Content-Type': 'application/json' });
      headers.set(this.revision ? 'If-Match' : 'If-None-Match', this.revision ?? '*');
      const title = new URLSearchParams({ title: paper.title }).toString();
      const response = await fetch(endpoint + '/' + paper.id + '?' + title, {
        method: 'PUT',
        headers,
        body: JSON.stringify(paper),
      });
      if (response.status === 412) this.conflict.set(true);
      if (!response.ok) throw new Error(await this.failure(response, 'NanoLab could not save this paper.'));
      const revision = response.headers.get('ETag');
      if (!revision) throw new Error('NanoLab could not confirm the saved paper version.');
      const entry: PaperSummary = await response.json();
      this.revision = revision;
      this.saved.set(paper);
      this.papers.update(papers => [entry, ...papers.filter(item => item.id !== entry.id)]);
      return true;
    } catch (error) {
      this.report(error);
      return false;
    }
  }

  private schedule() {
    clearTimeout(this.timer);
    if (!this.conflict()) this.timer = setTimeout(() => void this.save(), 450);
  }

  private async failure(response: Response, fallback: string): Promise<string> {
    const responseBody = await response.json().catch(() => null);
    return typeof responseBody?.error === 'string' ? responseBody.error : fallback;
  }

  private report(error: unknown) {
    this.error.set(error instanceof Error ? error.message : 'NanoLab could not access the notebook.');
  }
}
