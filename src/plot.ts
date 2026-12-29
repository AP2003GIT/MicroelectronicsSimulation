import { I18n, TrPipe } from './i18n';
import type { CursorPositions } from './experiment-state';
import type { MeasuredData } from './measurement-import';
import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { formatNumber, type ChartView, type Samples } from './models';
import { intervalReading, sampleAt } from './plot-measurements';
import { DisplayPreferences } from './display-preferences';

export interface Marker {
  x: number;
  y: number;
}

export interface Band {
  left: number;
  right: number;
  divider?: number;
}

export interface PlotSeries {
  samples: Samples;
  color: string;
  points?: boolean;
}

const guides = [
  { id: 'A', fraction: 0.3, color: '#f4c991' },
  { id: 'B', fraction: 0.7, color: '#9bc8ff' },
] as const;
type CursorId = typeof guides[number]['id'];
type TraceId = 'live' | 'pinned' | 'measured';
const liveColor = '#d4b0ff';
const pinnedColor = '#8ce2d1';
const measuredColor = '#ff9aab';

function darken(color: string) {
  const rgb = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  return rgb ? '#' + rgb.slice(1).map(channel => Math.round(parseInt(channel, 16) * 0.55).toString(16).padStart(2, '0')).join('') : color;
}

@Component({
  imports: [TrPipe],
  selector: 'lab-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './plot.html',
})
export class LabChart {
  protected readonly i18n = inject(I18n);
  private readonly display = inject(DisplayPreferences);
  readonly view = input.required<ChartView>();
  readonly samples = input.required<Samples>();
  readonly band = input<Band>();
  readonly marker = input<Marker>();
  readonly reference = input<Samples>();
  readonly pinned = input<Samples>();
  readonly measured = input<MeasuredData>();
  readonly series = input<readonly PlotSeries[]>([]);
  readonly liveTint = input(liveColor);
  readonly measurementTint = input(measuredColor);
  readonly showLegend = input(true);
  readonly zoomable = input(false);
  private readonly hiddenTraces = signal<{ view: ChartView; keys: TraceId[] } | null>(null);
  private readonly zoom = signal<{ view: ChartView; low: number; high: number } | null>(null);
  protected readonly zoomWindow = computed(() => {
    const state = this.zoom();
    return state?.view === this.view() ? state : { low: 0, high: 1 };
  });
  protected readonly zoomed = computed(() => this.zoomWindow().high - this.zoomWindow().low < 1);
  readonly pointPlot = input(false);
  readonly residualComparison = input(false);
  private readonly measuredCurve = computed<Samples | undefined>(() => {
    const data = this.measured();
    if (!data) return undefined;
    const x: number[] = [];
    const y: number[] = [];
    let repeats = 0;
    for (let index = 0; index < data.x.length; index++) {
      const last = x.length - 1;
      if (data.x[index] === x[last]) {
        repeats++;
        y[last] += (data.y[index] - y[last]) / repeats;
      } else {
        x.push(data.x[index]);
        y.push(data.y[index]);
        repeats = 1;
      }
    }
    return { x, y };
  });
  readonly measuring = input(false);
  readonly restoredPositions = input<CursorPositions | undefined>();
  readonly yRange = input<readonly [number, number]>();
  readonly format = formatNumber;
  private readonly fullDomain = computed<readonly [number, number]>(() => {
    const range = this.view().xRange;
    const { x } = this.samples();
    const pinned = this.pinned()?.x;
    const [start, end] = range ?? [Math.min(x[0], pinned?.[0] ?? x[0]), Math.max(x.at(-1)!, pinned?.at(-1) ?? x.at(-1)!)];
    const measured = this.measured()?.x;
    const left = Math.min(start, measured?.[0] ?? start);
    const right = Math.max(end, measured?.at(-1) ?? end);
    const padding = Math.max(0.5, Math.abs(left) * 0.01);
    return left === right ? [left - padding, right + padding] : [left, right];
  });
  readonly domain = computed<readonly [number, number]>(() => {
    const [start, end] = this.fullDomain();
    const { low, high } = this.zoomWindow();
    return [start + (end - start) * low, start + (end - start) * high];
  });
  private readonly anchors = signal<{ view: ChartView; positions: Record<CursorId, number> } | null>(null);
  readonly measurements = computed(() => {
    if (!this.measuring()) return null;
    const saved = this.anchors();
    const positions = saved?.view === this.view() ? saved.positions : this.initialPositions();
    const samples = this.samples();
    const pinned = this.pinned();
    const measured = this.measuredCurve();
    const stepped = this.view().id === 'charge';
    const [min, max] = this.domain();
    const points = guides.map(guide => {
      const x = Math.min(max, Math.max(min, positions[guide.id]));
      const live = sampleAt(samples, x, stepped);
      const baseline = pinned && sampleAt(pinned, x, stepped);
      const delta = live === undefined || baseline === undefined ? undefined : live - baseline;
      const observed = measured && sampleAt(measured, x);
      return { ...guide, x, live, pinned: baseline, delta, observed,
        measuredDelta: live === undefined || observed === undefined ? undefined
          : this.residualComparison() ? observed - live : live - observed };
    });
    const [a, b] = points;
    const dx = b.x - a.x;
    return { points, dx, live: intervalReading(a.live, b.live, dx), pinned: intervalReading(a.pinned, b.pinned, dx),
      measured: intervalReading(a.observed, b.observed, dx) };
  });
  private readonly cursorIndex = signal(-1);
  readonly cursor = computed<Marker | null>(() => {
    const index = this.cursorIndex();
    const { x, y } = this.samples();
    return index >= 0 && index < x.length ? { x: x[index], y: y[index] } : null;
  });
  readonly keyboardReading = signal('');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly width = signal(0);
  private readonly left = 61;
  private readonly right = 22;
  private drag?: { id: CursorId; pointer: number };

  constructor() {
    effect(() => {
      const restored = this.restoredPositions();
      if (restored) this.anchors.set({ view: untracked(() => this.view()), positions: restored });
    });
    effect(() => {
      if (!this.measuring()) return;
      const view = this.view();
      if (this.anchors()?.view !== view) {
        this.anchors.set({ view, positions: untracked(() => this.initialPositions()) });
      }
    });
    afterRenderEffect({
      read: onCleanup => {
        const canvas = this.canvas().nativeElement;
        const observer = new ResizeObserver(([entry]) => {
          this.width.set(entry.contentRect.width);
        });
        observer.observe(canvas);
        onCleanup(() => observer.disconnect());
      },
    });
    afterRenderEffect({
      write: () => {
        const width = this.width();
        if (width > this.left + this.right) this.render(width);
      },
    });
  }

  protected traceVisible(key: TraceId) {
    const state = this.hiddenTraces();
    return state?.view !== this.view() || !state.keys.includes(key);
  }

  protected toggleTrace(key: TraceId) {
    const state = this.hiddenTraces();
    const keys = state?.view === this.view() ? state.keys : [];
    this.hiddenTraces.set({ view: this.view(), keys: this.traceVisible(key) ? [...keys, key] : keys.filter(id => id !== key) });
  }

  protected changeZoom(inward: boolean) {
    const { low, high } = this.zoomWindow();
    const width = high - low;
    const next = Math.max(1 / 32, Math.min(1, inward ? width / 2 : width * 2));
    this.setZoomWindow((low + high - next) / 2, next);
  }

  protected pan(direction: -1 | 1) {
    const { low, high } = this.zoomWindow();
    this.setZoomWindow(low + direction * (high - low) / 2, high - low);
  }

  protected resetZoom() {
    this.zoom.set(null);
  }

  protected cursorColor(color: string) {
    return this.display.settings().theme === 'light' ? darken(color) : color;
  }

  private setZoomWindow(start: number, width: number) {
    const low = Math.max(0, Math.min(1 - width, start));
    this.zoom.set({ view: this.view(), low, high: low + width });
    this.release();
  }

  inspect(event: PointerEvent) {
    if (this.measuring()) {
      if (this.drag?.pointer === event.pointerId) this.moveCursor(this.drag.id, this.positionAt(event));
      return;
    }
    const { x } = this.samples();
    const target = this.positionAt(event);
    if (!Number.isFinite(target) || target < x[0] || target > x[x.length - 1]) {
      this.cursorIndex.set(-1);
      return;
    }
    let nearest = 0;
    for (let i = 1; i < x.length; i++) {
      if (Math.abs(x[i] - target) < Math.abs(x[nearest] - target)) nearest = i;
    }
    this.cursorIndex.set(nearest);
  }

  navigate(event: KeyboardEvent) {
    if (this.measuring()) return;
    const last = this.samples().x.length - 1;
    let index = this.cursorIndex();
    if (event.key === 'ArrowLeft') index = index < 0 ? Math.floor(last / 2) : Math.max(0, index - 1);
    else if (event.key === 'ArrowRight') index = index < 0 ? Math.floor(last / 2) : Math.min(last, index + 1);
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = last;
    else return;
    event.preventDefault();
    this.cursorIndex.set(index);
    const point = this.cursor()!;
    this.keyboardReading.set(this.i18n.t(this.view().x) + ' ' + this.number(point.x) + ', ' + this.i18n.t(this.view().y) + ' ' + this.number(point.y));
  }

  release() {
    this.cursorIndex.set(-1);
    this.keyboardReading.set('');
  }

  startDrag(event: PointerEvent) {
    const measurements = this.measurements();
    if (!measurements || !event.isPrimary || event.button !== 0) return;
    const x = this.positionAt(event);
    const [min, max] = this.domain();
    if (!Number.isFinite(x) || x < min || x > max) return;
    const [a, b] = measurements.points;
    const id = Math.abs(x - a.x) <= Math.abs(x - b.x) ? a.id : b.id;
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
    this.drag = { id, pointer: event.pointerId };
    this.moveCursor(id, x);
  }

  stopDrag(event: PointerEvent) {
    if (this.drag?.pointer === event.pointerId) this.drag = undefined;
  }

  setCursor(id: CursorId, event: Event) {
    this.moveCursor(id, (event.target as HTMLInputElement).valueAsNumber);
  }

  number(value: number) {
    if (Math.abs(value) < 1e-12) return '0';
    if (Math.abs(value) < 0.001) return value.toExponential(1);
    return value.toLocaleString('en', { maximumFractionDigits: 3 });
  }

  private positionAt(event: PointerEvent) {
    const canvas = this.canvas().nativeElement;
    const pixel = event.clientX - canvas.getBoundingClientRect().left;
    const fraction = (pixel - this.left) / (this.width() - this.left - this.right);
    const [min, max] = this.domain();
    return min + fraction * (max - min);
  }

  private initialPositions(): Record<CursorId, number> {
    const [min, max] = this.domain();
    const { x } = this.samples();
    const pinned = this.pinned()?.x;
    const liveLeft = Math.max(min, x[0]);
    const liveRight = Math.min(max, x[x.length - 1]);
    const comparison = this.measured()?.x ?? pinned;
    const overlapLeft = Math.max(liveLeft, comparison?.[0] ?? liveLeft);
    const overlapRight = Math.min(liveRight, comparison?.at(-1) ?? liveRight);
    const [left, right] = overlapLeft < overlapRight ? [overlapLeft, overlapRight] : [liveLeft, liveRight];
    return { A: left + (right - left) * guides[0].fraction, B: left + (right - left) * guides[1].fraction };
  }

  private moveCursor(id: CursorId, x: number) {
    if (!Number.isFinite(x)) return;
    const [min, max] = this.domain();
    const view = this.view();
    const saved = this.anchors();
    const positions = saved?.view === view ? saved.positions : this.initialPositions();
    this.anchors.set({ view, positions: { ...positions, [id]: Math.min(max, Math.max(min, x)) } });
  }

  cursorPositions(): CursorPositions | undefined {
    const points = this.measurements()?.points;
    return points ? { A: points[0].x, B: points[1].x } : undefined;
  }

  snapshot(title: string, settings: readonly string[], model?: HTMLCanvasElement): HTMLCanvasElement {
    const width = 1000;
    const height = 295;
    const chart = document.createElement('canvas');
    this.render(width, chart, height, 1, true);
    const view = this.view();
    const reads = this.measurements()?.points.map(point => {
      const live = this.i18n.t('Live') + ' ' + this.format(point.live);
      const pinned = this.pinned() ? '  ·  ' + this.i18n.t('Pinned') + ' ' + this.format(point.pinned) : '';
      const observed = this.measured() ? '  ·  ' + this.i18n.t('Measured') + ' ' + this.format(point.observed) : '';
      return point.id + '  ·  ' + this.i18n.t(view.x) + ' ' + this.format(point.x) + '  ·  ' + live + pinned + observed;
    }) ?? [];
    const output = document.createElement('canvas');
    output.width = width;
    const modelScale = model ? Math.min(956 / model.width, 350 / model.height) : 0;
    const modelHeight = model ? Math.ceil(model.height * modelScale) + 16 : 0;
    const measured = this.measured();
    output.height = modelHeight + height + 134 + (settings.length + reads.length + Number(!!measured)) * 23;
    const ctx = output.getContext('2d')!;
    ctx.fillStyle = '#1e162e';
    ctx.fillRect(0, 0, output.width, output.height);
    ctx.fillStyle = '#f5e9ff';
    ctx.font = 'bold 24px "Segoe UI", sans-serif';
    ctx.fillText(title, 22, 38, width - 44);
    if (model) {
      ctx.drawImage(model, 22, 52, model.width * modelScale, model.height * modelScale);
      ctx.translate(0, modelHeight);
    }
    ctx.font = '17px "Segoe UI", sans-serif';
    ctx.fillText(this.i18n.plotTitle(view), 22, 66, width - 44);
    ctx.fillText(this.i18n.t(view.y), 22, 91, width - 44);
    ctx.drawImage(chart, 0, 100);
    ctx.fillText(this.i18n.t(view.x), 22, height + 123, width - 44);
    if (this.traceVisible('live')) {
      ctx.fillStyle = liveColor;
      ctx.fillText('━ ' + this.i18n.t('Live run'), 350, 91, 255);
    }
    if (this.pinned() && this.traceVisible('pinned')) {
      ctx.fillStyle = pinnedColor;
      ctx.fillText('┄ ' + this.i18n.t('Pinned run'), 624, 91, 340);
    }
    ctx.fillStyle = '#e2d3f0';
    const source = measured ? [this.i18n.t('Measured data') + ' · ' + measured.name] : [];
    [...source, ...reads, ...settings].forEach((line, index) => {
      ctx.fillStyle = measured && index === 0 ? measuredColor : '#e2d3f0';
      ctx.fillText(line, 22, height + 146 + index * 23, width - 44);
    });
    return output;
  }

  private render(width: number, canvas = this.canvas().nativeElement, height = canvas.clientHeight,
    dpr = window.devicePixelRatio || 1, snapshot = false) {
    const samples = this.samples();
    const view = this.view();
    const band = this.band();
    const marker = this.marker();
    const reference = this.reference();
    const pinned = this.pinned();
    const measured = this.measured();
    const measurements = this.measurements();
    const cursor = measurements ? null : this.cursor();
    const light = !snapshot && this.display.settings().theme === 'light';
    const color = light ? darken : (value: string) => value;
    const grid = light ? '#ddd1e7' : '#41314f';
    const yRange = this.yRange() ?? view.yRange;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const top = 12;
    const bottom = height - 25;
    const right = width - this.right;
    const [xMin, xMax] = this.domain();
    const pinnedY = pinned?.y ?? [];
    const referenceY = reference?.y ?? [];
    const [start, end] = yRange ?? [Math.min(0, ...samples.y, ...pinnedY, ...referenceY), Math.max(0, ...samples.y, ...pinnedY, ...referenceY)];
    const series = this.series();
    const yMin = Math.min(start, ...(measured?.y ?? []), ...series.map(trace => Math.min(...trace.samples.y)));
    const yMax = Math.max(end, ...(measured?.y ?? []), ...series.map(trace => Math.max(...trace.samples.y)));
    const yStep = this.tickStep(yMax - yMin || 1);
    const low = Math.floor(yMin / yStep) * yStep;
    const high = (Math.ceil(yMax / yStep) || (yMin === 0 ? 5 : 0)) * yStep;
    const toX = (x: number) => this.left + (right - this.left) * (x - xMin) / (xMax - xMin);
    const toY = (y: number) => bottom - (bottom - top) * (y - low) / (high - low);

    if (band) {
      ctx.fillStyle = light ? '#f1e9fc' : '#302143';
      const start = Math.max(this.left, toX(band.left));
      const end = Math.min(right, toX(band.right));
      if (end > start) ctx.fillRect(start, top, end - start, bottom - top);
    }

    ctx.font = (!snapshot && this.display.settings().largeText ? '14px' : '12px') + ' Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = light ? '#493660' : '#d2c2e1';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const ticks = Math.round((high - low) / yStep);
    for (let i = 0; i <= ticks; i++) {
      const value = low + i * yStep;
      const y = toY(value);
      this.line(ctx, this.left, y, right, y, Math.abs(value) < yStep / 100 ? '#a282bd' : grid);
      ctx.fillText(this.number(value), this.left - 10, y);
    }

    ctx.textAlign = 'center';
    const xTicks = width > 460 ? 6 : 4;
    for (let i = 0; i <= xTicks; i++) {
      const value = xMin + i * (xMax - xMin) / xTicks;
      const x = toX(value);
      this.line(ctx, x, top, x, bottom, grid);
      ctx.fillText(this.number(value), x, bottom + 14);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(this.left, top, right - this.left, bottom - top);
    ctx.clip();
    if (band) {
      ctx.setLineDash([4, 4]);
      const boundaries = band.divider === undefined ? [band.left, band.right] : [band.left, band.divider, band.right];
      for (const boundary of boundaries) {
        this.line(ctx, toX(boundary), top, toX(boundary), bottom, '#a67bce');
      }
      ctx.setLineDash([]);
    }
    for (const trace of series) {
      if (trace.points) {
        this.scatter(ctx, trace.samples, toX, toY, color(trace.color));
      } else {
        this.trace(ctx, trace.samples, toX, toY);
        ctx.strokeStyle = color(trace.color);
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }
    }
    const tint = color(this.liveTint());
    const liveVisible = this.traceVisible('live');
    if (liveVisible && this.pointPlot()) {
      this.scatter(ctx, samples, toX, toY, tint);
    } else if (liveVisible) {
      this.trace(ctx, samples, toX, toY, view.id === 'charge');
      if (['field', 'density', 'concentration', 'scattering'].includes(view.id)) {
        ctx.lineTo(toX(samples.x[samples.x.length - 1]), toY(0));
        ctx.lineTo(toX(samples.x[0]), toY(0));
        ctx.closePath();
        ctx.fillStyle = light ? '#e4d4f2' : '#463064';
        ctx.fill();
        this.trace(ctx, samples, toX, toY);
      }
      ctx.strokeStyle = tint;
      ctx.lineWidth = 2.7;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    if (reference) {
      this.trace(ctx, reference, toX, toY);
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = color('#a991be');
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (pinned && this.traceVisible('pinned')) {
      this.trace(ctx, pinned, toX, toY, view.id === 'charge');
      ctx.setLineDash([7, 4]);
      ctx.strokeStyle = color(pinnedColor);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (measured && this.traceVisible('measured')) this.scatter(ctx, measured, toX, toY, color(this.measurementTint()));
    if (liveVisible && marker) this.dot(ctx, toX(marker.x), toY(marker.y), light ? '#231534' : '#ffffff');
    if (liveVisible && cursor && cursor.x >= xMin && cursor.x <= xMax && cursor.y >= low && cursor.y <= high) {
      this.line(ctx, toX(cursor.x), top, toX(cursor.x), bottom, '#bba0d2');
      this.dot(ctx, toX(cursor.x), toY(cursor.y), tint);
    }
    if (measurements) {
      ctx.textBaseline = 'top';
      const [a, b] = measurements.points;
      const close = Math.abs(toX(a.x) - toX(b.x)) < 18;
      for (const point of measurements.points) {
        const x = toX(point.x);
        const labelX = Math.min(right - 8, Math.max(this.left + 8, x));
        const tint = color(point.color);
        this.line(ctx, x, top, x, bottom, tint);
        ctx.fillStyle = tint;
        ctx.fillText(point.id, labelX, top + (close && point.id === 'B' ? 19 : 4));
        if (liveVisible && point.live !== undefined) this.dot(ctx, x, toY(point.live), tint);
        if (this.traceVisible('pinned') && point.pinned !== undefined) this.dot(ctx, x, toY(point.pinned), color(pinnedColor));
        if (this.traceVisible('measured') && point.observed !== undefined) this.dot(ctx, x, toY(point.observed), color(this.measurementTint()));
      }
    }
    ctx.restore();
  }

  private scatter(ctx: CanvasRenderingContext2D, samples: Samples, toX: (x: number) => number,
    toY: (y: number) => number, color: string) {
    ctx.beginPath();
    samples.x.forEach((x, index) => {
      const px = toX(x);
      const py = toY(samples.y[index]);
      ctx.moveTo(px + 3, py);
      ctx.arc(px, py, 3, 0, 2 * Math.PI);
    });
    ctx.fillStyle = color;
    ctx.fill();
  }

  private trace(ctx: CanvasRenderingContext2D, samples: Samples, toX: (x: number) => number,
    toY: (y: number) => number, stepped = false) {
    ctx.beginPath();
    ctx.moveTo(toX(samples.x[0]), toY(samples.y[0]));
    for (let i = 1; i < samples.x.length; i++) {
      if (stepped) ctx.lineTo(toX(samples.x[i]), toY(samples.y[i - 1]));
      ctx.lineTo(toX(samples.x[i]), toY(samples.y[i]));
    }
  }

  private tickStep(range: number) {
    const rough = range / 5;
    const scale = 10 ** Math.floor(Math.log10(rough));
    return ([1, 2, 2.5, 5, 10].find(factor => factor >= rough / scale) ?? 10) * scale;
  }

  private line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private dot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#161025';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
