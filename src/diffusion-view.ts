import { I18n, TrPipe } from './i18n';
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { DIFFUSION_WINDOW_UM } from './device-geometry';
import { formatNumber, type Result } from './models';
import { SceneViews } from './scene-views';

@Component({
  selector: 'diffusion-view',
  imports: [TrPipe, SceneViews],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel cloud-panel" aria-labelledby="cloud-view-heading">
      <header class="panel-header">
        <h2 id="cloud-view-heading">{{ 'Carrier diffusion' | tr }}</h2>
        @if (result(); as data) {
          <span class="regime">t = {{ format(data.metrics['time']) }} ns</span>
        }
      </header>
      @if (result(); as data) {
        <nano-scene-views kind="diffusion" [result]="data" [description]="description()" [(threeD)]="threeD"></nano-scene-views>
        <div class="cloud-key">
          <span><i class="cloud-dot" aria-hidden="true"></i> {{ 'Excess carriers' | tr }}</span>
          <span><i class="cloud-line" aria-hidden="true"></i> {{ 'Current concentration' | tr }}</span>
          <span><i class="cloud-line reference" aria-hidden="true"></i> {{ 'Initial pulse' | tr }}</span>
        </div>
        <p class="cloud-note">{{ 'The cloud spreads along x and dims as carriers recombine. The view spans ±{width} µm, with an illustrative transverse shape.' | tr: { width: windowUm } }}</p>
      } @else {
        <p class="cloud-empty">{{ error() || 'Calculating the carrier cloud…' | tr }}</p>
      }
    </section>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .cloud-panel { padding: 16px; }
    .panel-header { flex-wrap: wrap; margin-bottom: 12px; }
    .cloud-key { display: flex; flex-wrap: wrap; gap: 4px 14px; color: var(--muted); font-size: var(--type-sm); margin-top: 8px; }
    .cloud-key i { display: inline-block; margin-right: 4px; vertical-align: middle; }
    .cloud-dot { width: 10px; height: 10px; background: #8debd6; border-radius: 50%; }
    .cloud-line { width: 16px; border-top: 2px solid #a6fee5; }
    .cloud-line.reference { border-top: 2px dashed #c3a6dd; }
    .cloud-note { color: var(--muted); font-size: var(--type-sm); margin-top: 8px; }
    .cloud-empty { color: var(--muted); background: var(--plot); border-radius: var(--radius); padding: 16px; }
    @media (max-width: 1120px) { .cloud-panel { padding: 12px; } }
  `,
})
export class DiffusionView {
  private readonly i18n = inject(I18n);
  readonly result = input<Result | null>(null);
  readonly error = input('');
  readonly threeD = model(true);
  readonly format = formatNumber;
  readonly windowUm = DIFFUSION_WINDOW_UM;
  readonly description = computed(() => {
    const metrics = this.result()?.metrics;
    const title = this.i18n.t('Carrier diffusion');
    if (!metrics) return title;
    return `${title}. t = ${this.format(metrics['time'])} ns. ${this.i18n.t('Pulse width σ')}: ${this.format(metrics['spread'])} µm. ${this.i18n.t('Carriers remaining')}: ${this.format(metrics['remaining'])}%.`;
  });
}
