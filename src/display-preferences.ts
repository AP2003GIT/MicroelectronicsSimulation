import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';

export interface DisplaySettings {
  theme: 'dark' | 'light';
  largeText: boolean;
  reduceMotion: boolean;
}

export function readDisplaySettings(value: unknown): DisplaySettings {
  const stored = value as Partial<DisplaySettings> | null;
  return {
    theme: stored?.theme === 'light' ? 'light' : 'dark',
    largeText: stored?.largeText === true,
    reduceMotion: stored?.reduceMotion === true,
  };
}

@Injectable({ providedIn: 'root' })
export class DisplayPreferences {
  readonly settings = signal(readDisplaySettings(undefined));
  private readonly system = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly systemReduced = signal(this.system.matches);
  readonly reducedMotion = computed(() => this.settings().reduceMotion || this.systemReduced());

  constructor() {
    const change = (event: MediaQueryListEvent) => this.systemReduced.set(event.matches);
    this.system.addEventListener('change', change);
    inject(DestroyRef).onDestroy(() => this.system.removeEventListener('change', change));
    effect(() => {
      const root = document.documentElement;
      root.classList.toggle('light-theme', this.settings().theme === 'light');
      root.classList.toggle('large-text', this.settings().largeText);
      root.classList.toggle('reduce-motion', this.reducedMotion());
    });
  }

  set<K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]) {
    this.settings.update(settings => ({ ...settings, [key]: value }));
  }
}
