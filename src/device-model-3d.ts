import { TrPipe } from './i18n';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, effect,
  inject, input, signal, viewChild,
} from '@angular/core';
import {
  Color, DirectionalLight, GridHelper, HemisphereLight, PerspectiveCamera, Raycaster, Scene, Spherical, Vector2, WebGLRenderer, type Group,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createDeviceMesh } from './device-meshes';
import { circuitSceneValues, createCircuitMesh } from './circuit-meshes';
import { createDiffusionMesh } from './diffusion-mesh';
import { baseCarrierProfile, isAnimatedCircuitKind, isAppliedKind, isCircuitKind, isQuantumKind, type CircuitKind, type SceneKind } from './device-geometry';
import { animatedCircuitValues, createAnimatedCircuitMesh } from './experiment-meshes';
import { appliedCircuitValues, createAppliedMesh } from './applied-meshes';
import { createQuantumMesh } from './quantum-meshes';
import type { Result, Samples } from './models';
import { ModelInspection } from './model-inspector';
import { DisplayPreferences } from './display-preferences';

const playbackOnly = new Set<SceneKind>(['mems', 'sram', 'common-source', 'drude', 'strain-bridge']);

@Component({
  imports: [TrPipe],
  selector: 'device-model-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (quantum() && !unavailable()) {
      <div class="quantum-controls">
        <div class="view-group" role="group" [attr.aria-label]="'3D quantum quantity' | tr">
          <button type="button" [attr.aria-pressed]="!density()" (click)="setDensity(false)">{{ 'Wavefunction' | tr }}</button>
          <button type="button" [attr.aria-pressed]="density()" (click)="setDensity(true)">{{ 'Probability density' | tr }}</button>
        </div>
        @if (!density()) {
          <div class="model-actions" role="group" [attr.aria-label]="'Wavefunction phase' | tr">
            <button type="button" class="quiet-button" (click)="togglePhase()">{{ phasePlaying() ? 'Pause phase' : 'Play phase' | tr }}</button>
            <button type="button" class="quiet-button" (click)="resetPhase()">{{ 'Reset phase' | tr }}</button>
          </div>
        }
      </div>
    }
    <div class="model-surface" #surface>
      <canvas #canvas [attr.aria-label]="description() + (quantum() ? '. ' + ((density() ? 'Probability density' : 'Complex wavefunction') | tr) : '')" role="img"
        (capturemodel)="capture($event)" (pointerdown)="startPick($event)" (pointerup)="pickPart($event)"
        (pointercancel)="pickStart = undefined"></canvas>
      @if (unavailable()) {
        <p class="model-placeholder" role="status">{{ '3D rendering is unavailable.' | tr }} {{ 'Select the 2D view.' | tr }}</p>
      }
    </div>
    @if (!unavailable()) {
      @if (quantum()) {
        <div class="wave-axes">
          <strong>{{ density() ? 'Height: |ψ|²' : 'Height: Re ψ · Depth: Im ψ' | tr }}</strong>
          <span>{{ density() ? 'Density stays fixed under a global phase rotation.' : 'Phase playback uses a fixed display speed.' | tr }}</span>
        </div>
      }
      <div class="model-controls">
        <p>{{ 'Drag to orbit. Scroll or pinch to zoom.' | tr }}</p>
        @if (animated()) {
          <button type="button" class="quiet-button" (click)="toggleMotion()">{{ motionPlaying() ? 'Pause motion' : 'Play motion' | tr }}</button>
        }
        <div class="model-actions" [attr.aria-label]="'3D camera controls' | tr" role="group">
          <button type="button" class="quiet-button" (click)="rotate(-1)">{{ 'Rotate left' | tr }}</button>
          <button type="button" class="quiet-button" (click)="rotate(1)">{{ 'Rotate right' | tr }}</button>
          <button type="button" class="quiet-button" [attr.aria-label]="'Zoom out' | tr" (click)="zoom(1.2)">−</button>
          <button type="button" class="quiet-button" [attr.aria-label]="'Zoom in' | tr" (click)="zoom(0.83)">+</button>
          <button type="button" class="quiet-button" (click)="reset()">{{ 'Reset view' | tr }}</button>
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
    .quantum-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-bottom: 8px; }
    .wave-axes { display: flex; flex-wrap: wrap; gap: 4px 10px; color: var(--muted); font-size: var(--type-sm); margin-top: 8px; }
    .wave-axes strong { color: var(--accent); }
  `,
})
export class DeviceModel3d {
  readonly kind = input.required<SceneKind>();
  readonly result = input.required<Result>();
  readonly description = input.required<string>();
  readonly unavailable = signal(false);
  readonly quantum = () => isQuantumKind(this.kind());
  readonly animated = () => isAnimatedCircuitKind(this.kind()) || (isAppliedKind(this.kind()) && !playbackOnly.has(this.kind()));
  readonly density = signal(false);
  readonly phasePlaying = signal(false);
  private readonly ready = signal(false);
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly scene = new Scene();
  private readonly inspection = inject(ModelInspection);
  private readonly ray = new Raycaster();
  private readonly pointer = new Vector2();
  protected pickStart?: { x: number; y: number; id: number; dragged: boolean };
  private readonly camera = new PerspectiveCamera(36, 1, 0.1, 80);
  private readonly grid = new GridHelper(18, 30, 0x593971, 0x30203e);
  private readonly display = inject(DisplayPreferences);
  readonly motionPlaying = signal(!this.display.reducedMotion());
  private renderer?: WebGLRenderer;
  private controls?: OrbitControls;
  private mesh?: { group: Group; update(values: readonly number[], seconds: number): boolean | void; dispose(): void };
  private activeKind?: SceneKind;
  private quantumMesh?: ReturnType<typeof createQuantumMesh>;
  private diffusionMesh?: ReturnType<typeof createDiffusionMesh>;
  private wave?: Samples;
  private regionWidth = 0;
  private phase = 0;
  private observer?: ResizeObserver;
  private drawable = false;

  protected startPick(event: PointerEvent) {
    if (!event.isPrimary) {
      if (this.pickStart) this.pickStart.dragged = true;
      return;
    }
    if (event.button === 0) this.pickStart = { x: event.clientX, y: event.clientY, id: event.pointerId, dragged: false };
  }

  protected pickPart(event: PointerEvent) {
    const start = this.pickStart;
    if (!start || start.id !== event.pointerId) return;
    this.pickStart = undefined;
    if (!this.mesh || start.dragged || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const bounds = this.canvas().nativeElement.getBoundingClientRect();
    this.pointer.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
    this.ray.setFromCamera(this.pointer, this.camera);
    const hit = this.ray.intersectObject(this.mesh.group, true).find(item => item.object.visible);
    const part = hit?.object.userData['part'];
    if (typeof part === 'string') this.inspection.select(this.kind(), part);
  }
  private frame = 0;
  private lastFrame = 0;
  private target: number[] = [];
  private displayed: number[] = [];

  constructor() {
    afterNextRender(() => this.mount());
    effect(() => {
      if (this.display.reducedMotion()) {
        this.motionPlaying.set(false);
        this.phasePlaying.set(false);
      }
    });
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

  protected capture(event: Event) {
    if (!this.renderer || !this.drawable || this.unavailable()) return;
    this.renderer.render(this.scene, this.camera);
    event.preventDefault();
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
    if (this.kind() === 'diffusion') this.camera.position.set(2.1, 3.0, 9.5);
    else if (this.quantum()) this.camera.position.set(3.0, 4.2, 11.7);
    else if (this.kind() === 'ring') this.camera.position.set(6.8, 7.5, 10.2);
    else this.camera.position.set(7.6, 4.9, 10.8);
    const fittingAspect = this.kind() === 'diffusion' ? 1.28 : 0.93;
    this.camera.position.multiplyScalar(Math.max(1, fittingAspect / this.camera.aspect));
    controls.target.set(0, -0.18, 0);
    controls.update();
    this.invalidate();
  }

  setDensity(density: boolean) {
    this.density.set(density);
    if (density) this.phasePlaying.set(false);
    this.invalidate();
  }

  togglePhase() {
    this.phasePlaying.update(playing => !playing);
    this.invalidate();
  }

  resetPhase() {
    this.phasePlaying.set(false);
    this.phase = 0;
    this.invalidate();
  }

  toggleMotion() {
    this.motionPlaying.update(playing => !playing);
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
    this.renderer.setClearColor(new Color(0x14141d));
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
    this.drawable = clientWidth > 0 && clientHeight > 0;
    if (!this.drawable) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.lastFrame = 0;
      return;
    }
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(clientWidth, clientHeight, false);
    this.invalidate();
  }

  private apply(kind: SceneKind, result: Result) {
    const m = result.metrics;
    if (kind !== this.activeKind) {
      this.removeModel();
      this.activeKind = kind;
      this.grid.position.y = isQuantumKind(kind) ? -1.7 : -1.06;
      this.phase = 0;
      this.reset();
    }
    if (isQuantumKind(kind)) {
      this.wave = result.plots['wave'];
      this.regionWidth = m['regionWidth'];
      if (this.wave && !this.quantumMesh) {
        this.quantumMesh = createQuantumMesh(kind, this.wave.x.length);
        this.scene.add(this.quantumMesh.group);
      }
      this.invalidate();
      return;
    }
    if (kind === 'diffusion') {
      const concentration = result.plots['concentration'];
      if (!this.diffusionMesh) {
        this.diffusionMesh = createDiffusionMesh(concentration.x.length);
        this.scene.add(this.diffusionMesh.group);
      }
      this.diffusionMesh.update(concentration, result.plots['initial'], m['spread'], m['remaining']);
      this.invalidate();
      return;
    }
    if (isCircuitKind(kind)) {
      this.applyCircuit(kind, result);
      return;
    }
    if (kind === 'pn') this.target = [m['xp'] / m['sectionSpan'], m['xn'] / m['sectionSpan']];
    else if (kind === 'mosfet') this.target = [m['sourceInversion'], m['drainInversion']];
    else if (kind === 'bjt') {
      this.target = [m['beDepletionRatio'], m['bcDepletionRatio'], ...baseCarrierProfile(m['emitterExcess'], m['collectorExcess'])];
    }
    else this.target = [m['depletionWidth'] / m['maxDepletion'], m['oxideNm'], result.regime === 'Depletion' || result.regime === 'Flat band' ? 0 : 1];
    if (!this.mesh) {
      this.mesh = createDeviceMesh(kind);
      this.scene.add(this.mesh.group);
      this.displayed = [...this.target];
    }
    this.invalidate();
  }

  private applyCircuit(kind: CircuitKind, result: Result) {
    const applied = isAppliedKind(kind);
    const animated = isAnimatedCircuitKind(kind);
    this.target = applied ? appliedCircuitValues(kind, result)
      : animated ? animatedCircuitValues(kind, result) : circuitSceneValues(kind, result);
    if (!this.mesh) {
      this.mesh = applied ? createAppliedMesh(kind) : animated ? createAnimatedCircuitMesh(kind) : createCircuitMesh(kind);
      this.scene.add(this.mesh.group);
      this.displayed = [...this.target];
    }
    this.invalidate();
  }

  private readonly invalidate = () => {
    if (this.drawable && this.renderer && !this.unavailable() && !this.frame) this.frame = requestAnimationFrame(this.render);
  };

  private readonly render = (time: number) => {
    this.frame = 0;
    const elapsed = this.lastFrame ? Math.min(100, time - this.lastFrame) : 16;
    this.lastFrame = time;
    if (this.quantumMesh && this.wave) {
      const rotating = this.phasePlaying() && !this.density();
      if (rotating) this.phase = (this.phase - 0.0018 * elapsed) % (2 * Math.PI);
      this.quantumMesh.update(this.wave, this.regionWidth, this.phase, this.density());
      this.renderer?.render(this.scene, this.camera);
      if (rotating) this.invalidate();
      else this.lastFrame = 0;
      return;
    }
    let moving = false;
    const factor = 1 - Math.exp(-elapsed / 45);
    for (let i = 0; i < this.target.length; i++) {
      const distance = this.target[i] - this.displayed[i];
      if (this.display.reducedMotion() || Math.abs(distance) < 0.001) this.displayed[i] = this.target[i];
      else {
        this.displayed[i] += distance * factor;
        moving = true;
      }
    }
    const animate = !!this.mesh && this.animated() && this.motionPlaying();
    const hasMotion = this.mesh?.update(this.displayed, animate ? elapsed / 1000 : 0);
    this.renderer?.render(this.scene, this.camera);
    if (moving || (animate && hasMotion)) this.invalidate();
    else this.lastFrame = 0;
  };

  private readonly contextLost = () => {
    this.unavailable.set(true);
    cancelAnimationFrame(this.frame);
  };

  private removeModel() {
    if (this.mesh) {
      this.scene.remove(this.mesh.group);
      this.mesh.dispose();
      this.mesh = undefined;
    }
    if (this.quantumMesh) {
      this.scene.remove(this.quantumMesh.group);
      this.quantumMesh.dispose();
      this.quantumMesh = undefined;
      this.wave = undefined;
    }
    if (this.diffusionMesh) {
      this.scene.remove(this.diffusionMesh.group);
      this.diffusionMesh.dispose();
      this.diffusionMesh = undefined;
    }
  }

  private teardown() {
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    this.controls?.dispose();
    this.removeModel();
    this.grid.geometry.dispose();
    this.grid.material.dispose();
    this.renderer?.domElement.removeEventListener('webglcontextlost', this.contextLost);
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
  }
}
