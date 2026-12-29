import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, viewChild,
} from '@angular/core';
import { isCircuitKind, isQuantumKind, type CircuitKind, type DeviceKind, type SceneKind } from './device-geometry';
import { drawCircuit } from './flat-circuits';
import { Diagram, diagramHeight, diagramWidth, tone } from './flat-diagram';
import { drawDiffusion, drawQuantum } from './flat-wave';
import { TrPipe } from './i18n';
import type { Result } from './models';
import { ModelInspection } from './model-inspector';
import { DisplayPreferences } from './display-preferences';

export type FlatKind = Exclude<SceneKind, DeviceKind>;

const movingCircuits = new Set<CircuitKind>([
  'led', 'hall', 'single-electron', 'ring', 'zener', 'varactor', 'solar', 'jfet', 'four-probe', 'thin-film',
]);

@Component({
  selector: 'nano-flat-view',
  imports: [TrPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (quantum()) {
      <div class="flat-controls">
        <div class="view-group" role="group" [attr.aria-label]="'2D quantum quantity' | tr">
          <button type="button" [attr.aria-pressed]="!density()" (click)="density.set(false)">{{ 'Wavefunction' | tr }}</button>
          <button type="button" [attr.aria-pressed]="density()" (click)="density.set(true)">{{ 'Probability density' | tr }}</button>
        </div>
        @if (!density()) {
          <button type="button" class="quiet-button" (click)="playing.update(toggle)">
            {{ (playing() ? 'Pause phase' : 'Play phase') | tr }}
          </button>
          <button type="button" class="quiet-button" (click)="resetPhase()">{{ 'Reset phase' | tr }}</button>
        }
      </div>
    }
    <canvas #canvas role="img" [attr.aria-label]="('2D view' | tr) + '. ' + description()"
      [attr.data-model]="kind()" width="560" height="230" (click)="pickPart($event)"></canvas>
    @if (animatedCircuit()) {
      <button type="button" class="quiet-button motion-control" (click)="playing.update(toggle)">
        {{ (playing() ? 'Pause motion' : 'Play motion') | tr }}
      </button>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    canvas { display: block; width: 100%; height: auto; aspect-ratio: 560 / 230; background: #14141d; border: 1px solid var(--border); border-radius: var(--radius); }
    canvas[data-model="sram"] { cursor: crosshair; }
    .flat-controls { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; margin-bottom: 8px; }
    .motion-control { margin-top: 4px; }
  `,
})
export class FlatView {
  readonly kind = input.required<FlatKind>();
  readonly result = input.required<Result>();
  readonly description = input.required<string>();
  protected readonly quantum = computed(() => isQuantumKind(this.kind()));
  protected readonly animatedCircuit = computed(() => {
    const kind = this.kind();
    return isCircuitKind(kind) && movingCircuits.has(kind);
  });
  protected readonly density = signal(false);
  protected readonly toggle = (playing: boolean) => !playing;
  protected readonly playing = signal(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly inspection = inject(ModelInspection);
  private readonly display = inject(DisplayPreferences);
  private readonly width = signal(0);
  private elapsed = 0;
  private lastTime = 0;
  private frame = 0;
  private activeKind?: FlatKind;

  protected pickPart(event: MouseEvent) {
    if (this.kind() !== 'sram') return;
    const canvas = this.canvas().nativeElement;
    const bounds = canvas.getBoundingClientRect();
    const scale = Math.min(canvas.clientWidth / diagramWidth, canvas.clientHeight / diagramHeight);
    const x = (event.clientX - bounds.left - canvas.clientLeft - (canvas.clientWidth - diagramWidth * scale) / 2) / scale;
    const y = (event.clientY - bounds.top - canvas.clientTop - (canvas.clientHeight - diagramHeight * scale) / 2) / scale;
    if (y < 86 || y > 214) return;
    if (Math.abs(x - 184) <= 35) this.inspection.select('sram', 'q');
    if (Math.abs(x - 376) <= 35) this.inspection.select('sram', 'qb');
  }

  constructor() {
    const observer = new ResizeObserver(([entry]) => this.width.set(entry.contentRect.width));
    afterNextRender(() => observer.observe(this.canvas().nativeElement));
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => {
      observer.disconnect();
      cancelAnimationFrame(this.frame);
    });
    effect(() => {
      const kind = this.kind();
      if (kind !== this.activeKind) {
        this.activeKind = kind;
        this.elapsed = 0;
        this.lastTime = 0;
        this.playing.set(this.animatedCircuit() && !this.display.reducedMotion());
      }
    });
    effect(() => {
      if (this.display.reducedMotion()) this.playing.set(false);
    });
    effect(() => {
      this.width();
      this.kind();
      this.result();
      this.density();
      this.playing();
      this.invalidate();
    });
  }

  protected resetPhase() {
    this.elapsed = 0;
    this.playing.set(false);
    this.invalidate();
  }

  private invalidate() {
    if (!this.frame && this.width() > 0) this.frame = requestAnimationFrame(this.paint);
  }

  private readonly paint = (now: number) => {
    this.frame = 0;
    const width = this.width();
    if (width <= 0) return;
    const running = this.playing() && (this.animatedCircuit() || (this.quantum() && !this.density()));
    if (running && this.lastTime) this.elapsed += Math.min((now - this.lastTime) / 1000, 0.06);
    this.lastTime = running ? now : 0;

    const canvas = this.canvas().nativeElement;
    const pixels = Math.max(1, Math.round(width * Math.min(window.devicePixelRatio || 1, 2)));
    const height = Math.max(1, Math.round(pixels * diagramHeight / diagramWidth));
    if (canvas.width !== pixels || canvas.height !== height) {
      canvas.width = pixels;
      canvas.height = height;
    }
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(pixels / diagramWidth, 0, 0, height / diagramHeight, 0, 0);
    context.clearRect(0, 0, diagramWidth, diagramHeight);
    const diagram = new Diagram(context);
    for (let x = 20; x < diagramWidth; x += 20) diagram.path([[x, 0], [x, diagramHeight]], tone.grid, 0.6);
    for (let y = 20; y < diagramHeight; y += 20) diagram.path([[0, y], [diagramWidth, y]], tone.grid, 0.6);

    const kind = this.kind();
    const result = this.result();
    if (isQuantumKind(kind)) drawQuantum(diagram, kind, result, this.density(), this.elapsed * 1.7);
    else if (kind === 'diffusion') drawDiffusion(diagram, result);
    else drawCircuit(diagram, kind, result, this.elapsed);
    if (running) this.invalidate();
  };
}
