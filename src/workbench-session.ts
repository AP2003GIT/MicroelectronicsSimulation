import { decodeExperiment } from './experiment-state';
import type { ModelId } from './models';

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
  let balance = 50;
  try {
    const stored = JSON.parse(data);
    if (stored?.version !== 1) return { recent, balance };
    if (Number.isFinite(stored.balance)) balance = Math.min(splitMax, Math.max(splitMin, stored.balance));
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
  return { recent, balance };
}
