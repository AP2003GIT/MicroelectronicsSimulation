import { TrPipe } from './i18n';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DeviceModel3d } from './device-model-3d';
import { isAppliedKind, type CircuitKind } from './device-geometry';
import { appliedModels } from './applied-models';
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
  led: {
    title: 'LED emission',
    note: 'The active layer emits photons. Their color follows the peak wavelength and their brightness follows optical power.',
    keys: [['#ae88dc', 'p-type layer'], ['#627fc3', 'n-type layer'], ['#ffd7be', 'Emitted photons (color varies)']],
  },
  hall: {
    title: 'Hall bar',
    note: 'The arrows show the magnetic field. The opposing contact colors show polarity as carriers accumulate to one side.',
    keys: [['#f4abc9', 'Positive contact / hole'], ['#8bc8fc', 'Negative contact / electron'], ['#f3dba0', 'Magnetic field']],
  },
  'single-electron': {
    title: 'Single-electron transistor',
    note: 'At a conductance peak, the two charge states have similar energy and the markers can cross the tunnel barriers.',
    keys: [['#abaabf', 'Source and drain'], ['#f1c198', 'Tunnel barriers'], ['#b29af6', 'Island'], ['#fa9ed2', 'Gate']],
  },
  ring: {
    title: 'Ring oscillator',
    note: 'Each inverter feeds the next around the loop. The height and color of each column show its output voltage at slowed display speed.',
    keys: [['#9b7fdb', 'Low output'], ['#a1f7d2', 'High output'], ['#8390bf', 'Feedback connections']],
  },
};

@Component({
  selector: 'circuit-view',
  imports: [TrPipe, DeviceModel3d],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel circuit-panel" aria-labelledby="circuit-scene-title">
      <header class="panel-header">
        <h2 id="circuit-scene-title">3D {{ info().title | tr }}</h2>
        @if (result(); as data) { <span class="regime">{{ data.regime | tr }}</span> }
      </header>
      @if (result(); as data) {
        @defer (on immediate) {
          <device-model-3d [kind]="kind()" [result]="data" [description]="description()"></device-model-3d>
        } @placeholder {
          <p class="circuit-empty">{{ 'Loading the 3D view…' | tr }}</p>
        }
        <div class="circuit-key">
          @for (entry of info().keys; track entry[1]) {
            <span><i aria-hidden="true" [style.background]="entry[0]"></i>{{ entry[1] | tr }}</span>
          }
        </div>
        <p class="circuit-note">{{ info().note | tr }}</p>
      } @else {
        <p class="circuit-empty">{{ error() || 'Calculating the device…' | tr }}</p>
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
  readonly info = computed(() => {
    const kind = this.kind();
    return isAppliedKind(kind) ? appliedModels[kind].scene : sceneInfo[kind];
  });
  readonly description = computed(() => {
    const data = this.result();
    if (!data) return this.info().title;
    const kind = this.kind();
    if (isAppliedKind(kind)) {
      const metric = appliedModels[kind].metrics[0];
      return this.info().title + '. ' + data.regime + '. ' + metric.name + ' ' + formatNumber(data.metrics[metric.key]) + ' ' + metric.unit;
    }
    switch (kind) {
      case 'schottky': return `Schottky contact. ${data.regime}. Depletion depth in micrometers: ${formatNumber(data.metrics['width'])}`;
      case 'photodiode': return `Photodiode. ${data.regime}. Absorbed optical power in microwatts: ${formatNumber(data.metrics['absorbed'])}`;
      case 'inverter': return `CMOS inverter. ${data.regime}. Output voltage: ${formatNumber(data.metrics['output'])} V`;
      case 'led': return `Light-emitting diode. ${data.regime}. Peak wavelength: ${formatNumber(data.metrics['wavelength'])} nm`;
      case 'hall': return `Hall bar. ${data.regime}. Transverse voltage: ${formatNumber(data.metrics['hallVoltage'])} mV`;
      case 'single-electron': return `Single-electron transistor. ${data.regime}. Conductance: ${formatNumber(data.metrics['conductance'])} percent of peak`;
      case 'ring': return `CMOS ring oscillator. ${data.regime}. Frequency: ${formatNumber(data.metrics['frequency'])} GHz`;
    }
  });
}
