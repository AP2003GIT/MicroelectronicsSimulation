import { I18n, TrPipe } from './i18n';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { inversionProfile, type DeviceKind } from './device-geometry';
import { DeviceModel3d } from './device-model-3d';
import { formatNumber, type Result } from './models';

@Component({
  selector: 'device-section',
  imports: [TrPipe, DeviceModel3d],
  templateUrl: './device-section.html',
  styleUrl: './device-section.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceSection {
  private readonly i18n = inject(I18n);
  readonly kind = input.required<DeviceKind>();
  readonly result = input<Result | null>(null);
  readonly error = input('');
  readonly format = formatNumber;
  private readonly deviceView3d = signal(false);
  private readonly bjtView3d = signal(true);
  readonly show3d = computed(() => this.kind() === 'bjt' ? this.bjtView3d() : this.deviceView3d());

  selectView(show3d: boolean) {
    if (this.kind() === 'bjt') this.bjtView3d.set(show3d);
    else this.deviceView3d.set(show3d);
  }

  readonly junction = computed(() => {
    const result = this.result();
    if (this.kind() !== 'pn' || !result) return null;
    const { xp, xn, sectionSpan } = result.metrics;
    return {
      xp,
      xn,
      span: sectionSpan,
      pWidth: 50 * xp / sectionSpan,
      nWidth: 50 * xn / sectionSpan,
    };
  });

  readonly transistor = computed(() => {
    const result = this.result();
    if (this.kind() !== 'mosfet' || !result) return null;
    const source = result.metrics['sourceInversion'];
    const drain = result.metrics['drainInversion'];
    const state = result.regime === 'Cutoff' ? 'Channel off'
      : result.regime === 'Saturation' ? 'Pinch-off at drain'
      : 'Continuous channel';

    const shape = inversionProfile(source, drain);
    const edge = shape.map((charge, index) => `${100 * index / (shape.length - 1)}% ${(100 * charge).toFixed(2)}%`);
    const profile = ['0% 0%', '100% 0%', ...edge.reverse()];
    return { source, drain, state, profile: `polygon(${profile.join(', ')})` };
  });

  readonly capacitor = computed(() => {
    const result = this.result();
    if (this.kind() !== 'moscap' || !result) return null;
    const { depletionWidth, maxDepletion, oxideNm } = result.metrics;
    return { depletionWidth, depth: 64 * depletionWidth / maxDepletion, oxideNm, state: result.regime };
  });

  readonly bipolar = computed(() => {
    const result = this.result();
    if (this.kind() !== 'bjt' || !result) return null;
    const { vbe, vbc, beDepletionRatio, bcDepletionRatio } = result.metrics;
    const bias = (voltage: number) => voltage > 0 ? 'Forward biased' : voltage < 0 ? 'Reverse biased' : 'Zero bias';
    const state = result.regime === 'Cutoff bias' ? 'Cutoff' : result.regime === 'Saturation bias' ? 'Saturation' : 'Forward active';
    const explanation = state === 'Cutoff'
      ? 'Neither junction injects excess electrons into the base.'
      : state === 'Saturation'
        ? 'Both junctions inject electrons into the base, increasing stored charge.'
        : 'The emitter injects electrons into the base. The collector junction collects them.';
    return {
      state, explanation, vbe, vbc,
      emitterBias: bias(vbe), collectorBias: bias(vbc),
      emitterBandHeight: 11 * beDepletionRatio, collectorBandHeight: 13 * bcDepletionRatio,
    };
  });

  readonly description = computed(() => {
    const label = (name: string) => this.i18n.t(name);
    const pn = this.junction();
    if (pn) return `${label('PN junction')}. ${label('Depletion region')}. ${label('p-side')}: ${this.format(pn.xp)} µm. ${label('n-side')}: ${this.format(pn.xn)} µm.`;
    const mos = this.transistor();
    if (mos) return `${label('NMOS transistor')}. ${label(mos.state)}. ${label('Inversion charge per oxide capacitance')}. ${label('Source')}: ${this.format(mos.source)} V. ${label('Drain')}: ${this.format(mos.drain)} V.`;
    const cap = this.capacitor();
    if (cap) return `${label('MOS capacitor')}. ${label(cap.state)}. ${label('Oxide')}: ${this.format(cap.oxideNm)} nm. ${label('Depletion depth')}: ${this.format(cap.depletionWidth)} µm.`;
    const bjt = this.bipolar();
    if (bjt) return `${label('NPN transistor')}. ${label(bjt.state)}. ${label('Base–emitter')}: ${label(bjt.emitterBias)}. ${label('Base–collector')}: ${label(bjt.collectorBias)}. ${label(bjt.explanation)}`;
    return label('3D device model');
  });
}
