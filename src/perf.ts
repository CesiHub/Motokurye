import * as THREE from 'three';

export interface DriveFrameStats {
  fps: number;
  p99Ms: number;
  onePercentLowFps: number;
  stutters: number;
  sampleCount: number;
  renderScale: number;
}

/**
 * Tracks rolling driving frame times (FPS, p99, 1% low, stutter count)
 * and provides a one-way session RenderBudget safety valve that smoothly
 * steps down pixel ratio without rebuilding textures or geometries.
 */
export class FramePacer {
  private samples: number[] = [];
  private readonly maxSamples = 90;
  public fps = 60;
  public p99Ms = 16.7;
  public onePercentLowFps = 60;
  public stutters = 0;

  record(dtSec: number): void {
    const ms = Math.max(1, Math.min(250, dtSec * 1000));
    this.samples.push(ms);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
    if (ms > 42) {
      this.stutters += 1;
    }
    if (this.samples.length >= 10) {
      let sum = 0;
      for (const s of this.samples) sum += s;
      const avg = sum / this.samples.length;
      this.fps = Math.round(1000 / Math.max(1, avg));
      const sorted = [...this.samples].sort((a, b) => a - b);
      const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.98))];
      this.p99Ms = Math.round(p99 * 10) / 10;
      this.onePercentLowFps = Math.round(1000 / Math.max(1, p99));
    }
  }

  getStats(renderScale = 1.0): DriveFrameStats {
    return {
      fps: this.fps,
      p99Ms: this.p99Ms,
      onePercentLowFps: this.onePercentLowFps,
      stutters: this.stutters,
      sampleCount: this.samples.length,
      renderScale,
    };
  }
}

export class RenderBudget {
  private currentScale = 1.0;
  private lowFpsTimer = 0;
  private readonly minScale = 0.65;
  private readonly maxDpr = 2.0;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.apply();
  }

  getScale(): number {
    return this.currentScale;
  }

  update(dtSec: number, fps: number, isDriving: boolean): void {
    if (!isDriving) return;
    if (fps < 28) {
      this.lowFpsTimer += dtSec;
      if (this.lowFpsTimer >= 3.5 && this.currentScale > this.minScale) {
        this.currentScale = Math.max(this.minScale, +(this.currentScale - 0.12).toFixed(2));
        this.lowFpsTimer = 0;
        this.apply();
      }
    } else {
      this.lowFpsTimer = Math.max(0, this.lowFpsTimer - dtSec * 0.5);
    }
  }

  apply(): void {
    const baseDpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.renderer.setPixelRatio(Math.max(0.75, baseDpr * this.currentScale));
  }
}

/**
 * Safely disposes Three.js geometries and materials inside a subtree without
 * disposing explicitly shared textures (e.g. live CanvasTextures).
 */
export function disposeObject3D(
  root: THREE.Object3D,
  keepTextures?: ReadonlySet<THREE.Texture>
): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        const maps: Array<THREE.Texture | null | undefined> = [
          std.map,
          std.emissiveMap,
          std.normalMap,
          std.roughnessMap,
          std.metalnessMap,
        ];
        for (const tex of maps) {
          if (tex && (!keepTextures || !keepTextures.has(tex))) {
            tex.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}
