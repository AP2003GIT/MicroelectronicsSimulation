import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { I18n, TrPipe } from './i18n';
import { formatNumber, type Model, type Parameter } from './models';

interface GridResult {
  base: Record<string, number>;
  x: Parameter;
  y: Parameter;
  xs: number[];
  ys: number[];
  metric: Model['metrics'][number];
  cells: (number | null)[][];
  min: number;
  max: number;
}

function axisPoints(parameter: Parameter, start: number, end: number, resolution: number) {
  const first = Math.round((start - parameter.min) / parameter.step);
  const last = Math.round((end - parameter.min) / parameter.step);
  const count = Math.min(resolution, last - first + 1);
  if (!(count >= 2) || start < parameter.min || end > parameter.max) throw new Error('Choose an increasing range on each axis.');
  return Array.from({ length: count }, (_, index) =>
    Number((parameter.min + Math.round(first + (last - first) * index / (count - 1)) * parameter.step).toPrecision(13)));
}

@Component({
  selector: 'nano-parameter-grid', imports: [TrPipe], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="panel parameter-sweep">
      <summary>{{ 'Two-parameter sweep' | tr }}</summary>
      <div class="experiment-library-body">
        <form class="grid-controls" (submit)="run($event)">
          @for (axis of axes(); track axis.id) {
            <fieldset [disabled]="busy()">
              <legend>{{ (axis.id === 'x' ? 'Horizontal axis' : 'Vertical axis') | tr }}</legend>
              <label>{{ 'Parameter' | tr }}
                <select #menu (change)="selectAxis(axis.id, menu.value)">
                  @for (item of model().parameters; track item.key) {
                    <option [value]="item.key" [selected]="item.key === axis.parameter.key"
                      [disabled]="item.key === axis.other.key">{{ label(item) }}</option>
                  }
                </select>
              </label>
              @for (parameter of [axis.parameter]; track parameter.key) {
                <label>{{ 'Start' | tr }} <input [name]="axis.id + 'Start'" type="number" required
                  [min]="parameter.min" [max]="parameter.max" [step]="parameter.step" [value]="parameter.min"></label>
                <label>{{ 'End' | tr }} <input [name]="axis.id + 'End'" type="number" required
                  [min]="parameter.min" [max]="parameter.max" [step]="parameter.step" [value]="parameter.max"></label>
                @if (parameter.logarithmic) { <small>{{ 'Enter base-10 exponents. The results show physical units.' | tr }}</small> }
              }
            </fieldset>
          }
          <div class="sweep-controls">
            <label>{{ 'Output quantity' | tr }}
              <select name="metric" [disabled]="busy()">
                @for (metric of model().metrics; track metric.key) { <option [value]="metric.key">{{ label(metric) }}</option> }
              </select>
            </label>
            <label>{{ 'Maximum points per axis' | tr }} <input name="resolution" type="number" required min="2" max="15" value="9" [disabled]="busy()"></label>
            <button type="submit" class="csv-button" [disabled]="busy()">{{ 'Run heatmap' | tr }}</button>
          </div>
        </form>
        @if (busy()) { <p role="status">{{ 'Calculating sweep…' | tr }}</p> }
        @if (message()) { <p role="alert">{{ message() | tr }}</p> }
        @if (result(); as grid) {
          <div class="grid-legend">
            <strong>{{ label(grid.metric) }}</strong>
            <span>{{ format(grid.min) }}</span><i aria-hidden="true"></i><span>{{ format(grid.max) }}</span>
          </div>
          <p>{{ 'Select a cell to open the experiment at those settings.' | tr }}</p>
          <div class="sweep-table grid-results">
            <table>
              <caption>{{ label(grid.y) }} ↑ · {{ label(grid.x) }} →</caption>
              <thead><tr><td></td>
                @for (x of grid.xs; track x) { <th scope="col">{{ axisLabel(grid.x, x) }}</th> }
              </tr></thead>
              <tbody>
                @for (row of grid.cells; track $index; let rowIndex = $index) {
                  <tr>
                    <th scope="row">{{ axisLabel(grid.y, grid.ys[rowIndex]) }}</th>
                    @for (value of row; track $index; let column = $index) {
                      <td>
                        @if (value !== null) {
                          <button type="button" [style.background]="color(grid, value)" [style.color]="color(grid, value, true)"
                            [title]="cellLabel(grid, rowIndex, column, value)" [attr.aria-label]="cellLabel(grid, rowIndex, column, value)"
                            (click)="openCell(grid, rowIndex, column)">{{ format(value) }}</button>
                        } @else { <span [title]="'No reading for these settings' | tr">—</span> }
                      </td>
                    }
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
export class ParameterGrid {
  readonly model = input.required<Model>();
  readonly values = input.required<Record<string, number>>();
  readonly reopen = output<Record<string, number>>();
  private readonly i18n = inject(I18n);
  private readonly xKey = signal('');
  private readonly yKey = signal('');
  private readonly x = computed(() => this.model().parameters.find(item => item.key === this.xKey()) ?? this.model().parameters[0]);
  private readonly y = computed(() => this.model().parameters.find(item => item.key === this.yKey()) ?? this.model().parameters[1]);
  protected readonly axes = computed(() => [
    { id: 'x', parameter: this.x(), other: this.y() }, { id: 'y', parameter: this.y(), other: this.x() },
  ]);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly result = signal<GridResult | null>(null);
  protected readonly format = formatNumber;
  private request?: AbortController;

  constructor() { inject(DestroyRef).onDestroy(() => this.request?.abort()); }

  protected selectAxis(axis: string, key: string) {
    (axis === 'x' ? this.xKey : this.yKey).set(key);
  }

  protected async run(event: SubmitEvent) {
    event.preventDefault();
    if (this.busy()) return;
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const controller = new AbortController();
    this.request = controller;
    this.busy.set(true);
    this.message.set('');
    try {
      const x = this.x(), y = this.y();
      const resolution = Number(form.get('resolution'));
      const xs = axisPoints(x, Number(form.get('xStart')), Number(form.get('xEnd')), resolution);
      const ys = axisPoints(y, Number(form.get('yStart')), Number(form.get('yEnd')), resolution).reverse();
      const metric = this.model().metrics.find(item => item.key === form.get('metric'))!;
      const base = { ...this.values() };
      const query = new URLSearchParams({
        gridX: x.key, gridY: y.key, gridMetric: metric.key, gridXValues: xs.join(','), gridYValues: [...ys].reverse().join(','),
      });
      for (const [key, value] of Object.entries(base)) query.set(key, String(value));
      const response = await fetch('/api/grids/' + this.model().id + '?' + query, { signal: controller.signal });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? 'NanoLab could not run the heatmap.');
      const cells: GridResult['cells'] = await response.json();
      cells.reverse();
      const valid = cells.flat().filter((value): value is number => value !== null);
      this.result.set({ base, x, y, xs, ys, metric, cells, min: Math.min(...valid), max: Math.max(...valid) });
    } catch (error) {
      if (!controller.signal.aborted) this.message.set(error instanceof Error ? error.message : 'NanoLab could not run the heatmap.');
    } finally {
      this.busy.set(false);
    }
  }

  protected label(item: { name: string; unit: string }) {
    return this.i18n.t(item.name) + (item.unit ? ' (' + item.unit + ')' : '');
  }

  protected axisLabel(parameter: Parameter, value: number) {
    return this.format(parameter.logarithmic ? 10 ** value : value);
  }

  protected cellLabel(grid: GridResult, row: number, column: number, value: number) {
    return [this.label(grid.x) + ' ' + this.axisLabel(grid.x, grid.xs[column]),
      this.label(grid.y) + ' ' + this.axisLabel(grid.y, grid.ys[row]),
      this.label(grid.metric) + ' ' + this.format(value)].join(' · ');
  }

  protected color(grid: GridResult, value: number, text = false) {
    const fraction = grid.min === grid.max ? 0.45 : (value - grid.min) / (grid.max - grid.min);
    return text ? (fraction > 0.62 ? '#191126' : '#ffffff') : 'hsl(267 49% ' + (25 + fraction * 56) + '%)';
  }

  protected openCell(grid: GridResult, row: number, column: number) {
    this.reopen.emit({ ...grid.base, [grid.x.key]: grid.xs[column], [grid.y.key]: grid.ys[row] });
  }
}
