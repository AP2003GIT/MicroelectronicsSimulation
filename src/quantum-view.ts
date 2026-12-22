import { I18n, TrPipe } from './i18n';
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import type { QuantumKind } from './device-geometry';
import { formatNumber, type Result } from './models';
import { SceneViews } from './scene-views';

@Component({
  selector: 'quantum-view',
  imports: [TrPipe, SceneViews],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel quantum-panel" aria-labelledby="quantum-view-heading">
      <header class="panel-header">
        <h2 id="quantum-view-heading">{{ 'Wavefunction' | tr }}</h2>
        @if (result(); as data) {
          <span class="regime">{{ data.regime | tr }}</span>
        }
      </header>
      @if (result(); as data) {
        <nano-scene-views [kind]="kind()" [result]="data" [description]="description()" [(threeD)]="threeD"></nano-scene-views>
        <div class="quantum-key">
          <span><i aria-hidden="true"></i> {{ feature() | tr }} <strong>{{ region(data.metrics['regionWidth']) }}</strong></span>
          <span>{{ 'Horizontal axis: position x' | tr }}</span>
        </div>
        <p class="quantum-note">{{ i18n.modelText('scene', kind(), note()) }}</p>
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
  protected readonly i18n = inject(I18n);
  readonly kind = input.required<QuantumKind>();
  readonly result = input<Result | null>(null);
  readonly error = input('');
  readonly threeD = model(true);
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
    if (!result) return this.i18n.t('3D wavefunction');
    const regime = this.i18n.t(result.regime);
    const nodes = this.i18n.t('Interior nodes') + ': ' + result.metrics['nodes'];
    const width = this.format(result.metrics['regionWidth']);
    if (this.kind() === 'well') {
      return `${this.i18n.t('Quantum well')}. ${this.i18n.t('Well width')}: ${width} nm. ${regime}. ${nodes}.`;
    }
    if (this.kind() === 'oscillator') {
      return `${this.i18n.t('Quantum harmonic oscillator')}. ${regime}. ${nodes}. ${this.i18n.t('Classical turning points')}: ±${this.format(result.metrics['regionWidth'] / 2)} nm.`;
    }
    return `${this.i18n.t('Quantum tunneling')}. ${this.i18n.t('Barrier width')}: ${width} nm. ${regime}. ${this.i18n.t('Transmission')}: ${this.format(result.metrics['transmission'])}%.`;
  });

  region(width: number) {
    return this.kind() === 'oscillator' ? '±' + this.format(width / 2) + ' nm' : '0–' + this.format(width) + ' nm';
  }
}
