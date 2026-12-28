import type { ModelId, Result } from './models';

export async function fetchSimulation(model: ModelId, values: Record<string, number>, signal: AbortSignal): Promise<Result> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) params.set(key, String(value));
  const response = await fetch('/api/simulations/' + model + '?' + params, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => undefined);
    throw new Error(body?.error ?? 'The Java simulation server is unavailable. Check that it is running, then retry.');
  }
  return response.json();
}
