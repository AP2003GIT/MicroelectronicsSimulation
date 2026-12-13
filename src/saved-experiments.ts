import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { decodeExperiment, type ExperimentState } from './experiment-state';
import { I18n, TrPipe } from './i18n';

interface SavedExperiment {
  id: string;
  title: string;
}

const endpoint = '/api/experiments';

@Component({
  selector: 'nano-saved-experiments',
  imports: [TrPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="panel experiment-library" (toggle)="readLibrary($event)">
      <summary>{{ 'Saved experiments' | tr }}</summary>
      <div class="experiment-library-body">
        <form class="experiment-save" (submit)="save($event, title)">
          <label>{{ 'Experiment name' | tr }}
            <input #title type="text" maxlength="80" [placeholder]="modelTitle()">
          </label>
          <button type="submit" class="csv-button" [disabled]="busy() || restoring() || !current()">{{ 'Save experiment' | tr }}</button>
        </form>
        @if (message()) { <p role="status">{{ message() | tr }}</p> }
        <ul class="experiment-list">
          @for (entry of entries(); track entry.id) {
            <li>
              <span>{{ entry.title }}</span>
              <button type="button" class="quiet-button" (click)="open(entry.id)" [disabled]="busy() || restoring()">{{ 'Reopen experiment' | tr }}</button>
              <button type="button" class="quiet-button" (click)="remove(entry)" [disabled]="busy() || restoring()">{{ 'Delete' | tr }}</button>
            </li>
          } @empty {
            @if (!busy()) { <li>{{ 'No saved experiments yet.' | tr }}</li> }
          }
        </ul>
      </div>
    </details>
  `,
})
export class SavedExperiments {
  private readonly i18n = inject(I18n);
  readonly current = input<ExperimentState | null>(null);
  readonly modelTitle = input.required<string>();
  readonly restoring = input(false);
  readonly reopen = output<ExperimentState>();
  protected readonly entries = signal<SavedExperiment[]>([]);
  protected readonly busy = signal(false);
  protected readonly message = signal('');

  protected readLibrary(event: Event) {
    if ((event.target as HTMLDetailsElement).open && !this.busy()) void this.run(async () => {
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error('NanoLab could not access saved experiments.');
      this.entries.set(await response.json());
    });
  }

  protected save(event: SubmitEvent, title: HTMLInputElement) {
    event.preventDefault();
    const state = this.current();
    if (!state || this.busy()) return;
    void this.run(async () => {
      const id = crypto.randomUUID();
      const query = new URLSearchParams({ title: title.value.trim() || this.modelTitle() });
      const response = await fetch(endpoint + '/' + id + '?' + query, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' },
        body: JSON.stringify(state),
      });
      if (!response.ok) throw new Error('NanoLab could not save the experiment.');
      const saved: SavedExperiment = await response.json();
      this.entries.update(entries => [saved, ...entries]);
      title.value = '';
      this.message.set('Experiment saved on this device.');
    });
  }

  protected open(id: string) {
    void this.run(async () => {
      const response = await fetch(endpoint + '/' + id);
      if (!response.ok) throw new Error('NanoLab could not open the experiment.');
      this.reopen.emit(decodeExperiment(await response.json()));
    });
  }

  protected remove(entry: SavedExperiment) {
    if (!window.confirm(this.i18n.t('Delete saved experiment “{title}”?', { title: entry.title }))) return;
    void this.run(async () => {
      const url = endpoint + '/' + entry.id;
      const read = await fetch(url);
      const revision = read.headers.get('ETag');
      if (!read.ok || !revision) throw new Error('NanoLab could not open the experiment.');
      await read.body?.cancel();
      const response = await fetch(url, { method: 'DELETE', headers: { 'If-Match': revision } });
      if (!response.ok) throw new Error('NanoLab could not delete the experiment.');
      this.entries.update(entries => entries.filter(saved => saved.id !== entry.id));
    });
  }

  private async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set('');
    try {
      await action();
    } catch (error) {
      this.message.set(error instanceof Error ? error.message : 'NanoLab could not access saved experiments.');
    } finally {
      this.busy.set(false);
    }
  }
}
