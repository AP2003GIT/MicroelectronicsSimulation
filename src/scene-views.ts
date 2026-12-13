import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { DeviceModel3d } from './device-model-3d';
import { FlatView, type FlatKind } from './flat-view';
import { TrPipe } from './i18n';
import type { Result } from './models';

@Component({
  selector: 'nano-scene-views',
  imports: [TrPipe, FlatView, DeviceModel3d],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="view-group dimension-switch" role="group" [attr.aria-label]="'Device view' | tr">
      <button type="button" [attr.aria-pressed]="!threeD()" (click)="threeD.set(false)">{{ '2D view' | tr }}</button>
      <button type="button" [attr.aria-pressed]="threeD()" (click)="threeD.set(true)">{{ '3D view' | tr }}</button>
    </div>
    @if (threeD()) {
      @defer (on immediate) {
        <device-model-3d [kind]="kind()" [result]="result()" [description]="description()"></device-model-3d>
      } @placeholder {
        <p class="scene-loading">{{ 'Loading the 3D view…' | tr }}</p>
      }
    } @else {
      <nano-flat-view [kind]="kind()" [result]="result()" [description]="description()"></nano-flat-view>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .dimension-switch { width: fit-content; max-width: 100%; margin-bottom: 8px; }
    .scene-loading { color: var(--muted); background: var(--plot); border-radius: var(--radius); padding: 16px; }
  `,
})
export class SceneViews {
  readonly kind = input.required<FlatKind>();
  readonly result = input.required<Result>();
  readonly description = input.required<string>();
  readonly threeD = model(true);
}
