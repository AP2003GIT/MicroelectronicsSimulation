import { decodeExperiment } from './experiment-state';
import { guidedLabs, observationLimit } from './guided-labs';
import { models, type ModelId } from './models';
import { readDisplaySettings } from './display-preferences';

export const workbenchViews = [
  { value: 'model', label: 'Model' }, { value: 'plot', label: 'Plot' },
  { value: 'split', label: 'Split view' }, { value: 'guide', label: 'Guide' },
] as const;
export type WorkbenchView = typeof workbenchViews[number]['value'];
export const recentLimit = 5;
export const splitMin = 36;
export const splitMax = 64;

export interface RecentExperiment {
  modelId: ModelId;
  plotId: string;
  values: Record<string, number>;
  view: WorkbenchView | null;
  threeD: boolean;
}

export function readWorkbench(data: string) {
  const recent: RecentExperiment[] = [];
  const favorites: ModelId[] = [];
  const guideNotes: Partial<Record<ModelId, string>> = {};
  let balance = 50;
  let display = readDisplaySettings(undefined);
  try {
    const stored = JSON.parse(data);
    if (stored?.version !== 1) return { recent, favorites, balance, guideNotes, display };
    display = readDisplaySettings(stored.display);
    if (Number.isFinite(stored.balance)) balance = Math.min(splitMax, Math.max(splitMin, stored.balance));
    for (const id of Array.isArray(stored.favorites) ? stored.favorites : []) {
      const model = models.find(entry => entry.id === id);
      if (model && !favorites.includes(model.id)) favorites.push(model.id);
    }
    for (const key of [...Object.keys(guidedLabs), 'mosfet'] as ModelId[]) {
      const note = stored.guideNotes?.[key];
      if (typeof note === 'string') guideNotes[key] = note.slice(0, observationLimit);
    }
    for (const entry of Array.isArray(stored.recent) ? stored.recent.slice(0, recentLimit) : []) {
      try {
        const { modelId, plotId, values } = decodeExperiment({ ...entry, version: 1, appVersion: '' });
        if (recent.some(item => item.modelId === modelId) || typeof entry.threeD !== 'boolean') continue;
        const view = workbenchViews.find(mode => mode.value === entry.view)?.value ?? null;
        recent.push({ modelId, plotId, values, threeD: entry.threeD, view });
      } catch {
        // Skip entries that refer to unavailable models or settings.
      }
    }
  } catch {
    // An empty or unreadable session starts from the normal defaults.
  }
  return { recent, favorites, balance, guideNotes, display };
}
