import { version as appVersion } from '../package.json';
import { models, type Model, type ModelId } from './models';

export { appVersion };

export type CursorPositions = { A: number; B: number };

export interface ExperimentState {
  version: 1;
  appVersion: string;
  modelId: ModelId;
  plotId: string;
  values: Record<string, number>;
  baseline?: Record<string, number>;
  cursors?: CursorPositions;
}

export interface PlotSnapshot {
  kind?: 'workbench';
  source: string;
  title: string;
  width: number;
  height: number;
  state: ExperimentState;
}

export function decodeExperiment(payload: unknown): ExperimentState {
  const state = payload as ExperimentState | null;
  const model = models.find(model => model.id === state?.modelId);
  if (!state || state.version !== 1 || typeof state.appVersion !== 'string' || state.appVersion.length > 40 ||
      !model || !model.views.some(view => view.id === state.plotId) || !validValues(state.values, model) ||
      (state.baseline !== undefined && !validValues(state.baseline, model)) ||
      (state.cursors !== undefined && (!state.cursors || !Number.isFinite(state.cursors.A) || !Number.isFinite(state.cursors.B)))) {
    throw new Error('This saved experiment is incompatible with this version of NanoLab.');
  }
  return state;
}

function validValues(values: Record<string, number>, model: Model) {
  return !!values && typeof values === 'object' && !Array.isArray(values) &&
    Object.keys(values).length === model.parameters.length &&
    model.parameters.every(({ key, min, max }) =>
      Object.hasOwn(values, key) && Number.isFinite(values[key]) && values[key] >= min && values[key] <= max);
}
