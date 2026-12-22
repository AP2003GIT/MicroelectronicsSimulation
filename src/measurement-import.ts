import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { parse } from 'papaparse';
import { TrPipe } from './i18n';
import type { ChartView, Samples } from './models';

export interface MeasuredData extends Samples { name: string }

const unitGroups = [
  { V: 1, mV: 1e-3, 'µV': 1e-6, kV: 1e3 }, { A: 1, mA: 1e-3, 'µA': 1e-6, nA: 1e-9, pA: 1e-12 },
  { m: 1, cm: 1e-2, mm: 1e-3, 'µm': 1e-6, nm: 1e-9 }, { s: 1, ms: 1e-3, 'µs': 1e-6, ns: 1e-9, ps: 1e-12, fs: 1e-15 },
  { Hz: 1, kHz: 1e3, MHz: 1e6, GHz: 1e9, THz: 1e12 }, { F: 1, nF: 1e-9, pF: 1e-12, fF: 1e-15 },
  { 'Ω': 1, 'kΩ': 1e3, 'MΩ': 1e6 }, { W: 1, mW: 1e-3, 'µW': 1e-6 }, { eV: 1, meV: 1e-3 },
  { '°': 1, rad: 180 / Math.PI }, { '%': 1, fraction: 100 }, { 'V/m': 1, 'V/cm': 100, 'kV/cm': 1e5 },
  { 'S/m': 1, 'kS/m': 1e3, 'MS/m': 1e6 }, { 'm⁻³': 1, 'cm⁻³': 1e6, '10¹⁵ cm⁻³': 1e21 },
] as Array<Record<string, number>>;

function sourceUnits(axis: string) {
  const unit = /\(([^()]*)\)$/.exec(axis)?.[1] ?? '';
  const group = unitGroups.find(candidate => Object.hasOwn(candidate, unit));
  return group ? Object.entries(group).map(([label, scale]) => ({ label, scale: scale / group[unit] })) : [{ label: unit, scale: 1 }];
}

function csvNumber(value: string | undefined) {
  const text = value?.trim().replace('−', '-');
  return text && /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text.replace(',', '.')) : NaN;
}

@Component({
  selector: 'nano-measurement-import', imports: [TrPipe], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="measurement-import">
      <summary>{{ 'Measured data' | tr }} @if (overlay(); as data) { · {{ data.name }} }</summary>
      <div class="measurement-body">
        <label>{{ 'Import CSV' | tr }} <input #file type="file" accept=".csv,text/csv,text/plain" [disabled]="busy()" (change)="readFile(file)"></label>
        @if (table(); as data) {
          <label class="measurement-header"><input type="checkbox" [checked]="header()" (change)="header.set(!header())"> {{ 'First row contains column names' | tr }}</label>
          <form class="sweep-controls" (submit)="apply($event, x.value, y.value, xUnit.value, yUnit.value)">
            <label>{{ 'X column' | tr }}<select #x>
              @for (column of columns(); track $index) { <option [value]="$index">{{ column }}</option> }
            </select></label>
            <label>{{ 'Y column' | tr }}<select #y>
              @for (column of columns(); track $index) { <option [value]="$index" [selected]="$index === 1">{{ column }}</option> }
            </select></label>
            <label>{{ 'X input unit' | tr }}<select #xUnit>
              @for (unit of xUnits(); track unit.label) { <option [value]="unit.scale" [selected]="unit.scale === 1">{{ unit.label || ('Plot units' | tr) }}</option> }
            </select></label>
            <label>{{ 'Y input unit' | tr }}<select #yUnit>
              @for (unit of yUnits(); track unit.label) { <option [value]="unit.scale" [selected]="unit.scale === 1">{{ unit.label || ('Plot units' | tr) }}</option> }
            </select></label>
            <button class="csv-button" type="submit">{{ 'Overlay points' | tr }}</button>
          </form>
        }
        @if (overlay()) { <button type="button" class="quiet-button" (click)="remove()">{{ 'Remove measured data' | tr }}</button> }
        @if (message()) { <p role="status">{{ message() | tr: { count: omitted() } }}</p> }
      </div>
    </details>
  `,
})
export class MeasurementImport {
  readonly view = input.required<ChartView>();
  readonly overlay = input<MeasuredData>();
  readonly overlayChange = output<MeasuredData | undefined>();
  protected readonly table = signal<{ name: string; rows: string[][]; width: number } | undefined>(undefined);
  protected readonly header = signal(true);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly omitted = signal(0);
  private readonly destroy = inject(DestroyRef);
  protected readonly xUnits = computed(() => sourceUnits(this.view().x));
  protected readonly yUnits = computed(() => sourceUnits(this.view().y));
  protected readonly columns = computed(() => {
    const table = this.table();
    return table ? Array.from({ length: table.width }, (_, index) =>
      (this.header() && table.rows[0][index]?.trim()) || String(index + 1)) : [];
  });

  protected async readFile(field: HTMLInputElement) {
    const file = field.files?.[0];
    field.value = '';
    if (!file) return;
    this.table.set(undefined);
    this.message.set('');
    this.busy.set(true);
    try {
      if (file.size > 2_000_000) throw new Error('Choose a CSV smaller than 2 MB.');
      const result = parse<string[]>(await file.text(), { skipEmptyLines: 'greedy', preview: 5001 });
      if (this.destroy.destroyed) return;
      if (result.data.length > 5000) throw new Error('Use a CSV with at most 5,000 rows.');
      const width = Math.max(0, ...result.data.map(row => row.length));
      if (!result.data.length || width < 2 || width > 64 || result.errors.length) throw new Error('Choose a readable CSV with 2 to 64 columns.');
      this.header.set(result.data[0].some(value => !Number.isFinite(csvNumber(value))));
      this.table.set({ name: file.name, rows: result.data, width });
    } catch (error) {
      this.message.set(error instanceof Error ? error.message : 'NanoLab could not read the CSV.');
    } finally { this.busy.set(false); }
  }

  protected apply(event: Event, xColumn: string, yColumn: string, xUnit: string, yUnit: string) {
    event.preventDefault();
    const table = this.table();
    if (!table) return;
    if (xColumn === yColumn) { this.message.set('Choose different X and Y columns.'); return; }
    const rows = table.rows.slice(this.header() ? 1 : 0);
    const points = rows.map(row => ({ x: csvNumber(row[+xColumn]) * +xUnit, y: csvNumber(row[+yColumn]) * +yUnit }))
      .filter(point => Number.isFinite(point.x) && Number.isFinite(point.y) && Math.abs(point.x) <= 1e100 && Math.abs(point.y) <= 1e100)
      .sort((a, b) => a.x - b.x);
    if (points.length < 2) { this.message.set('Choose columns with at least two numeric readings.'); return; }
    this.omitted.set(rows.length - points.length);
    this.message.set(this.omitted() ? 'Skipped {count} rows without usable readings.' : 'Measured points are on the plot.');
    this.overlayChange.emit({ name: table.name, x: points.map(point => point.x), y: points.map(point => point.y) });
  }

  protected remove() {
    this.message.set('');
    this.overlayChange.emit(undefined);
  }
}
