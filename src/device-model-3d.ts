import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, effect,
  inject, input, signal, viewChild,
} from '@angular/core';
import {
  Color, DirectionalLight, GridHelper, HemisphereLight, PerspectiveCamera, Scene, Spherical, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createDeviceMesh } from './device-meshes';
import { baseCarrierProfile, type DeviceKind } from './device-geometry';
import type { Result } from './models';

@Component({
  selector: 'device-model-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="model-surface" #surface>
      <canvas #canvas [attr.aria-label]="description()" role="img"></canvas>
      @if (unavailable()) {
        <p class="model-placeholder" role="status">3D rendering is unavailable in this browser. The 2D cross-section is available.</p>
      }
    </div>
    @if (!unavailable()) {
      <div class="model-controls">
        <p>Drag to orbit. Scroll or pinch to zoom.</p>
        <div class="model-actions" aria-label="3D camera controls" role="group">
          <button type="button" class="quiet-button" (click)="rotate(-1)">Rotate left</button>
          <button type="button" class="quiet-button" (click)="rotate(1)">Rotate right</button>
          <button type="button" class="quiet-button" aria-label="Zoom out" (click)="zoom(1.2)">−</button>
          <button type="button" class="quiet-button" aria-label="Zoom in" (click)="zoom(0.83)">+</button>
          <button type="button" class="quiet-button" (click)="reset()">Reset view</button>
        </div>
      </div>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .model-surface { position: relative; height: clamp(230px, 30vw, 350px); overflow: hidden; background: var(--plot); border: 1px solid var(--border); border-radius: var(--radius); }
    canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
    canvas:active { cursor: grabbing; }
    .model-placeholder { position: absolute; inset: 0; display: grid; place-items: center; padding: 16px; text-align: center; background: var(--plot); color: var(--muted); }
    .model-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; margin-top: 8px; color: var(--muted); font-size: var(--type-sm); }
    .model-actions { display: flex; flex-wrap: wrap; gap: 0 4px; }
    .model-actions button { min-width: 44px; }
  `,
})
export class DeviceModel3d {
  readonly kind = input.required<DeviceKind>();
  readonly result = input.required<Result>();
  readonly description = input.required<string>();
  readonly unavailable = signal(false);
  private readonly ready = signal(false);
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(36, 1, 0.1, 80);
  private readonly grid = new GridHelper(18, 30, 0x593971, 0x30203e);
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private renderer?: WebGLRenderer;
  private controls?: OrbitControls;
  private mesh?: ReturnType<typeof createDeviceMesh>;
  private activeKind?: DeviceKind;
  private observer?: ResizeObserver;
  private frame = 0;
  private lastFrame = 0;
  private target: number[] = [];
  private displayed: number[] = [];

  constructor() {
    afterNextRender(() => this.mount());
    effect(() => {
      const result = this.result();
      const kind = this.kind();
      if (this.ready()) this.apply(kind, result);
    });
    inject(DestroyRef).onDestroy(() => this.teardown());
  }

  rotate(direction: number) {
    const controls = this.controls;
    if (!controls) return;
    const offset = this.camera.position.clone().sub(controls.target);
    const orbit = new Spherical().setFromVector3(offset);
    orbit.theta += direction * Math.PI / 8;
    this.camera.position.copy(offset.setFromSpherical(orbit).add(controls.target));
    controls.update();
    this.invalidate();
  }

  zoom(factor: number) {
    const controls = this.controls;
    if (!controls) return;
    const offset = this.camera.position.clone().sub(controls.target);
    const distance = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * factor));
    this.camera.position.copy(offset.setLength(distance).add(controls.target));
    controls.update();
    this.invalidate();
  }

  reset() {
    const controls = this.controls;
    if (!controls) return;
    this.camera.position.set(7.6, 4.9, 10.8).multiplyScalar(Math.max(1, 0.93 / this.camera.aspect));
    controls.target.set(0, -0.18, 0);
    controls.update();
    this.invalidate();
  }

  private mount() {
    const canvas = this.canvas().nativeElement;
    try {
      this.renderer = new WebGLRenderer({ canvas, antialias: true });
    } catch {
      this.unavailable.set(true);
      return;
    }
    this.renderer.setClearColor(new Color(0x161025));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.add(new HemisphereLight(0xfff2ff, 0x59516a, 1.9));
    const key = new DirectionalLight(0xffe8e8, 2.1);
    key.position.set(3, 8, 6);
    this.scene.add(key);
    this.grid.position.y = -1.06;
    this.scene.add(this.grid);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.minDistance = 5.8;
    this.controls.maxDistance = 25;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.addEventListener('change', this.invalidate);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.surface().nativeElement);
    canvas.addEventListener('webglcontextlost', this.contextLost);
    this.resize();
    this.reset();
    this.ready.set(true);
  }

  private resize() {
    const { clientWidth, clientHeight } = this.surface().nativeElement;
    if (!clientWidth || !clientHeight) return;
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(clientWidth, clientHeight, false);
    this.invalidate();
  }

  private apply(kind: DeviceKind, result: Result) {
    const m = result.metrics;
    if (kind === 'pn') this.target = [m['xp'] / m['sectionSpan'], m['xn'] / m['sectionSpan']];
    else if (kind === 'mosfet') this.target = [m['sourceInversion'], m['drainInversion']];
    else if (kind === 'bjt') {
      this.target = [m['beDepletionRatio'], m['bcDepletionRatio'], ...baseCarrierProfile(m['emitterExcess'], m['collectorExcess'])];
    }
    else this.target = [m['depletionWidth'] / m['maxDepletion'], m['oxideNm'], result.regime === 'Depletion' || result.regime === 'Flat band' ? 0 : 1];
    if (this.activeKind !== kind || !this.mesh) {
      this.removeDevice();
      this.activeKind = kind;
      this.mesh = createDeviceMesh(kind);
      this.scene.add(this.mesh.group);
      this.displayed = [...this.target];
      this.reset();
    }
    this.invalidate();
  }

  private readonly invalidate = () => {
    if (this.renderer && !this.unavailable() && !this.frame) this.frame = requestAnimationFrame(this.render);
  };

  private readonly render = (time: number) => {
    this.frame = 0;
    const elapsed = this.lastFrame ? Math.min(100, time - this.lastFrame) : 16;
    this.lastFrame = time;
    let moving = false;
    const factor = 1 - Math.exp(-elapsed / 45);
    for (let i = 0; i < this.target.length; i++) {
      const distance = this.target[i] - this.displayed[i];
      if (this.reducedMotion.matches || Math.abs(distance) < 0.001) this.displayed[i] = this.target[i];
      else {
        this.displayed[i] += distance * factor;
        moving = true;
      }
    }
    this.mesh?.update(this.displayed);
    this.renderer?.render(this.scene, this.camera);
    if (moving) this.invalidate();
    else this.lastFrame = 0;
  };

  private readonly contextLost = () => {
    this.unavailable.set(true);
    cancelAnimationFrame(this.frame);
  };

  private removeDevice() {
    if (!this.mesh) return;
    this.scene.remove(this.mesh.group);
    this.mesh.dispose();
  }

  private teardown() {
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    this.controls?.dispose();
    this.removeDevice();
    this.grid.geometry.dispose();
    this.grid.material.dispose();
    this.renderer?.domElement.removeEventListener('webglcontextlost', this.contextLost);
    this.renderer?.dispose();
  }
}
