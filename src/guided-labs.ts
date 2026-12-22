import type { Model, ModelId, Result } from './models';

export const observationLimit = 900;
export type SramStep = 'weak' | 'strong';
export type LabReading = 'small' | 'large' | 'equilibrium' | 'reverse';

export interface LabStep {
  label: string;
  prompt: string;
  values: Record<string, number>;
  comparison?: SramStep;
  reading?: LabReading;
  fixed?: boolean;
}

interface GuidedLab {
  question: string;
  choices: readonly [string, string];
  steps: readonly LabStep[];
  observationPrompt: string;
}

export const guidedLabs: Partial<Record<ModelId, GuidedLab>> = {
  'common-source': {
    question: 'Predict which rail the drain output will clip against as you increase the input amplitude.',
    choices: ['Near the supply rail', 'Near ground'],
    steps: [
      { label: 'Small signal', values: { gateBias: 0.72, swing: 0.07 }, reading: 'small',
        prompt: 'Play one cycle. Compare the gate voltage and drain voltage as the input rises.' },
      { label: 'Large signal', values: { gateBias: 0.72, swing: 0.45 }, reading: 'large',
        prompt: 'Play again with the same bias and a larger input. Look for a flat segment in the drain waveform.' },
    ],
    observationPrompt: 'Which rail did the output approach? Explain what the transistor was doing when the output flattened.',
  },
  pn: {
    question: 'Predict how applying 3 V of reverse bias will change the depletion width.',
    choices: ['The region widens', 'The region narrows'],
    steps: [
      { label: 'Equilibrium', values: { bias: 0 }, reading: 'equilibrium', fixed: true,
        prompt: 'Inspect the depletion region at zero applied bias and record its width.' },
      { label: 'Reverse bias', values: { bias: -3 }, reading: 'reverse', fixed: true,
        prompt: 'Compare the depletion width at −3 V while the doping stays fixed.' },
    ],
    observationPrompt: 'How much did the width change? Use the plot or cross-section to compare the two sides.',
  },
};

export function guideSteps(model: Model): readonly LabStep[] {
  const presets = model.presets;
  if (model.id === 'sram') {
    return [
      { ...presets.find(preset => preset.label === 'Weak write')!, comparison: 'weak',
        prompt: 'Watch Q and its complement. At 12 ns, is Q still higher?' },
      { ...presets.find(preset => preset.label === 'Write a zero')!, comparison: 'strong',
        prompt: 'Keep the starting bit and supply the same. Watch whether stronger access pulls Q below its complement.' },
    ];
  }
  return guidedLabs[model.id]?.steps ?? presets.map(preset => ({ ...preset, prompt: '' }));
}

export type GuideResult = { width: number } | { low: number; high: number; rail: string };

export function observeLab(step: LabStep, result: Result, settings: Record<string, number>): GuideResult {
  if (step.fixed) return { width: result.metrics['width'] };
  const output = result.plots['amplifierOutput'].y;
  const low = Math.min(...output);
  const high = Math.max(...output);
  const railTolerance = settings['supply'] * 1e-6;
  return { low, high, rail: settings['supply'] - high < railTolerance ? 'Supply rail reached'
    : low < railTolerance ? 'Ground rail reached' : 'Output stayed between the rails' };
}
