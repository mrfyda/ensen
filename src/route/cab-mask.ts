// CAB MASK — what the cab hides of the world behind it, so that nothing is worked out
// there. The two are drawn on canvases of their own, and neither knows of the other: a
// small picture of the cab's canvas tells where it is solid, less a margin for how the
// Driver's head sways. While they look round, or a picture is not there yet, all is drawn.

import * as THREE from "three";

import type { Eye } from "./view-3d.ts";

const WIDE = 160, HIGH = 90;
/** How far a head may have turned (radians), zoomed (degrees) and leant (m) since the picture was taken. */
const TURNED = 0.004, ZOOMED = 0.05, LEANT = 0.006;
/** Seconds between two pictures at least. */
const APART_S = 0.25;

type Pose = Pick<Eye, "yaw" | "pitch" | "fov"> & { x: number; y: number; z: number };
export interface CabOutline { picture: ImageBitmap; pose: Pose }

const poseOf = ({ yaw, pitch, fov, position: { x, y, z } }: Eye): Pose => ({ yaw, pitch, fov, x, y, z });
const holds = (a: Pose, b: Pose) => Math.abs(a.yaw - b.yaw) < TURNED && Math.abs(a.pitch - b.pitch) < TURNED && Math.abs(a.fov - b.fov) < ZOOMED && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < LEANT;

/** Takes the picture, right after the cab was drawn and only when the last one no longer serves. */
export class CabOutliner {
  private taking = false;
  private takenAt = -Infinity;
  private before: Pose | null = null;
  outline: CabOutline | null = null;

  look(canvas: HTMLCanvasElement, eye: Eye): void {
    const pose = poseOf(eye), now = performance.now() / 1000, steady = this.before !== null && holds(pose, this.before);
    this.before = pose;
    if (this.taking || !steady || now - this.takenAt < APART_S || (this.outline && holds(pose, this.outline.pose))) return;
    this.taking = true;
    this.takenAt = now;
    createImageBitmap(canvas, { resizeWidth: WIDE, resizeHeight: HIGH, resizeQuality: "low" }).then((picture) => { this.outline = { picture, pose }; }, () => {}).finally(() => { this.taking = false; });
  }
}

/** Lies before the world, and is only depth: what comes after it is not drawn where the cab is solid. */
export class CabMask {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private shown: ImageBitmap | null = null;

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { solid: { value: null } }, colorWrite: false, depthFunc: THREE.AlwaysDepth,
      vertexShader: "varying vec2 vAt; void main() { vAt = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, -1.0, 1.0); }",
      fragmentShader: `
        varying vec2 vAt; uniform sampler2D solid;
        void main() {
          float least = 1.0;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) least = min(least, texture2D(solid, vAt + vec2(float(i) * ${(1.6 / WIDE).toFixed(5)}, float(j) * ${(1.6 / HIGH).toFixed(5)})).a);
          if (least < 0.995) discard;
          gl_FragColor = vec4(0.0);
        }`,
    }));
    Object.assign(this.mesh, { frustumCulled: false, renderOrder: -1000, visible: false });
  }

  /** Suits it to a picture from an eye. */
  show(eye: Eye): void {
    const outline = eye.outline?.() ?? null;
    this.mesh.visible = outline !== null && holds(poseOf(eye), outline.pose);
    if (!outline || outline.picture === this.shown) return;
    this.shown = outline.picture;
    const { solid } = this.mesh.material.uniforms, t = new THREE.Texture(outline.picture);
    solid.value?.dispose();
    Object.assign(t, { generateMipmaps: false, minFilter: THREE.LinearFilter, premultiplyAlpha: false, needsUpdate: true });
    t.onUpdate = () => outline.picture.close();
    solid.value = t;
  }

  dispose(): void { this.mesh.material.uniforms.solid.value?.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
