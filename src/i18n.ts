import { Injectable, Pipe, inject, signal } from '@angular/core';
import { interfaceMessages } from './i18n-interface';
import { lessonMessages } from './i18n-lessons';
import { modelMessages } from './i18n-models';
import { workspaceMessages } from './i18n-workspace';

export const languages = [
  { id: 'en', name: 'English' },
  { id: 'sr-Latn', name: 'Srpski (latinica)' },
  { id: 'de', name: 'Deutsch' },
  { id: 'fr', name: 'Français' },
  { id: 'hr', name: 'Hrvatski' },
  { id: 'es', name: 'Español' },
  { id: 'ru', name: 'Русский' },
  { id: 'zh-Hans', name: '简体中文' },
] as const;

type Locale = typeof languages[number]['id'];
type Replacements = Record<string, string | number>;
type Workspace = 'lab' | 'notebook';
interface DesktopBridge extends EventTarget {
  postMessage(message: string): void;
}

const columns = { 'sr-Latn': 0, de: 1, fr: 2, es: 3, ru: 4, 'zh-Hans': 5, hr: 6 };
const messages = new Map<string, string[]>();
for (const row of [interfaceMessages, modelMessages, lessonMessages, workspaceMessages].join('\n').trim().split(/\r?\n/)) {
  const [source, ...translations] = row.split('¦');
  if (source && translations.length) messages.set(source, translations);
}

const storageKey = 'nanolab-language';
const workbenchKey = 'nanolab-workbench';

@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly bridge = (window as Window & { chrome?: { webview?: DesktopBridge } }).chrome?.webview;
  private readonly selected = signal<Locale>('en');
  readonly desktop = !!this.bridge;
  readonly locale = this.selected.asReadonly();

  connect(showWorkspace: (workspace: Workspace) => void, loadWorkbench: (data: string) => void) {
    if (!this.bridge) {
      try {
        this.setLocale(localStorage.getItem(storageKey));
      } catch {
        // The browser may disable local storage.
      }
      let state = '';
      try { state = localStorage.getItem(workbenchKey) ?? ''; } catch { /* Storage may be disabled. */ }
      loadWorkbench(state);
      return;
    }
    this.bridge.addEventListener('message', event => {
      const message = (event as MessageEvent).data;
      if (message?.type === 'language') this.setLocale(message.value);
      if (message?.type === 'workbench' && typeof message.value === 'string') loadWorkbench(message.value);
      if (message?.type === 'workspace' && (message.value === 'lab' || message.value === 'notebook')) {
        showWorkspace(message.value);
      }
    });
    this.bridge.postMessage('nanolab-ready');
  }

  saveWorkbench(data: string) {
    try {
      if (this.bridge) this.bridge.postMessage('save-workbench:' + data);
      else localStorage.setItem(workbenchKey, data);
    } catch {
      // Workbench controls remain usable when settings cannot be written.
    }
  }

  select(value: string) {
    if (!this.setLocale(value)) return;
    try {
      localStorage.setItem(storageKey, this.locale());
    } catch {
      // The current language still works without persistence.
    }
  }

  private setLocale(value: unknown) {
    const language = languages.find(language => language.id === value);
    if (!language) return false;
    this.selected.set(language.id);
    document.documentElement.lang = language.id;
    return true;
  }

  t(source: string, replacements: Replacements = {}): string {
    const locale = this.locale();
    if (locale === 'en') return this.fill(source, replacements);
    const translations = messages.get(source);
    if (translations) {
      return this.fill(translations[columns[locale]] || (locale === 'hr' ? translations[0] : '') || source, replacements);
    }
    const state = /^State n = (\d+)$/.exec(source);
    if (state) return this.t('State n = {n}', { n: state[1] });
    const stages = /^(\d+) inverting stages$/.exec(source);
    if (stages) return this.t('{n} inverting stages', { n: stages[1] });
    const units = /^(.+?)( \([^()]+\))$/.exec(source);
    if (units && messages.has(units[1])) return this.t(units[1]) + units[2];
    const sweep = /^(.+) sweep$/.exec(source);
    if (sweep && messages.has(sweep[1])) return this.t('Sweep: {quantity}', { quantity: this.t(sweep[1]) });
    return source;
  }

  modelText(kind: 'overview' | 'exercise' | 'notes' | 'scene', id: string, english: string) {
    const key = kind + '.' + id;
    return this.locale() === 'en' || !messages.has(key) ? english : this.t(key);
  }

  plotTitle(view: { title: string; x: string; y: string }) {
    if (this.locale() === 'en' || messages.has(view.title)) return this.t(view.title);
    return this.t('{y} versus {x}', { y: this.t(view.y), x: this.t(view.x) });
  }

  private fill(template: string, replacements: Replacements) {
    return template.replace(/\{(\w+)\}/g, (token, key) => Object.hasOwn(replacements, key) ? String(replacements[key]) : token);
  }
}

@Pipe({ name: 'tr', pure: false })
export class TrPipe {
  private readonly i18n = inject(I18n);
  transform(source: string, replacements?: Replacements) {
    return this.i18n.t(source, replacements);
  }
}
