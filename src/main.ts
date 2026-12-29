import { NgTemplateOutlet } from '@angular/common';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { DeviceSection } from './device-section';
import { CircuitView } from './circuit-view';
import { downloadCsv } from './csv';
import { isCircuitKind } from './device-geometry';
import { I18n, languages, TrPipe } from './i18n';
import { DiffusionView } from './diffusion-view';
import { appVersion, decodeExperiment, type CursorPositions, type ExperimentState, type PlotSnapshot } from './experiment-state';
import { Notebook } from './notebook';
import { ParameterEntry, sliderStep } from './parameter-entry';
import { ParameterSweep } from './parameter-sweep';
import { ParameterGrid } from './parameter-grid';
import { MeasurementImport, type MeasuredData } from './measurement-import';
import { metricDefinitions } from './metric-definitions';
import { DisplayPreferences } from './display-preferences';
import { SimulationHistory } from './simulation-history';
import { ModelInspector } from './model-inspector';
import { NmosCharacterization } from './nmos-characterization';
import { fetchSimulation } from './simulation-api';
import { guidedLabs, guideSteps, observationLimit, observeLab, type GuideResult, type LabReading, type LabStep, type SramStep } from './guided-labs';
import modelChecks from './model-checks.json';
import { SavedExperiments } from './saved-experiments';
import { QuantumView } from './quantum-view';
import { LabChart, type Band, type Marker } from './plot';
import { defaults, formatNumber, models, type ModelId, type Parameter, type Result } from './models';
import { captureModel } from './workbench-capture';
import { readWorkbench, recentLimit, splitMax, splitMin, workbenchViews, type RecentExperiment, type WorkbenchView } from './workbench-session';

const superscripts: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const searchText = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
const experimentGoals = [
  { view: 'model', label: 'See a device work', models: ['pn', 'mosfet', 'bjt', 'moscap', 'diffusion', 'well'] },
  { view: 'plot', label: 'Measure a curve', models: ['mosfet', 'photodiode', 'tunneling', 'rc-filter', 'hall'] },
  { view: 'guide', label: 'Try a guided lab', models: ['sram', ...Object.keys(guidedLabs)] },
] as const;
type ExperimentGoal = typeof experimentGoals[number];

interface PinnedRun {
  values: Readonly<Record<string, number>>;
  result: Result;
}

@Component({
  selector: 'nano-lab',
  imports: [NgTemplateOutlet, LabChart, DeviceSection, QuantumView, DiffusionView, CircuitView, Notebook, SavedExperiments, ParameterEntry, ParameterSweep, ParameterGrid, MeasurementImport, ModelInspector, NmosCharacterization, TrPipe],
  templateUrl: './lab.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.focus-active]': 'focusView() !== null',
    '(document:keydown.escape)': 'escapeFocus($event)',
    '(window:pointerup)': 'endSliderDrag($event)',
    '(window:pointercancel)': 'endSliderDrag($event)',
    '(window:blur)': 'sliderDrag = undefined',
  },
})
class NanoLab {
  readonly i18n = inject(I18n);
  readonly display = inject(DisplayPreferences);
  readonly history = new SimulationHistory();
  protected sliderDrag?: { pointer: number; key: string };
  readonly goals = experimentGoals;
  readonly browseGoal = signal<ExperimentGoal | null>(null);
  readonly languages = languages;
  readonly experimentQuery = signal('');
  readonly homeOpen = signal(true);
  readonly notebookOpen = signal(false);
  readonly notebookDocked = signal(false);
  readonly notebookVisited = signal(false);
  readonly characterizationOpen = signal(false);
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
  readonly goalGroups = computed(() => {
    const goal = this.browseGoal();
    const groups = this.experimentGroups();
    if (!goal) return groups;
    const ids: readonly string[] = goal.models;
    return groups.map(({ category, entries }) => ({ category, entries: entries.filter(entry => ids.includes(entry.id)) }))
      .filter(group => group.entries.length);
  });
  readonly model = signal(models[0]);
  readonly compactWorkbench = signal(false);
  readonly splitAvailable = signal(false);
  readonly requestedView = signal<WorkbenchView | null>('model');
  readonly focusView = signal<'model' | 'plot' | null>(null);
  readonly metricDetail = signal<string | null>(null);
  readonly metricGlossary = computed(() => metricDefinitions[this.model().id]);
  readonly modelThreeD = signal(false);
  readonly splitBalance = signal(50);
  readonly splitMin = splitMin;
  readonly splitMax = splitMax;
  readonly sliderStep = sliderStep;
  private readonly resizePointer = signal<number | null>(null);
  private readonly sessionReady = signal(false);
  private readonly recent = signal<RecentExperiment[]>([]);
  private readonly favorites = signal<ModelId[]>([]);
  readonly favoriteExperiments = computed(() => this.favorites().map(id => models.find(model => model.id === id)!));
  readonly isFavorite = computed(() => this.favorites().includes(this.model().id));
  readonly lastExperiment = computed(() => models.find(model => model.id === this.recent()[0]?.modelId));
  readonly starterExperiments = (['pn', 'mosfet', 'well'] as const).map(id => models.find(model => model.id === id)!);
  readonly recentExperiments = computed(() => this.experimentQuery().trim() ? []
    : this.recent().map(run => models.find(model => model.id === run.modelId)!));
  readonly workbenchView = computed<WorkbenchView>(() => {
    const requested = this.requestedView();
    if (requested && (requested !== 'split' || this.splitAvailable())) return requested;
    return this.splitAvailable() ? 'split' : 'model';
  });
  readonly workbenchViews = workbenchViews;
  readonly values = signal(defaults(models[0]));
  readonly viewId = signal(models[0].views[0].id);
  private readonly overlays = signal(new Map<string, MeasuredData>());
  private readonly overlayKey = computed(() => this.model().id + ':' + this.viewId());
  readonly measured = computed(() => this.overlays().get(this.overlayKey()));
  readonly reading = signal<Result | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly measuring = signal(false);
  readonly restoring = signal(false);
  readonly experimentMessage = signal('');
  readonly pendingSnapshot = signal<PlotSnapshot | null>(null);
  readonly activeLab = signal<LabStep | null>(null);
  readonly prediction = signal<'holds' | 'flips' | null>(null);
  readonly sramBenchmarks = signal<Partial<Record<SramStep, { q: number; qb: number }>>>({});
  readonly guidedSteps = computed(() => guideSteps(this.model()));
  readonly guidedLab = computed(() => guidedLabs[this.model().id]);
  readonly guidePredictions = signal<Partial<Record<ModelId, string>>>({});
  readonly guideResults = signal<Partial<Record<LabReading, GuideResult>>>({});
  readonly guideNotes = signal<Partial<Record<ModelId, string>>>({});
  readonly observationLimit = observationLimit;
  readonly restoredPositions = signal<CursorPositions | undefined>(undefined);
  private readonly chart = viewChild<LabChart>('experimentChart');
  private readonly modelPane = viewChild<ElementRef<HTMLElement>>('modelPane');
  private readonly sidebarCatalog = viewChild<ElementRef<HTMLElement>>('sidebarCatalog');
  private readonly parameterDrawer = viewChild<ElementRef<HTMLDialogElement>>('parameterDrawer');
  private readonly pageHeading = viewChild<ElementRef<HTMLHeadingElement>>('pageHeading');
  private readonly focusToggle = viewChild<ElementRef<HTMLButtonElement>>('focusToggle');
  private readonly notesToggle = viewChild<ElementRef<HTMLButtonElement>>('notesToggle');
  private readonly focusPage = signal(false);
  private readonly moveFocusToToggle = signal(false);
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
  readonly metricChanges = computed(() => {
    const baseline = this.pinnedRun()?.result.metrics;
    const current = this.reading()?.metrics;
    if (!baseline || !current) return [];
    return this.model().metrics.flatMap(metric => {
      const live = current[metric.key];
      const pinned = baseline[metric.key];
      const delta = live - pinned;
      const tolerance = 8 * Number.EPSILON * Math.max(Math.abs(live), Math.abs(pinned));
      if (!Number.isFinite(delta) || Math.abs(delta) <= tolerance) return [];
      return [{
        name: metric.name,
        change: Math.abs(delta),
        increased: delta > 0,
        unit: metric.unit === '%' || metric.unit === '% of peak' ? 'percentage points' : metric.unit,
      }];
    });
  });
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
    const destroy = inject(DestroyRef);
    const compact = window.matchMedia('(max-width: 760px)');
    const split = window.matchMedia('(min-width: 1080px)');
    const resizeWorkbench = () => {
      this.compactWorkbench.set(compact.matches);
      this.splitAvailable.set(split.matches);
      if (!split.matches) this.resizePointer.set(null);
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
        if (this.homeOpen() || this.notebookOpen() || this.characterizationOpen()) return;
        const catalog = this.sidebarCatalog()?.nativeElement;
        const active = catalog?.querySelector('[aria-current="page"]');
        if (!catalog || !active || !catalog.clientHeight) return;
        const pane = catalog.getBoundingClientRect();
        const item = active.getBoundingClientRect();
        if (item.bottom > pane.bottom) catalog.scrollTop += item.bottom - pane.bottom;
        else if (item.top < pane.top) catalog.scrollTop -= pane.top - item.top;
      },
    });
    afterRenderEffect({ write: () => {
      const heading = this.pageHeading()?.nativeElement;
      if (heading && this.focusPage()) {
        heading.focus({ preventScroll: true });
        this.focusPage.set(false);
      }
    } });
    afterRenderEffect({ write: () => {
      const toggle = this.focusToggle()?.nativeElement;
      if (toggle && this.moveFocusToToggle()) {
        toggle.focus({ preventScroll: true });
        this.moveFocusToToggle.set(false);
      }
    } });
    effect(() => {
      if (!this.sessionReady()) return;
      const playing = this.playing();
      const resizing = this.resizePointer() !== null;
      let recent = untracked(this.recent);
      if (!playing && !resizing && !this.homeOpen() && !this.notebookOpen() && !this.characterizationOpen()) {
        const modelId = this.model().id;
        const entry: RecentExperiment = { modelId, values: this.values(), plotId: this.viewId(),
          view: this.requestedView(), threeD: this.modelThreeD() };
        recent = [entry, ...recent.filter(item => item.modelId !== modelId)].slice(0, recentLimit);
        this.recent.set(recent);
      }
      this.i18n.saveWorkbench(JSON.stringify({
        version: 1, recent, favorites: this.favorites(), guideNotes: this.guideNotes(),
        balance: resizing ? untracked(this.splitBalance) : this.splitBalance(), display: this.display.settings(),
      }));
    });
    this.i18n.connect(workspace => workspace === 'notebook' ? this.openNotebook() : this.goHome(), data => {
      if (this.sessionReady()) return;
      const { recent, favorites, balance, guideNotes, display } = readWorkbench(data);
      this.recent.set(recent);
      this.favorites.set(favorites);
      this.splitBalance.set(balance);
      this.guideNotes.set(guideNotes);
      this.display.settings.set(display);
      if (recent[0]) {
        this.reading.set(null);
        this.loadWorkbenchModel(models.find(model => model.id === recent[0].modelId)!, recent[0]);
        this.homeOpen.set(false);
      }
      this.sessionReady.set(true);
      this.schedule(0);
    });
    // The current browser build can also be served by an older desktop host.
    if (!this.sessionReady()) this.schedule(0);
  }

  openCatalog(dialog: HTMLDialogElement, goal: ExperimentGoal | null = null) {
    this.experimentQuery.set('');
    this.browseGoal.set(goal);
    dialog.showModal();
  }

  select(id: ModelId, initialView?: WorkbenchView) {
    this.experimentQuery.set('');
    this.showExperiment();
    if (id === this.model().id) {
      if (initialView) this.requestedView.set(initialView);
      if (!this.reading() && !!this.error()) this.schedule(0);
      return;
    }
    const next = models.find(model => model.id === id)!;
    this.saved.set(this.model().id, this.values());
    this.loadWorkbenchModel(next, this.recent().find(entry => entry.modelId === id));
    if (initialView) this.requestedView.set(initialView);
    this.activeLab.set(null);
    this.restoredPositions.set(undefined);
    this.reading.set(null);
    this.schedule(0);
    window.scrollTo(0, 0);
  }

  private loadWorkbenchModel(next: typeof models[number], recent?: RecentExperiment) {
    this.sliderDrag = undefined;
    this.model.set(next);
    this.metricDetail.set(null);
    this.requestedView.set(recent ? recent.view : 'model');
    this.modelThreeD.set(recent?.threeD ?? !['pn', 'mosfet', 'moscap'].includes(next.id));
    this.values.set(this.saved.get(next.id) ?? recent?.values ?? defaults(next));
    this.viewId.set(recent?.plotId ?? next.views[0].id);
  }

  openNotebook() {
    if (this.notebookOpen()) return;
    this.closeParameters();
    this.rememberPlot();
    this.pause();
    this.resizePointer.set(null);
    this.focusView.set(null);
    this.notebookDocked.set(false);
    this.notebookVisited.set(true);
    this.notebookOpen.set(true);
    window.scrollTo(0, 0);
  }

  closeNotebook() {
    if (!this.notebookOpen()) return;
    this.notebookOpen.set(false);
    window.scrollTo(0, 0);
  }

  toggleNotes() {
    if (this.notebookDocked()) {
      this.notebookDocked.set(false);
      this.notesToggle()?.nativeElement.focus();
      return;
    }
    this.notebookVisited.set(true);
    this.notebookDocked.set(true);
  }

  goHome(focus = true) {
    this.closeParameters();
    this.rememberPlot();
    this.pause();
    this.experimentQuery.set('');
    this.focusView.set(null);
    this.notebookDocked.set(false);
    this.homeOpen.set(true);
    this.characterizationOpen.set(false);
    this.closeNotebook();
    this.focusPage.set(focus);
    window.scrollTo(0, 0);
  }

  private showExperiment() {
    this.focusView.set(null);
    this.homeOpen.set(false);
    this.characterizationOpen.set(false);
    this.closeNotebook();
    this.focusPage.set(true);
    window.scrollTo(0, 0);
  }

  private rememberPlot() {
    const chart = this.chart();
    if (chart) this.restoredPositions.set(chart.cursorPositions());
  }

  openCharacterization() {
    this.closeParameters();
    this.closeNotebook();
    this.rememberPlot();
    this.pause();
    this.focusView.set(null);
    this.characterizationOpen.set(true);
    window.scrollTo(0, 0);
  }

  openParameters() {
    this.parameterDrawer()?.nativeElement.showModal();
  }

  closeParameters() {
    this.parameterDrawer()?.nativeElement.close();
  }

  dismissOnBackdrop(event: MouseEvent, dialog: HTMLDialogElement) {
    if (event.target === dialog) dialog.close();
  }

  toggleFavorite() {
    const id = this.model().id;
    this.favorites.update(ids => ids.includes(id) ? ids.filter(favorite => favorite !== id) : [...ids, id]);
  }

  toggleMetricDetail(key: string) {
    this.metricDetail.update(open => open === key ? null : key);
  }

  changeWorkbenchView(view: WorkbenchView) {
    if (this.focusView() && (view === 'model' || view === 'plot')) {
      this.focusView.set(view);
      window.scrollTo(0, 0);
      return;
    }
    this.focusView.set(null);
    this.requestedView.set(view);
  }

  toggleFocus() {
    this.closeParameters();
    this.resizePointer.set(null);
    const initialView = this.workbenchView() === 'plot' ? 'plot' : 'model';
    this.notebookDocked.set(false);
    this.focusView.set(this.focusView() ? null : initialView);
    this.moveFocusToToggle.set(true);
    window.scrollTo(0, 0);
  }

  escapeFocus(event: Event) {
    if (!this.focusView() || event.defaultPrevented) return;
    event.preventDefault();
    this.toggleFocus();
  }

  reset() {
    this.activeLab.set(null);
    this.applySettings(defaults(this.model()), this.model().views[0].id);
    this.schedule(0);
  }

  applyPreset(values: Record<string, number>) {
    this.activeLab.set(null);
    this.applySettings({ ...defaults(this.model()), ...values });
    this.schedule(0);
  }

  openGridCell(values: Record<string, number>) {
    this.applyPreset(values);
    this.requestedView.set(this.splitAvailable() ? 'split' : 'plot');
    window.scrollTo(0, 0);
  }

  startLab(step: LabStep) {
    const { parameter } = this.sweep();
    this.applyPreset(step.fixed ? step.values : { ...step.values, [parameter.key]: parameter.min });
    this.activeLab.set(step);
    this.selectPlot(this.model().views[0].id);
    this.requestedView.set(this.splitAvailable() ? 'split' : 'plot');
    window.scrollTo(0, 0);
  }

  recordPrediction(choice: string) {
    this.guidePredictions.update(choices => ({ ...choices, [this.model().id]: choice }));
  }

  recordObservation(note: string, modelId = this.model().id) {
    this.guideNotes.update(notes => ({ ...notes, [modelId]: note.slice(0, observationLimit) }));
  }

  loadReferenceCheck() {
    this.applyPreset(this.referenceCheck().inputs);
    this.requestedView.set(null);
    window.scrollTo(0, 0);
  }

  adjust(parameter: Parameter, event: Event) {
    const raw = (event.target as HTMLInputElement).valueAsNumber;
    if (raw === this.values()[parameter.key]) return;
    const ticks = Math.round((raw - parameter.min) / parameter.step);
    const group = this.sliderDrag?.key === parameter.key ? this.sliderDrag : undefined;
    this.setParameter(parameter.key, Math.min(parameter.max, Number((parameter.min + ticks * parameter.step).toFixed(10))), group);
  }

  startSliderDrag(event: PointerEvent, key: string) {
    if (event.isPrimary && event.button === 0) this.sliderDrag = { pointer: event.pointerId, key };
  }

  endSliderDrag(event: PointerEvent) {
    if (event.pointerId === this.sliderDrag?.pointer) this.sliderDrag = undefined;
  }

  setParameter(key: string, value: number, group?: object) {
    if (value === this.values()[key]) return;
    if (key !== this.sweep().parameter.key || this.activeLab()?.fixed) this.activeLab.set(null);
    this.applySettings({ ...this.values(), [key]: value }, this.viewId(), group);
    this.schedule(32, true);
  }

  private applySettings(values: Record<string, number>, plotId = this.viewId(), group?: object) {
    const before = this.values();
    if (plotId === this.viewId() && Object.keys(values).every(key => values[key] === before[key])) return;
    this.history.record(this.model().id, { values: before, plotId: this.viewId() }, group);
    this.values.set(values);
    this.selectPlot(plotId);
  }

  stepHistory(redo: boolean) {
    const settings = this.history.step(this.model().id, { values: this.values(), plotId: this.viewId() }, redo);
    if (!settings) return;
    this.sliderDrag = undefined;
    this.activeLab.set(null);
    this.values.set(settings.values);
    this.selectPlot(settings.plotId);
    this.schedule(0);
  }

  startSplitResize(event: PointerEvent, panes: HTMLElement) {
    if (event.button !== 0 || !event.isPrimary) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.resizePointer.set(event.pointerId);
    this.resizeSplit(event, panes);
  }

  resizeSplit(event: PointerEvent, panes: HTMLElement) {
    if (this.resizePointer() !== event.pointerId) return;
    const bounds = panes.getBoundingClientRect();
    this.setSplit(100 * (event.clientX - bounds.left - 13) / (bounds.width - 26));
  }

  endSplitResize(event: PointerEvent) {
    if (this.resizePointer() === event.pointerId) this.resizePointer.set(null);
  }

  splitKey(event: KeyboardEvent) {
    const position = this.splitBalance();
    const values: Record<string, number> = { ArrowLeft: position - 2, ArrowRight: position + 2, Home: splitMin, End: splitMax };
    if (!Object.hasOwn(values, event.key)) return;
    event.preventDefault();
    this.setSplit(values[event.key]);
  }

  private setSplit(value: number) {
    this.splitBalance.set(Math.round(Math.min(splitMax, Math.max(splitMin, value))));
  }

  retry() {
    this.schedule(0);
  }

  selectPlot(id: string) {
    if (id !== this.viewId()) this.restoredPositions.set(undefined);
    this.viewId.set(id);
  }

  setMeasured(data: MeasuredData | undefined) {
    const overlays = new Map(this.overlays());
    if (data) overlays.set(this.overlayKey(), data);
    else overlays.delete(this.overlayKey());
    this.overlays.set(overlays);
  }

  sendToNotebook(includeModel = false, useDock = false) {
    const chart = this.chart();
    const state = this.currentExperiment();
    if (!chart || !state) return;
    const pane = this.modelPane()?.nativeElement;
    const model = includeModel && pane ? captureModel(pane) : undefined;
    if (includeModel && !model) {
      this.experimentMessage.set('Switch to an available model view to capture the workbench.');
      return;
    }
    this.experimentMessage.set('');
    const title = this.i18n.t(this.model().title);
    const settings = this.model().parameters.map(parameter => {
      const current = this.parameterText(parameter, state.values[parameter.key]);
      const baseline = state.baseline && this.parameterText(parameter, state.baseline[parameter.key]);
      return this.i18n.t(parameter.name) + ' · ' + current + (baseline ? '  |  ' + this.i18n.t('Pinned') + ' ' + baseline : '');
    });
    const snapshot = chart.snapshot(title, settings, model);
    this.pendingSnapshot.set({
      title, state, kind: model ? 'workbench' : undefined,
      source: snapshot.toDataURL('image/png'), width: snapshot.width, height: snapshot.height,
    });
    if (!useDock) this.openNotebook();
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
        fetchSimulation(state.modelId, state.values, controller.signal),
        state.baseline ? fetchSimulation(state.modelId, state.baseline, controller.signal) : undefined,
      ]);
      if (controller.signal.aborted) return;
      const previous = this.model();
      if (previous.id !== state.modelId) this.saved.set(previous.id, this.values());
      this.request?.abort();
      clearTimeout(this.timer);
      this.timer = undefined;
      const target = models.find(model => model.id === state.modelId)!;
      this.activeLab.set(null);
      if (previous.id !== target.id) this.loadWorkbenchModel(target, this.recent().find(entry => entry.modelId === state.modelId));
      this.requestedView.set(this.splitAvailable() ? 'split' : 'plot');
      this.applySettings(state.values, state.plotId);
      const pins = new Map(this.pinnedRuns());
      if (baseline && state.baseline) pins.set(state.modelId, { values: state.baseline, result: baseline });
      else pins.delete(state.modelId);
      this.pinnedRuns.set(pins);
      this.restoredPositions.set(state.cursors ? { ...state.cursors } : undefined);
      this.measuring.set(!!state.cursors);
      this.reading.set(result);
      this.loading.set(false);
      this.error.set('');
      this.showExperiment();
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
    const playbackGroup = {};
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
        const ok = await this.simulate({ ...this.values(), [parameter.key]: value }, playbackGroup);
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
    this.applySettings({ ...this.values(), [parameter.key]: parameter.min });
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

  private async simulate(values: Record<string, number>, playback?: object): Promise<boolean> {
    const controller = new AbortController();
    this.request = controller;
    try {
      const result = await fetchSimulation(this.model().id, values, controller.signal);
      if (controller.signal.aborted) return false;
      if (playback) this.applySettings(values, this.viewId(), playback);
      this.reading.set(result);
      const step = this.activeLab();
      if (step?.comparison && values['time'] === this.sweep().end) {
        this.sramBenchmarks.update(results => ({ ...results, [step.comparison!]: { q: result.metrics['q'], qb: result.metrics['qb'] } }));
      }
      if (step?.reading && (step.fixed || values[this.sweep().parameter.key] === this.sweep().end)) {
        this.guideResults.update(results => ({ ...results, [step.reading!]: observeLab(step, result, values) }));
      }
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
