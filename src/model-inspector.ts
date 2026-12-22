import { ChangeDetectionStrategy, Component, Injectable, computed, inject, input, signal } from '@angular/core';
import { TrPipe } from './i18n';
import { formatNumber, type ModelId, type Result } from './models';

interface Part {
  id: string;
  name: string;
  role: string;
  reading: string;
  unit: string;
  metric?: string;
  parameter?: string;
}

const parts: Partial<Record<ModelId, readonly Part[]>> = {
  pn: [{ id: 'depletion', name: 'Depletion region', role: 'Mobile carriers are depleted here, leaving fixed ions that create the junction electric field.',
    reading: 'Depletion width', metric: 'width', unit: 'µm' }],
  mosfet: [{ id: 'oxide', name: 'Gate oxide', role: 'This dielectric isolates the gate from the body. The gate field controls inversion below it.',
    reading: 'Gate–source voltage', parameter: 'vgs', unit: 'V' },
    { id: 'channel', name: 'Inversion channel', role: 'Electrons in this layer form a conducting path from source toward drain.',
      reading: 'Drain current', metric: 'current', unit: 'mA' }],
  moscap: [{ id: 'oxide', name: 'Gate oxide', role: 'This dielectric separates the gate from silicon and sets the oxide capacitance per area.',
    reading: 'Oxide thickness', metric: 'oxideNm', unit: 'nm' }],
  sram: [{ id: 'q', name: 'Node Q', role: 'This storage node holds the bit. Feedback from the complement node helps retain it after the word line turns off.',
    reading: 'Node voltage', metric: 'q', unit: 'V' },
    { id: 'qb', name: 'Complement node', role: 'This storage node holds the complementary bit. Its voltage feeds back to the inverter driving Q.',
      reading: 'Node voltage', metric: 'qb', unit: 'V' }],
};

@Injectable({ providedIn: 'root' })
export class ModelInspection {
  readonly selection = signal<{ model: string; part: string } | null>(null);

  select(model: string, part: string) {
    this.selection.set({ model, part });
  }
}

@Component({
  selector: 'nano-model-inspector', imports: [TrPipe], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (parts().length) {
      <section class="panel model-inspector" [attr.aria-label]="'Inspect model parts' | tr">
        <div class="view-group" role="group" [attr.aria-label]="'Inspect model parts' | tr">
          @for (part of parts(); track part.id) {
            <button type="button" [attr.aria-pressed]="selected()?.id === part.id" (click)="inspection.select(model(), part.id)">{{ part.name | tr }}</button>
          }
        </div>
        @if (selected(); as part) {
          <div class="model-part-detail">
            <p>{{ part.role | tr }}</p>
            <p>{{ part.reading | tr }} <strong>{{ format(reading()) }} {{ part.unit }}</strong></p>
          </div>
        } @else {
          <p>{{ 'Select a part in the model or use the buttons.' | tr }}</p>
        }
      </section>
    }
  `,
})
export class ModelInspector {
  readonly model = input.required<ModelId>();
  readonly result = input.required<Result>();
  readonly values = input.required<Record<string, number>>();
  protected readonly inspection = inject(ModelInspection);
  protected readonly parts = computed(() => parts[this.model()] ?? []);
  protected readonly selected = computed(() => {
    const selection = this.inspection.selection();
    return selection?.model === this.model() ? this.parts().find(part => part.id === selection.part) : undefined;
  });
  protected readonly reading = computed(() => {
    const part = this.selected();
    return part?.metric ? this.result().metrics[part.metric] : part?.parameter ? this.values()[part.parameter] : undefined;
  });
  protected readonly format = formatNumber;
}
