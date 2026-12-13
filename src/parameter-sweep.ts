import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { downloadCsv } from './csv';
import { I18n, TrPipe } from './i18n';
import { formatNumber, type Model, type Parameter } from './models';
import { LabChart } from './plot';

interface SweepRow {
  value: number;
  metrics: Record<string, number>;
}

@Component({
  selector: 'nano-parameter-sweep',
  imports: [TrPipe, LabChart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="panel parameter-sweep">
      <summary>{{ 'Parameter sweep' | tr }}</summary>
      <div class="experiment-library-body">
        <form class="sweep-controls" (submit)="run($event, start.valueAsNumber, end.valueAsNumber, step.valueAsNumber)">
          <label>{{ 'Parameter' | tr }}
            <select #quantity [disabled]="busy()" (change)="selectParameter(quantity.value, start, end, step)">
              @for (item of model().parameters; track item.key) {
                <option [value]="item.key" [selected]="item.key === parameter().key">{{ item.name | tr }}</option>
              }
            </select>
          </label>
          <label>{{ 'Start' | tr }}
            <input #start type="number" required [min]="parameter().min" [max]="parameter().max" [step]="parameter().step"
              [value]="parameter().min" [disabled]="busy()">
          </label>
          <label>{{ 'End' | tr }}
            <input #end type="number" required [min]="parameter().min" [max]="parameter().max" [step]="parameter().step"
              [value]="parameter().max" [disabled]="busy()">
          </label>
          <label>{{ 'Step' | tr }}
            <input #step type="number" required [min]="parameter().step" [step]="parameter().step"
              [value]="suggestedStep()" [disabled]="busy()">
          </label>
          <button class="csv-button" type="submit" [disabled]="busy()">{{ 'Run sweep' | tr }}</button>
        </form>
        @if (parameter().logarithmic) { <p>{{ 'Enter base-10 exponents. The results show physical units.' | tr }}</p> }
        @else if (parameter().unit) { <p>{{ parameter().unit }}</p> }
        @if (busy()) { <p role="status">{{ 'Calculating sweep…' | tr }}</p> }
        @if (message()) { <p role="alert">{{ message() | tr }}</p> }
        @if (result(); as data) {
          <div class="sweep-result-actions">
            <label>{{ 'Plot quantity' | tr }}
              <select #metricMenu [value]="metric().key" (change)="metricKey.set(metricMenu.value)">
                @for (item of model().metrics; track item.key) { <option [value]="item.key">{{ item.name | tr }}</option> }
              </select>
            </label>
            <button class="csv-button" type="button" (click)="download()">{{ 'Download CSV' | tr }}</button>
          </div>
          @if (plot(); as graph) {
            @if (data.rows.length > 1) { <lab-chart [view]="graph.view" [samples]="graph.samples"></lab-chart> }
          }
          <div class="sweep-table">
            <table>
              <thead><tr><th scope="col">{{ label(data.parameter) }}</th>
                @for (item of model().metrics; track item.key) { <th scope="col">{{ label(item) }}</th> }
              </tr></thead>
              <tbody>
                @for (row of data.rows; track row.value) {
                  <tr><th scope="row">{{ format(physicalValue(data.parameter, row.value)) }}</th>
                    @for (item of model().metrics; track item.key) { <td>{{ format(row.metrics[item.key]) }}</td> }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </details>
  `,
})
export class ParameterSweep {
  readonly model = input.required<Model>();
  readonly values = input.required<Record<string, number>>();
  private readonly i18n = inject(I18n);
  private readonly key = signal('');
  protected readonly metricKey = signal('');
  protected readonly parameter = computed(() =>
    this.model().parameters.find(item => item.key === (this.key() || this.model().playback.key))!);
  protected readonly metric = computed(() =>
    this.model().metrics.find(item => item.key === this.metricKey()) ?? this.model().metrics[0]);
  protected readonly suggestedStep = computed(() => {
    const { min, max, step } = this.parameter();
    return Number((Math.max(1, Math.ceil((max - min) / step / 20)) * step).toPrecision(12));
  });
  protected readonly format = formatNumber;
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly result = signal<{ parameter: Parameter; rows: SweepRow[] } | null>(null);
  protected readonly plot = computed(() => {
    const result = this.result();
    if (!result) return null;
    const metric = this.metric();
    // The chart and its keyboard navigation use an ascending domain.
    const rows = result.rows[0].value > result.rows[result.rows.length - 1].value ? [...result.rows].reverse() : result.rows;
    return {
      view: { id: 'sweep-' + metric.key, label: 'Parameter sweep', title: 'Parameter sweep',
        x: this.label(result.parameter), y: this.label(metric) },
      samples: {
        x: rows.map(row => this.physicalValue(result.parameter, row.value)),
        y: rows.map(row => row.metrics[metric.key]),
      },
    };
  });
  private request?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.abort());
  }

  protected selectParameter(key: string, start: HTMLInputElement, end: HTMLInputElement, step: HTMLInputElement) {
    this.key.set(key);
    start.value = String(this.parameter().min);
    end.value = String(this.parameter().max);
    step.value = String(this.suggestedStep());
    this.result.set(null);
    this.message.set('');
  }

  protected async run(event: SubmitEvent, start: number, end: number, step: number) {
    event.preventDefault();
    if (this.busy()) return;
    const parameter = this.parameter();
    const controller = new AbortController();
    this.request = controller;
    this.busy.set(true);
    this.message.set('');
    this.result.set(null);
    try {
      const decimal = (value: number) => String(Number(value.toPrecision(13)));
      const query = new URLSearchParams({
        sweepParameter: parameter.key, sweepStart: decimal(start), sweepEnd: decimal(end), sweepStep: decimal(step),
      });
      for (const [key, value] of Object.entries(this.values())) query.set(key, String(value));
      const response = await fetch('/api/sweeps/' + this.model().id + '?' + query, { signal: controller.signal });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? 'NanoLab could not run the sweep.');
      }
      const rows: SweepRow[] = await response.json();
      this.result.set({ parameter, rows });
    } catch (error) {
      if (!controller.signal.aborted) this.message.set(error instanceof Error ? error.message : 'NanoLab could not run the sweep.');
    } finally {
      this.busy.set(false);
    }
  }

  protected label(item: { name: string; unit: string }) {
    return this.i18n.t(item.name) + (item.unit ? ' (' + this.i18n.t(item.unit) + ')' : '');
  }

  protected physicalValue(parameter: Parameter, value: number) {
    return parameter.logarithmic ? 10 ** value : value;
  }

  protected download() {
    const data = this.result();
    if (!data) return;
    const metrics = this.model().metrics;
    downloadCsv('nanolab-' + this.model().id + '-' + data.parameter.key + '-sweep.csv',
      [this.label(data.parameter), ...metrics.map(metric => this.label(metric))],
      data.rows.map(row => [this.physicalValue(data.parameter, row.value), ...metrics.map(metric => row.metrics[metric.key])]));
  }
}
