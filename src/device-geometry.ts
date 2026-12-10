export type DeviceKind = 'pn' | 'mosfet' | 'moscap';

export function inversionProfile(source: number, drain: number) {
  // The long-channel gradual-channel model makes |Qinv|² linear in x/L.
  return Array.from({ length: 17 }, (_, index) => {
    const x = index / 16;
    return Math.sqrt((1 - x) * source * source + x * drain * drain) / 3;
  });
}
