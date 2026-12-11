import { TrPipe } from './i18n';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DeviceModel3d } from './device-model-3d';
import { DIFFUSION_WINDOW_UM } from './device-geometry';
import { formatNumber, type Result } from './models';

@Component({
  selector: 'diffusion-view',
  imports: [TrPipe, DeviceModel3d],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel cloud-panel" aria-labelledby="cloud-view-heading">
      <header class="panel-header">
        <h2 id="cloud-view-heading">{{ '3D carrier cloud' | tr }}</h2>
        @if (result(); as data) {
          <span class="regime">t = {{ format(data.metrics['time']) }} ns</span>
        }
      </header>
      @if (result(); as data) {
        @defer (on immediate) {
          <device-model-3d kind="diffusion" [result]="data" [description]="description()"></device-model-3d>
        } @placeholder {
          <p class="cloud-empty">{{ 'Loading the 3D view…' | tr }}</p>
        }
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
  readonly result = input<Result | null>(null);
  readonly error = input('');
  readonly format = formatNumber;
  readonly windowUm = DIFFUSION_WINDOW_UM;
  readonly description = computed(() => {
    const metrics = this.result()?.metrics;
    if (!metrics) return 'Carrier cloud';
    return `Carrier cloud at ${this.format(metrics['time'])} nanoseconds. Pulse width in micrometers: ${this.format(metrics['spread'])}. ${this.format(metrics['remaining'])} percent of carriers remain.`;
  });
}
