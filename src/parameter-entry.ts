import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { TrPipe } from './i18n';
import type { Parameter } from './models';

const discreteKeys = new Set(['state', 'mode', 'stages', 'carrier', 'initialBit', 'writeBit']);

export function sliderStep(parameter: Parameter, value: number): number | 'any' {
  const ticks = (value - parameter.min) / parameter.step;
  return Math.abs(ticks - Math.round(ticks)) < 1e-7 ? parameter.step : 'any';
}

@Component({
  selector: 'nano-parameter-entry',
  imports: [TrPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (parameter().choices; as choices) {
      <select #choice class="parameter-value" [attr.aria-label]="parameter().name | tr" (change)="valueChange.emit(+choice.value)">
        @for (label of choices; track $index) {
          <option [value]="parameter().min + $index" [selected]="value() === parameter().min + $index">{{ label | tr }}</option>
        }
      </select>
    } @else {
      <input #field class="parameter-value" type="text" inputmode="decimal" autocomplete="off" spellcheck="false"
        [value]="draft() ?? label()" [attr.aria-label]="parameter().name | tr"
        [attr.aria-invalid]="error() ? 'true' : null" [attr.aria-describedby]="error() ? parameter().key + '-entry-error' : null"
        (focus)="start(field)" (input)="change(field.value)" (blur)="commit(field)"
        (keydown.enter)="$event.preventDefault(); commit(field, true)"
        (keydown.escape)="cancel($event, field)">
      @if (error()) {
        <span class="parameter-error" role="alert" [id]="parameter().key + '-entry-error'">
          {{ error() | tr: { min: minimum(), max: maximum(), step: parameter().step } }}
        </span>
      }
    }
  `,
})
export class ParameterEntry {
  readonly parameter = input.required<Parameter>();
  readonly value = input.required<number>();
  readonly label = input.required<string>();
  readonly minimum = input.required<string>();
  readonly maximum = input.required<string>();
  readonly valueChange = output<number>();
  protected readonly draft = signal<string | null>(null);
  protected readonly error = signal('');
  private dirty = false;
  private readonly numericText = computed(() => {
    const value = this.value();
    return this.parameter().logarithmic ? (10 ** value).toPrecision(12).replace(/(?:\.0+)(?=e)/, '') : String(value);
  });

  constructor() {
    effect(() => { this.parameter(); this.value(); this.clear(); });
  }

  protected start(field: HTMLInputElement) {
    if (this.draft() === null) {
      this.draft.set(this.numericText());
      field.value = this.numericText();
    }
    field.select();
  }

  protected change(value: string) {
    this.dirty = true;
    this.error.set('');
    this.draft.set(value);
  }

  protected cancel(event: Event, field: HTMLInputElement) {
    if (this.draft() === null) return;
    event.stopPropagation();
    event.preventDefault();
    this.clear();
    field.blur();
  }

  protected commit(field: HTMLInputElement, leaveField = false) {
    if (!this.dirty) { this.clear(); return; }
    const parameter = this.parameter();
    let raw = field.value.trim().replace(/−/g, '-');
    if (parameter.unit && raw.endsWith(parameter.unit)) raw = raw.slice(0, -parameter.unit.length).trim();
    const numeric = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(raw) ? Number(raw.replace(',', '.')) : NaN;
    const value = parameter.logarithmic ? Math.log10(numeric) : numeric;
    if (!Number.isFinite(value) || value < parameter.min || value > parameter.max) {
      this.error.set('Enter a value from {min} to {max}.');
      return;
    }
    if (discreteKeys.has(parameter.key) && sliderStep(parameter, value) === 'any') {
      this.error.set('Use steps of {step} from {min} to {max}.');
      return;
    }
    this.clear();
    if (value !== this.value()) this.valueChange.emit(value);
    if (leaveField) field.blur();
  }

  private clear() {
    this.dirty = false;
    this.draft.set(null);
    this.error.set('');
  }
}
