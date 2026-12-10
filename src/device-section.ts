import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { inversionProfile, type DeviceKind } from './device-geometry';
import { DeviceModel3d } from './device-model-3d';
import { formatNumber, type Result } from './models';

@Component({
  selector: 'device-section',
  imports: [DeviceModel3d],
  templateUrl: './device-section.html',
  styleUrl: './device-section.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceSection {
  readonly kind = input.required<DeviceKind>();
  readonly result = input<Result | null>(null);
  readonly error = input('');
  readonly format = formatNumber;
  readonly show3d = signal(false);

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

  readonly description = computed(() => {
    const pn = this.junction();
    if (pn) return `PN junction. The depletion region extends ${this.format(pn.xp)} micrometers into p-type silicon and ${this.format(pn.xn)} micrometers into n-type silicon.`;
    const mos = this.transistor();
    if (mos) return `NMOS. ${mos.state}. The inversion charge magnitude divided by oxide capacitance is ${this.format(mos.source)} volts at the source and ${this.format(mos.drain)} volts at the drain.`;
    const cap = this.capacitor();
    if (cap) return `MOS capacitor. ${cap.state}. The oxide is ${this.format(cap.oxideNm)} nanometers thick, and the depletion depth is ${this.format(cap.depletionWidth)} micrometers.`;
    return 'Device model';
  });
}
