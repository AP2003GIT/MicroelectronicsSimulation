import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, input, signal, viewChild } from '@angular/core';
import type { ChartView, Samples } from './models';

export interface Marker {
  x: number;
  y: number;
}

export interface Band {
  left: number;
  right: number;
  divider?: number;
}

@Component({
  selector: 'lab-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chart-frame">
      <div class="chart-axis-label">
        <span>{{ view().y }}</span>
        @if (cursor(); as point) {
          <span class="chart-reading">{{ view().x }}: {{ number(point.x) }} · {{ view().y }}: {{ number(point.y) }}</span>
        }
      </div>
      <canvas #canvas tabindex="0" role="img"
        [attr.aria-label]="view().title + '. ' + view().y + ' versus ' + view().x + '. Use left and right arrow keys to inspect points.'"
        (pointermove)="inspect($event)" (pointerleave)="release()" (blur)="release()" (keydown)="navigate($event)">
      </canvas>
      <div class="chart-x-label">{{ view().x }}</div>
      <span class="sr-only" aria-live="polite">{{ keyboardReading() }}</span>
    </div>
  `,
})
export class LabChart {
  readonly view = input.required<ChartView>();
  readonly samples = input.required<Samples>();
  readonly band = input<Band>();
  readonly marker = input<Marker>();
  readonly reference = input<Samples>();
  readonly yRange = input<readonly [number, number]>();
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

  constructor() {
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
        const samples = this.samples();
        const view = this.view();
        const band = this.band();
        const marker = this.marker();
        const cursor = this.cursor();
        const reference = this.reference();
        const yRange = this.yRange() ?? view.yRange;
        if (width > this.left + this.right) this.render(width, samples, view, yRange, band, marker, cursor, reference);
      },
    });
  }

  inspect(event: PointerEvent) {
    const { x } = this.samples();
    const fraction = (event.offsetX - this.left) / (this.width() - this.left - this.right);
    const [left, right] = this.view().xRange ?? [x[0], x[x.length - 1]];
    const target = left + fraction * (right - left);
    if (target < x[0] || target > x[x.length - 1]) {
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
    this.keyboardReading.set(this.view().x + ' ' + this.number(point.x) + ', ' + this.view().y + ' ' + this.number(point.y));
  }

  release() {
    this.cursorIndex.set(-1);
    this.keyboardReading.set('');
  }

  number(value: number) {
    if (Math.abs(value) < 1e-12) return '0';
    if (Math.abs(value) < 0.001) return value.toExponential(1);
    return value.toLocaleString('en', { maximumFractionDigits: 3 });
  }

  private render(width: number, samples: Samples, view: ChartView,
    yRange?: readonly [number, number], band?: Band, marker?: Marker, cursor?: Marker | null, reference?: Samples) {
    const canvas = this.canvas().nativeElement;
    const height = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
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
    const [xMin, xMax] = view.xRange ?? [samples.x[0], samples.x[samples.x.length - 1]];
    const [yMin, yMax] = yRange ?? [Math.min(0, ...samples.y), Math.max(0, ...samples.y)];
    const yStep = this.tickStep(yMax - yMin || 1);
    const low = Math.floor(yMin / yStep) * yStep;
    const high = (Math.ceil(yMax / yStep) || (yMin === 0 ? 5 : 0)) * yStep;
    const toX = (x: number) => this.left + (right - this.left) * (x - xMin) / (xMax - xMin);
    const toY = (y: number) => bottom - (bottom - top) * (y - low) / (high - low);

    if (band) {
      ctx.fillStyle = '#302143';
      ctx.fillRect(toX(band.left), top, toX(band.right) - toX(band.left), bottom - top);
    }

    ctx.font = '12px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#d2c2e1';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const ticks = Math.round((high - low) / yStep);
    for (let i = 0; i <= ticks; i++) {
      const value = low + i * yStep;
      const y = toY(value);
      this.line(ctx, this.left, y, right, y, Math.abs(value) < yStep / 100 ? '#a282bd' : '#41314f');
      ctx.fillText(this.number(value), this.left - 10, y);
    }

    ctx.textAlign = 'center';
    const xTicks = width > 460 ? 6 : 4;
    for (let i = 0; i <= xTicks; i++) {
      const value = xMin + i * (xMax - xMin) / xTicks;
      const x = toX(value);
      this.line(ctx, x, top, x, bottom, '#41314f');
      ctx.fillText(this.number(value), x, bottom + 14);
    }

    if (band) {
      ctx.setLineDash([4, 4]);
      const boundaries = band.divider === undefined ? [band.left, band.right] : [band.left, band.divider, band.right];
      for (const boundary of boundaries) {
        this.line(ctx, toX(boundary), top, toX(boundary), bottom, '#a67bce');
      }
      ctx.setLineDash([]);
    }
    this.trace(ctx, samples, toX, toY, view.id === 'charge');
    if (['field', 'density', 'concentration', 'scattering'].includes(view.id)) {
      ctx.lineTo(toX(samples.x[samples.x.length - 1]), toY(0));
      ctx.lineTo(toX(samples.x[0]), toY(0));
      ctx.closePath();
      ctx.fillStyle = '#463064';
      ctx.fill();
      this.trace(ctx, samples, toX, toY);
    }
    ctx.strokeStyle = '#d4b0ff';
    ctx.lineWidth = 2.7;
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (reference) {
      this.trace(ctx, reference, toX, toY);
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = '#a991be';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (marker) this.dot(ctx, toX(marker.x), toY(marker.y), '#ffffff');
    if (cursor && cursor.x >= xMin && cursor.x <= xMax && cursor.y >= low && cursor.y <= high) {
      this.line(ctx, toX(cursor.x), top, toX(cursor.x), bottom, '#bba0d2');
      this.dot(ctx, toX(cursor.x), toY(cursor.y), '#d4b0ff');
    }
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
