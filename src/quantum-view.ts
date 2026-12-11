import { TrPipe } from './i18n';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DeviceModel3d } from './device-model-3d';
import type { QuantumKind } from './device-geometry';
import { formatNumber, type Result } from './models';

@Component({
  selector: 'quantum-view',
  imports: [TrPipe, DeviceModel3d],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel quantum-panel" aria-labelledby="quantum-view-heading">
      <header class="panel-header">
        <h2 id="quantum-view-heading">{{ '3D wavefunction' | tr }}</h2>
        @if (result(); as data) {
          <span class="regime">{{ data.regime | tr }}</span>
        }
      </header>
      @if (result(); as data) {
        @defer (on immediate) {
          <device-model-3d [kind]="kind()" [result]="data" [description]="description()"></device-model-3d>
        } @placeholder {
          <p class="quantum-empty">{{ 'Loading the 3D view…' | tr }}</p>
        }
        <div class="quantum-key">
          <span><i aria-hidden="true"></i> {{ feature() | tr }} <strong>{{ region(data.metrics['regionWidth']) }}</strong></span>
          <span>{{ 'Horizontal axis: position x' | tr }}</span>
        </div>
        <p class="quantum-note">{{ note() | tr }}</p>
      } @else {
        <p class="quantum-empty">{{ error() || 'Calculating the wavefunction…' | tr }}</p>
      }
    </section>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .quantum-panel { padding: 16px; }
    .panel-header { flex-wrap: wrap; margin-bottom: 12px; }
    .quantum-key { display: flex; flex-wrap: wrap; gap: 4px 14px; color: var(--muted); font-size: var(--type-sm); margin-top: 8px; }
    .quantum-key i { display: inline-block; width: 12px; height: 12px; margin-right: 4px; vertical-align: -1px; border-radius: 3px; background: #80649b; }
    .quantum-key strong { color: var(--text); font-variant-numeric: tabular-nums; }
    .quantum-note { color: var(--muted); font-size: var(--type-sm); margin-top: 8px; }
    .quantum-empty { color: var(--muted); background: var(--plot); border-radius: var(--radius); padding: 16px; }
    @media (max-width: 1120px) { .quantum-panel { padding: 12px; } }
  `,
})
export class QuantumView {
  readonly kind = input.required<QuantumKind>();
  readonly result = input<Result | null>(null);
  readonly error = input('');
  readonly format = formatNumber;
  readonly feature = computed(() => this.kind() === 'well' ? 'Well walls'
    : this.kind() === 'oscillator' ? 'Classical turning points' : 'Barrier region');
  readonly note = computed(() => {
    switch (this.kind()) {
      case 'well': return 'Width and quantum number set the shape. Effective mass changes the energy while leaving the shape unchanged.';
      case 'oscillator': return 'The planes mark the classical turning points. The wavefunction extends beyond them.';
      case 'tunneling': return 'The incident wave has unit amplitude. The curve shows interference to the left of the barrier and a transmitted wave to the right.';
    }
  });
  readonly description = computed(() => {
    const result = this.result();
    if (!result) return 'Quantum simulation';
    const width = this.format(result.metrics['regionWidth']);
    if (this.kind() === 'well') {
      return `Quantum well, ${width} nanometers wide. ${result.regime}. Interior nodes: ${result.metrics['nodes']}`;
    }
    if (this.kind() === 'oscillator') {
      return `Quantum harmonic oscillator. ${result.regime}. Interior nodes: ${result.metrics['nodes']}. Classical turning points: plus or minus ${this.format(result.metrics['regionWidth'] / 2)} nanometers`;
    }
    return `Quantum tunneling, barrier ${width} nanometers wide. ${result.regime}. Transmission: ${this.format(result.metrics['transmission'])} percent`;
  });

  region(width: number) {
    return this.kind() === 'oscillator' ? '±' + this.format(width / 2) + ' nm' : '0 to ' + this.format(width) + ' nm';
  }
}
