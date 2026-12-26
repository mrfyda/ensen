// TRACK SHADE — the dark under a train. Sky light cannot reach the track bed there, and
// the sun's shadow map only accounts for the sun.

import * as THREE from "three";

import { painted } from "./world-surfaces.ts";

/** Makes the shade of one car after another: how long, and how far ahead of the car's origin. */
export function trackShade(): (lengthM: number, centreM?: number) => THREE.Mesh {
  const underneath = new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, depthWrite: false, opacity: 0.8,
    alphaMap: painted(4, 128, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#000"); g.addColorStop(0.3, "#ccc"); g.addColorStop(0.7, "#ccc"); g.addColorStop(1, "#000");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 128);
    }, false),
  }), shape = new THREE.PlaneGeometry(1, 4.4).rotateX(-Math.PI / 2);
  return (lengthM, centreM = 0) => {
    const dark = new THREE.Mesh(shape, underneath);
    dark.scale.x = lengthM;
    dark.position.set(centreM, -0.155, 0);
    dark.renderOrder = 1;
    return dark;
  };
}
