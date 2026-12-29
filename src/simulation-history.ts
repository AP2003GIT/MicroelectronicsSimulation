import { signal } from '@angular/core';
import type { ModelId } from './models';

export interface SimulationSettings {
  values: Record<string, number>;
  plotId: string;
}

interface History {
  past: SimulationSettings[];
  future: SimulationSettings[];
  group?: object;
}

export class SimulationHistory {
  private readonly entries = signal(new Map<ModelId, History>());

  record(model: ModelId, previous: SimulationSettings, group?: object) {
    const history = this.entries().get(model);
    if (group && group === history?.group) return;
    this.save(model, { past: [...(history?.past ?? []).slice(-29), previous], future: [], group });
  }

  available(model: ModelId, redo: boolean) {
    const history = this.entries().get(model);
    return !!(redo ? history?.future.length : history?.past.length);
  }

  step(model: ModelId, current: SimulationSettings, redo: boolean) {
    const history = this.entries().get(model);
    if (!history) return;
    const previous = (redo ? history.future : history.past).at(-1);
    if (!previous) return;
    this.save(model, redo
      ? { past: [...history.past, current], future: history.future.slice(0, -1) }
      : { past: history.past.slice(0, -1), future: [...history.future, current] });
    return previous;
  }

  private save(model: ModelId, history: History) {
    this.entries.update(entries => new Map(entries).set(model, history));
  }
}
