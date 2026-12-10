import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DeviceModel3d } from './device-model-3d';
import type { CircuitKind } from './device-geometry';
import { formatNumber, type Result } from './models';

const sceneInfo = {
  schottky: {
    title: 'Schottky contact',
    note: 'The shaded region widens into the silicon as reverse bias increases. The metal stays the same size.',
    keys: [['#9aabba', 'Metal'], ['#cc97ef', 'Depleted silicon'], ['#606cbe', 'Neutral n-type silicon']],
  },
  photodiode: {
    title: 'Photodiode',
    note: 'The beam follows incident power. The front slice shows how the remaining optical power falls with depth.',
    keys: [['#e6b2fe', 'Beam and absorption slice'], ['#526daf', 'Active silicon'], ['#b0bbce', 'Contacts']],
  },
  inverter: {
    title: 'CMOS inverter',
    note: 'Channel thickness represents gate overdrive. The output column follows the fraction of the supply voltage.',
    keys: [['#ec94bb', 'PMOS pull-up'], ['#71adf9', 'NMOS pull-down'], ['#9df1d9', 'Output level']],
  },
};

@Component({
  selector: 'circuit-view',
  imports: [DeviceModel3d],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel circuit-panel" aria-labelledby="circuit-scene-title">
      <header class="panel-header">
        <h2 id="circuit-scene-title">3D {{ info().title }}</h2>
        @if (result(); as data) { <span class="regime">{{ data.regime }}</span> }
      </header>
      @if (result(); as data) {
        @defer (on immediate) {
          <device-model-3d [kind]="kind()" [result]="data" [description]="description()"></device-model-3d>
        } @placeholder {
          <p class="circuit-empty">Loading the 3D view…</p>
        }
        <div class="circuit-key">
          @for (entry of info().keys; track entry[1]) {
            <span><i aria-hidden="true" [style.background]="entry[0]"></i>{{ entry[1] }}</span>
          }
        </div>
        <p class="circuit-note">{{ info().note }}</p>
      } @else {
        <p class="circuit-empty">{{ error() || 'Calculating the device…' }}</p>
      }
    </section>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .circuit-panel { padding: 16px; }
    .panel-header { flex-wrap: wrap; margin-bottom: 12px; }
    .circuit-key { display: flex; flex-wrap: wrap; gap: 4px 14px; color: var(--muted); font-size: var(--type-sm); margin-top: 8px; }
    .circuit-key i { display: inline-block; width: 12px; height: 12px; margin-right: 4px; vertical-align: -1px; border-radius: 3px; }
    .circuit-note { color: var(--muted); font-size: var(--type-sm); margin-top: 8px; }
    .circuit-empty { color: var(--muted); background: var(--plot); border-radius: var(--radius); padding: 16px; }
    @media (max-width: 1120px) { .circuit-panel { padding: 12px; } }
  `,
})
export class CircuitView {
  readonly kind = input.required<CircuitKind>();
  readonly result = input<Result | null>(null);
  readonly error = input('');
  readonly info = computed(() => sceneInfo[this.kind()]);
  readonly description = computed(() => {
    const data = this.result();
    if (!data) return this.info().title;
    switch (this.kind()) {
      case 'schottky': return `Schottky contact. ${data.regime}. Depletion depth in micrometers: ${formatNumber(data.metrics['width'])}`;
      case 'photodiode': return `Photodiode. ${data.regime}. Absorbed optical power in microwatts: ${formatNumber(data.metrics['absorbed'])}`;
      case 'inverter': return `CMOS inverter. ${data.regime}. Output voltage: ${formatNumber(data.metrics['output'])} V`;
    }
  });
}
