import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect,
  computed, inject, input, output, signal, viewChild,
} from '@angular/core';
import type { CursorPositions } from './experiment-state';
import { observationLimit } from './guided-labs';
import { TrPipe } from './i18n';
import { MeasurementImport, type MeasuredData } from './measurement-import';
import { formatNumber, models, type ChartView, type Samples } from './models';
import { LabChart, type PlotSeries } from './plot';
import { sampleAt } from './plot-measurements';
import { fetchSimulation } from './simulation-api';

const model = models.find(item => item.id === 'mosfet')!;
const gate = model.parameters.find(parameter => parameter.key === 'vgs')!;
const drain = model.parameters.find(parameter => parameter.key === 'vds')!;
const threshold = model.parameters.find(parameter => parameter.key === 'threshold')!;
const ratio = model.parameters.find(parameter => parameter.key === 'ratio')!;
const colors = ['#d4b0ff', '#83ddd0', '#ffbe8f', '#9cbfff', '#ffa6d0', '#d5dc95'];
const guideGates = [0.4, 1.2, 1.8, 2.4];
const guideSettings = { gates: guideGates, threshold: threshold.initial, ratio: ratio.initial };
const drainRange = [drain.min, drain.max] as const;
const outputView: ChartView = { ...model.views[0], title: 'NMOS output curves', xRange: drainRange };
const residualView: ChartView = { id: 'nmos-residual', title: 'Current residuals', label: 'Current residuals',
  x: outputView.x, y: 'Measured − simulated (mA)', xRange: drainRange };

interface SweepSettings {
  gates: number[];
  threshold: number;
  ratio: number;
}

interface Curve {
  gate: number;
  color: string;
  samples: Samples;
  saturation?: number;
}

interface SweepRun {
  settings: SweepSettings;
  curves: Curve[];
}

function compare(curve: Curve, measured?: MeasuredData) {
  const points: Samples = { x: [], y: [] };
  const residual: Samples = { x: [], y: [] };
  measured?.x.forEach((x, index) => {
    const simulated = sampleAt(curve.samples, x);
    if (simulated === undefined) return;
    points.x.push(x);
    points.y.push(measured.y[index]);
    residual.x.push(x);
    residual.y.push(measured.y[index] - simulated);
  });
  return { curve, measured, points: points.x.length && measured ? { ...points, name: measured.name } : undefined, residual,
    outside: (measured?.x.length ?? 0) - residual.x.length,
    rmse: residual.x.length ? Math.hypot(...residual.y) / Math.sqrt(residual.x.length) : undefined };
}

@Component({
  selector: 'nano-nmos-characterization',
  imports: [LabChart, MeasurementImport, TrPipe],
  templateUrl: './nmos-characterization.html',
  styleUrl: './nmos-characterization.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NmosCharacterization {
  readonly open = input.required<boolean>();
  readonly observation = input('');
  readonly observationChange = output<string>();
  readonly openLab = output();
  readonly leaveLab = output();
  protected readonly outputView = outputView;
  protected readonly residualView = residualView;
  protected readonly modelEquation = model.equation;
  protected readonly threshold = threshold;
  protected readonly ratio = ratio;
  protected readonly guideGates = [1.2, 1.8];
  protected readonly observationLimit = observationLimit;
  protected readonly format = formatNumber;
  protected readonly gateInput = signal(guideGates.join(', '));
  protected readonly thresholdInput = signal(threshold.initial);
  protected readonly ratioInput = signal(ratio.initial);
  protected readonly prediction = signal<number | undefined>(undefined);
  protected readonly reveal = signal(false);
  protected readonly cursors = signal(false);
  protected readonly guidePositions = signal<CursorPositions | undefined>(undefined);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly run = signal<SweepRun | undefined>(undefined);
  protected readonly hero = signal<Curve[] | undefined>(undefined);
  private readonly activeGate = signal(1.8);
  private readonly overlays = signal<ReadonlyMap<number, MeasuredData>>(new Map());
  protected readonly comparisons = computed(() => this.run()?.curves.map(curve => compare(curve, this.overlays().get(curve.gate))) ?? []);
  protected readonly hasData = computed(() => this.comparisons().some(item => !!item.measured));
  protected readonly selected = computed(() => this.comparisons().find(item => item.curve.gate === this.activeGate()));
  protected readonly familySeries = computed<PlotSeries[]>(() => {
    const selected = this.activeGate();
    return this.comparisons().filter(item => item.curve.gate !== selected).flatMap(({ curve, points }) => {
      const series: PlotSeries[] = [{ samples: curve.samples, color: curve.color }];
      if (points) series.push({ samples: points, color: curve.color, points: true });
      return series;
    });
  });
  protected readonly residuals = computed(() => this.comparisons().filter(item => item.residual.x.length));
  protected readonly primaryResidual = computed(() => {
    const residuals = this.residuals();
    return residuals.find(item => item.curve.gate === this.activeGate()) ?? residuals[0];
  });
  protected readonly residualSeries = computed<PlotSeries[]>(() => this.residuals()
    .filter(item => item !== this.primaryResidual())
    .map(item => ({ samples: item.residual, color: item.curve.color, points: true })));
  protected readonly guideReady = computed(() => {
    const settings = this.run()?.settings;
    return !!settings && settings.threshold === guideSettings.threshold &&
      settings.ratio === guideSettings.ratio && this.guideGates.every(value => settings.gates.includes(value));
  });
  private readonly previewCanvas = viewChild<ElementRef<HTMLCanvasElement>>('preview');
  private readonly title = viewChild<ElementRef<HTMLHeadingElement>>('title');
  private readonly launch = viewChild<ElementRef<HTMLButtonElement>>('launch');
  private readonly familyHeading = viewChild<ElementRef<HTMLHeadingElement>>('familyHeading');
  private returnFocus = false;
  private request?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.abort());
    afterNextRender(() => { void this.sweep(guideSettings); });
    afterRenderEffect({ write: () => {
      const heading = this.title()?.nativeElement;
      if (heading) heading.focus({ preventScroll: true });
      const launch = this.launch()?.nativeElement;
      if (launch && this.returnFocus) {
        this.returnFocus = false;
        launch.focus({ preventScroll: true });
      }
    } });
    afterRenderEffect({ write: () => {
      const canvas = this.previewCanvas()?.nativeElement;
      const curves = this.hero();
      if (!canvas || !curves) return;
      const ctx = canvas.getContext('2d')!;
      const max = Math.max(1, ...curves.map(curve => Math.max(...curve.samples.y)));
      const bottom = canvas.height - 9;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const { samples, color } of curves) {
        ctx.beginPath();
        samples.x.forEach((x, index) => {
          const left = 7 + (canvas.width - 14) * x / drain.max;
          const top = bottom - (bottom - 8) * samples.y[index] / max;
          if (index) ctx.lineTo(left, top);
          else ctx.moveTo(left, top);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    } });
  }

  protected back() {
    this.returnFocus = true;
    this.leaveLab.emit();
  }

  protected selectCurve(value: number) {
    this.activeGate.set(value);
  }

  protected inspect(value: number) {
    this.selectCurve(value);
    this.cursors.set(true);
    this.guidePositions.set({ A: 0.3, B: 1.5 });
    const heading = this.familyHeading()?.nativeElement;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'nearest' });
  }

  protected runGuide() {
    this.gateInput.set(guideGates.join(', '));
    this.thresholdInput.set(guideSettings.threshold);
    this.ratioInput.set(guideSettings.ratio);
    void this.sweep(guideSettings);
  }

  protected submit(event: Event) {
    event.preventDefault();
    const gates = this.gateInput().trim().split(/[\s,;]+/).filter(Boolean).map(Number);
    const unique = [...new Set(gates)].sort((a, b) => a - b);
    if (unique.length < 2 || unique.length > 6 || unique.length !== gates.length ||
        unique.some(value => !Number.isFinite(value) || value < gate.min || value > gate.max)) {
      this.message.set('Enter two to six different gate voltages between 0 and 3 V.');
      return;
    }
    void this.sweep({ gates: unique, threshold: this.thresholdInput(), ratio: this.ratioInput() });
  }

  private async sweep(settings: SweepSettings) {
    if (this.busy()) return;
    const controller = new AbortController();
    this.request = controller;
    this.message.set('');
    this.busy.set(true);
    try {
      const curves = await Promise.all(settings.gates.map(async (vgs, index) => {
        const saturation = Number((vgs - settings.threshold).toPrecision(12));
        const result = await fetchSimulation('mosfet', { vgs, vds: drain.min,
          threshold: settings.threshold, ratio: settings.ratio }, controller.signal);
        return { gate: vgs, samples: result.plots['output'], color: colors[index],
          saturation: saturation > 0 ? saturation : undefined };
      }));
      if (controller.signal.aborted) return;
      if (!settings.gates.includes(this.activeGate())) this.selectCurve(settings.gates[0]);
      this.run.set({ settings, curves });
      if (!this.hero()) this.hero.set(curves);
    } catch (error) {
      if (!controller.signal.aborted) {
        this.message.set(error instanceof TypeError ? 'The Java simulation server is unavailable. Check that it is running, then retry.'
          : error instanceof Error ? error.message : 'NanoLab could not calculate the output curves.');
        controller.abort();
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected setOverlay(gate: number, data: MeasuredData | undefined) {
    const overlays = new Map(this.overlays());
    if (data) overlays.set(gate, data);
    else overlays.delete(gate);
    this.overlays.set(overlays);
  }

  protected loadExample() {
    const selected = this.selected();
    if (!selected?.curve.saturation) return;
    const { curve } = selected;
    const x = curve.samples.x.filter((_, index) => index % 10 === 0);
    // The synthetic points add output conductance above the ideal saturation onset.
    const y = x.map(voltage => sampleAt(curve.samples, voltage)! * (1 + 0.16 * Math.max(0, voltage - curve.saturation!)));
    this.setOverlay(curve.gate, { name: 'Synthetic example', x, y });
  }
}
