import { NgTemplateOutlet } from '@angular/common';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { DeviceSection } from './device-section';
import { CircuitView } from './circuit-view';
import { downloadCsv } from './csv';
import { isCircuitKind } from './device-geometry';
import { I18n, languages, TrPipe } from './i18n';
import { DiffusionView } from './diffusion-view';
import { appVersion, decodeExperiment, type CursorPositions, type ExperimentState, type PlotSnapshot } from './experiment-state';
import { Notebook } from './notebook';
import { ParameterSweep } from './parameter-sweep';
import modelChecks from './model-checks.json';
import { SavedExperiments } from './saved-experiments';
import { QuantumView } from './quantum-view';
import { LabChart, type Band, type Marker } from './plot';
import { defaults, formatNumber, models, type ModelId, type Parameter, type Result } from './models';

const superscripts: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const searchText = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

interface PinnedRun {
  values: Readonly<Record<string, number>>;
  result: Result;
}

type WorkbenchView = 'model' | 'plot' | 'split' | 'guide';

@Component({
  selector: 'nano-lab',
  imports: [NgTemplateOutlet, LabChart, DeviceSection, QuantumView, DiffusionView, CircuitView, Notebook, SavedExperiments, ParameterSweep, TrPipe],
  templateUrl: './lab.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class NanoLab {
  readonly i18n = inject(I18n);
  readonly languages = languages;
  readonly experimentQuery = signal('');
  readonly notebookOpen = signal(false);
  readonly notebookVisited = signal(false);
  readonly experimentGroups = computed(() => {
    const words = searchText(this.experimentQuery()).trim().split(/\s+/);
    const groups = new Map<string, typeof models>();
    for (const entry of models) {
      const searchable = searchText([entry.title, entry.category, this.i18n.t(entry.title), this.i18n.t(entry.category)].join(' '));
      if (!words.every(word => searchable.includes(word))) continue;
      const group = groups.get(entry.category);
      if (group) group.push(entry);
      else groups.set(entry.category, [entry]);
    }
    return [...groups].map(([category, entries]) => ({ category, entries }));
  });
  readonly model = signal(models[0]);
  readonly compactWorkbench = signal(false);
  readonly splitAvailable = signal(false);
  readonly requestedView = signal<WorkbenchView | null>(null);
  readonly workbenchView = computed<WorkbenchView>(() => {
    const requested = this.requestedView();
    if (requested && (requested !== 'split' || this.splitAvailable())) return requested;
    return this.splitAvailable() ? 'split' : 'model';
  });
  readonly workbenchViews: readonly { value: WorkbenchView; label: string }[] = [
    { value: 'model', label: 'Model' }, { value: 'plot', label: 'Plot' },
    { value: 'split', label: 'Split view' }, { value: 'guide', label: 'Guide' },
  ];
  readonly values = signal(defaults(models[0]));
  readonly viewId = signal(models[0].views[0].id);
  readonly reading = signal<Result | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly measuring = signal(false);
  readonly restoring = signal(false);
  readonly experimentMessage = signal('');
  readonly pendingSnapshot = signal<PlotSnapshot | null>(null);
  readonly restoredPositions = signal<CursorPositions | undefined>(undefined);
  private readonly chart = viewChild<LabChart>('experimentChart');
  private readonly sidebarCatalog = viewChild<ElementRef<HTMLElement>>('sidebarCatalog');
  private readonly parameterDrawer = viewChild<ElementRef<HTMLDialogElement>>('parameterDrawer');
  readonly currentExperiment = computed<ExperimentState | null>(() => {
    if (this.loading() || this.playing() || this.restoring() || !this.reading()) return null;
    const pinned = this.pinnedRun();
    return {
      version: 1, appVersion, modelId: this.model().id, plotId: this.viewId(), values: { ...this.values() },
      baseline: pinned ? { ...pinned.values } : undefined,
      cursors: this.chart()?.cursorPositions(),
    };
  });
  private readonly pinnedRuns = signal<ReadonlyMap<ModelId, PinnedRun>>(new Map());
  readonly pinnedRun = computed(() => this.pinnedRuns().get(this.model().id));
  readonly format = formatNumber;
  readonly referenceCheck = computed(() => {
    const model = this.model();
    const check = modelChecks[model.id];
    return { ...check, metricInfo: model.metrics.find(metric => metric.key === check.metric)! };
  });
  readonly sectionKind = computed(() => {
    const id = this.model().id;
    return id === 'pn' || id === 'mosfet' || id === 'moscap' || id === 'bjt' ? id : null;
  });
  readonly quantumKind = computed(() => {
    const id = this.model().id;
    return id === 'well' || id === 'tunneling' || id === 'oscillator' ? id : null;
  });
  readonly circuitKind = computed(() => {
    const id = this.model().id;
    return isCircuitKind(id) ? id : null;
  });
  readonly playing = signal(false);
  readonly view = computed(() => this.model().views.find(view => view.id === this.viewId())!);
  readonly samples = computed(() => this.reading()?.plots[this.viewId()]);
  readonly pinnedSamples = computed(() => this.pinnedRun()?.result.plots[this.viewId()]);
  readonly sweep = computed(() => {
    const model = this.model();
    const parameter = model.parameters.find(parameter => parameter.key === model.playback.key)!;
    return { parameter, end: model.playback.end ?? parameter.max };
  });
  readonly band = computed<Band | undefined>(() => {
    const result = this.reading();
    if (!result) return undefined;
    switch (this.model().id) {
      case 'pn': return { left: -result.metrics['xp'], right: result.metrics['xn'], divider: 0 };
      case 'well': return { left: 0, right: this.values()['width'] };
      case 'tunneling':
        if (this.viewId() === 'scattering') return { left: 0, right: this.values()['barrierWidth'] };
        break;
    }
    return undefined;
  });
  readonly reference = computed(() => {
    const plots = this.reading()?.plots;
    switch (this.viewId()) {
      case 'concentration': return plots?.['initial'];
      case 'amplifierOutput': return plots?.['amplifierInput'];
      case 'drudeCycle': return plots?.['drudeField'];
      default: return undefined;
    }
  });
  readonly fluxRange = computed<readonly [number, number] | undefined>(() => {
    const limit = Math.max(this.reading()?.metrics['fluxLimit'] ?? 0, this.pinnedRun()?.result.metrics['fluxLimit'] ?? 0);
    return this.viewId() === 'flux' && limit ? [-limit, limit] : undefined;
  });
  readonly marker = computed<Marker | undefined>(() => {
    const result = this.reading();
    if (!result || this.loading()) return undefined;
    const operatingPoint = this.view().marker;
    if (operatingPoint) {
      const source = operatingPoint.fromMetric ? result.metrics : this.values();
      return { x: source[operatingPoint.x], y: result.metrics[operatingPoint.y] };
    }
    if (this.model().id === 'mosfet') {
      return {
        x: this.viewId() === 'output' ? this.values()['vds'] : this.values()['vgs'],
        y: result.metrics['current'],
      };
    }
    if (this.viewId() === 'transmission') {
      return { x: this.values()['energy'], y: result.metrics['transmission'] };
    }
    if (this.model().id === 'moscap') {
      const key = this.viewId() === 'capacitance' ? 'cv' : 'depletionWidth';
      return { x: this.values()['gate'], y: result.metrics[key] };
    }
    if (this.model().id === 'bjt') {
      const key = this.viewId() === 'bjtOutput' ? 'vce' : 'vbe';
      return { x: this.values()[key], y: result.metrics['collector'] };
    }
    if (this.model().id === 'photodiode' && this.viewId() === 'photoCurrent') {
      return { x: this.values()['bias'], y: result.metrics['current'] };
    }
    if (this.model().id === 'inverter') {
      const key = this.viewId() === 'inverterOutput' ? 'output' : 'current';
      return { x: result.metrics['input'], y: result.metrics[key] };
    }
    if (this.viewId() === 'ledPower') return { x: this.values()['current'], y: result.metrics['power'] };
    if (this.viewId() === 'hallSweep') return { x: this.values()['field'], y: result.metrics['hallVoltage'] };
    if (this.viewId() === 'conductance') return { x: this.values()['gateCharge'], y: result.metrics['conductance'] };
    return undefined;
  });
  private readonly saved = new Map<ModelId, Record<string, number>>();
  private timer?: ReturnType<typeof setTimeout>;
  private request?: AbortController;
  private restoreRequest?: AbortController;
  private frame = 0;
  private playbackId = 0;

  constructor() {
    this.i18n.connect(workspace => workspace === 'notebook' ? this.openNotebook() : this.closeNotebook());
    const destroy = inject(DestroyRef);
    const compact = window.matchMedia('(max-width: 760px)');
    const split = window.matchMedia('(min-width: 1080px)');
    const resizeWorkbench = () => {
      this.compactWorkbench.set(compact.matches);
      this.splitAvailable.set(split.matches);
    };
    resizeWorkbench();
    compact.addEventListener('change', resizeWorkbench);
    split.addEventListener('change', resizeWorkbench);
    destroy.onDestroy(() => {
      compact.removeEventListener('change', resizeWorkbench);
      split.removeEventListener('change', resizeWorkbench);
    });
    afterRenderEffect({
      mixedReadWrite: () => {
        this.model();
        this.experimentGroups();
        if (this.notebookOpen()) return;
        const catalog = this.sidebarCatalog()?.nativeElement;
        const active = catalog?.querySelector('[aria-current="page"]');
        if (!catalog || !active || !catalog.clientHeight) return;
        const pane = catalog.getBoundingClientRect();
        const item = active.getBoundingClientRect();
        if (item.bottom > pane.bottom) catalog.scrollTop += item.bottom - pane.bottom;
        else if (item.top < pane.top) catalog.scrollTop -= pane.top - item.top;
      },
    });
    this.schedule(0);
  }

  select(id: ModelId) {
    this.closeNotebook();
    if (id === this.model().id) return;
    const next = models.find(model => model.id === id)!;
    this.saved.set(this.model().id, this.values());
    this.model.set(next);
    this.requestedView.set(null);
    this.values.set(this.saved.get(id) ?? defaults(next));
    this.restoredPositions.set(undefined);
    this.viewId.set(next.views[0].id);
    this.reading.set(null);
    this.schedule(0);
    window.scrollTo(0, 0);
  }

  openNotebook() {
    if (this.notebookOpen()) return;
    this.closeParameters();
    this.restoredPositions.set(this.chart()?.cursorPositions());
    this.pause();
    this.notebookVisited.set(true);
    this.notebookOpen.set(true);
    window.scrollTo(0, 0);
  }

  closeNotebook() {
    if (!this.notebookOpen()) return;
    this.notebookOpen.set(false);
    window.scrollTo(0, 0);
  }

  openParameters() {
    this.parameterDrawer()?.nativeElement.showModal();
  }

  closeParameters() {
    this.parameterDrawer()?.nativeElement.close();
  }

  reset() {
    this.values.set(defaults(this.model()));
    this.selectPlot(this.model().views[0].id);
    this.schedule(0);
  }

  applyPreset(values: Record<string, number>) {
    this.values.set({ ...defaults(this.model()), ...values });
    this.schedule(0);
  }

  loadReferenceCheck() {
    this.applyPreset(this.referenceCheck().inputs);
    this.requestedView.set(null);
    window.scrollTo(0, 0);
  }

  adjust(key: string, event: Event) {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    this.values.update(current => ({ ...current, [key]: value }));
    this.schedule(32, true);
  }

  retry() {
    this.schedule(0);
  }

  selectPlot(id: string) {
    if (id !== this.viewId()) this.restoredPositions.set(undefined);
    this.viewId.set(id);
  }

  sendToNotebook() {
    const chart = this.chart();
    const state = this.currentExperiment();
    if (!chart || !state) return;
    const title = this.i18n.t(this.model().title);
    const settings = this.model().parameters.map(parameter => {
      const current = this.parameterText(parameter, state.values[parameter.key]);
      const baseline = state.baseline && this.parameterText(parameter, state.baseline[parameter.key]);
      return this.i18n.t(parameter.name) + ' · ' + current + (baseline ? '  |  ' + this.i18n.t('Pinned') + ' ' + baseline : '');
    });
    const snapshot = chart.snapshot(title, settings);
    this.pendingSnapshot.set({
      title, state, source: snapshot.toDataURL('image/png'), width: snapshot.width, height: snapshot.height,
    });
    this.openNotebook();
  }

  async restoreExperiment(saved: ExperimentState) {
    this.cancelRestore();
    this.pause();
    this.experimentMessage.set('');
    const controller = new AbortController();
    this.restoreRequest = controller;
    this.restoring.set(true);
    try {
      const state = decodeExperiment(saved);
      const [result, baseline] = await Promise.all([
        this.fetchSimulation(state.modelId, state.values, controller.signal),
        state.baseline ? this.fetchSimulation(state.modelId, state.baseline, controller.signal) : undefined,
      ]);
      if (controller.signal.aborted) return;
      const previous = this.model();
      if (previous.id !== state.modelId) this.saved.set(previous.id, this.values());
      this.request?.abort();
      clearTimeout(this.timer);
      this.timer = undefined;
      this.model.set(models.find(model => model.id === state.modelId)!);
      this.requestedView.set(this.splitAvailable() ? 'split' : 'plot');
      this.selectPlot(state.plotId);
      this.values.set(state.values);
      const pins = new Map(this.pinnedRuns());
      if (baseline && state.baseline) pins.set(state.modelId, { values: state.baseline, result: baseline });
      else pins.delete(state.modelId);
      this.pinnedRuns.set(pins);
      this.restoredPositions.set(state.cursors ? { ...state.cursors } : undefined);
      this.measuring.set(!!state.cursors);
      this.reading.set(result);
      this.loading.set(false);
      this.error.set('');
      this.closeNotebook();
      if (state.appVersion !== appVersion) this.experimentMessage.set('This experiment was recalculated in the current NanoLab version.');
    } catch {
      if (!controller.signal.aborted) this.experimentMessage.set('NanoLab could not restore the experiment in this version.');
    } finally {
      if (this.restoreRequest === controller) this.cancelRestore();
    }
  }

  private cancelRestore() {
    this.restoreRequest?.abort();
    this.restoreRequest = undefined;
    this.restoring.set(false);
  }

  pinRun() {
    const result = this.reading();
    if (!result || this.loading()) return;
    const runs = new Map(this.pinnedRuns());
    runs.set(this.model().id, { values: { ...this.values() }, result });
    this.pinnedRuns.set(runs);
  }

  clearPinnedRun() {
    const runs = new Map(this.pinnedRuns());
    runs.delete(this.model().id);
    this.pinnedRuns.set(runs);
  }

  togglePlayback() {
    if (this.playing()) {
      this.pause();
      return;
    }
    if (this.loading() || this.error()) return;
    const { parameter, end } = this.sweep();
    const current = this.values()[parameter.key];
    const start = current >= end ? parameter.min : current;
    const startTime = performance.now();
    const duration = 6500;
    const playbackId = ++this.playbackId;
    let lastRequestTime = -Infinity;
    this.playing.set(true);

    const tick = async (now: number) => {
      if (playbackId !== this.playbackId) return;
      const progress = Math.max(0, Math.min(1, (now - startTime) / duration));
      const approximate = start + (end - start) * progress;
      const steps = Math.round((approximate - parameter.min) / parameter.step);
      const value = progress === 1 ? end
        : Math.min(end, Number((parameter.min + steps * parameter.step).toFixed(8)));
      if (value !== this.values()[parameter.key] && (now - lastRequestTime >= 40 || progress === 1)) {
        lastRequestTime = now;
        const ok = await this.simulate({ ...this.values(), [parameter.key]: value }, true);
        if (playbackId !== this.playbackId) return;
        if (!ok) {
          this.pause();
          return;
        }
      }
      if (progress === 1) this.pause();
      else this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  rewind() {
    const { parameter } = this.sweep();
    this.values.update(values => ({ ...values, [parameter.key]: parameter.min }));
    this.schedule(0);
  }

  private pause() {
    if (!this.playing()) return;
    this.playbackId++;
    cancelAnimationFrame(this.frame);
    this.request?.abort();
    this.playing.set(false);
  }

  private schedule(delay: number, coalesce = false) {
    this.cancelRestore();
    this.pause();
    this.error.set('');
    this.loading.set(true);
    if (coalesce && this.timer !== undefined) return;
    clearTimeout(this.timer);
    if (!coalesce) this.request?.abort();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.request?.abort();
      void this.simulate(this.values());
    }, delay);
  }

  private async simulate(values: Record<string, number>, playback = false): Promise<boolean> {
    const controller = new AbortController();
    this.request = controller;
    try {
      const result = await this.fetchSimulation(this.model().id, values, controller.signal);
      if (controller.signal.aborted) return false;
      if (playback) this.values.set(values);
      this.reading.set(result);
      return true;
    } catch (error) {
      if (controller.signal.aborted || this.timer !== undefined) return false;
      this.reading.set(null);
      this.error.set(error instanceof TypeError
        ? 'Could not reach the Java simulation server. Check that it is running, then retry.'
        : error instanceof Error ? error.message : 'Simulation failed.');
      return false;
    } finally {
      if (!playback && !controller.signal.aborted && this.timer === undefined) this.loading.set(false);
    }
  }

  private async fetchSimulation(model: ModelId, values: Record<string, number>, signal: AbortSignal): Promise<Result> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) params.set(key, String(value));
    const response = await fetch('/api/simulations/' + model + '?' + params, { signal });
    if (!response.ok) {
      const body = response.headers.get('content-type')?.includes('application/json') ? await response.json() : {};
      throw new Error(body.error ?? 'The Java simulation server is unavailable. Check that it is running, then retry.');
    }
    return response.json();
  }

  parameterText(parameter: Parameter, value: number) {
    const choice = parameter.choices?.[value - parameter.min];
    if (choice) return this.i18n.t(choice);
    if (parameter.logarithmic) {
      const exponent = Math.floor(value);
      const base = (10 ** (value - exponent)).toLocaleString('en', { maximumFractionDigits: 2 });
      const power = String(exponent).split('').map(digit => superscripts[digit]).join('');
      return base + ' × 10' + power + ' ' + parameter.unit;
    }
    return [this.format(value), parameter.unit].filter(Boolean).join(' ');
  }

  download() {
    const samples = this.samples();
    if (!samples || this.loading()) return;
    const view = this.view();
    downloadCsv('nanolab-' + this.model().id + '-' + view.id + '.csv', [view.x, view.y],
      samples.x.map((x, i) => [x, samples.y[i]]));
  }
}

bootstrapApplication(NanoLab).catch(console.error);
