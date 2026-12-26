// ROUTE WORLD — the world of one line whose whole track plan is at hand, built length
// by length on the page as the train moves: the filmed Routes, and lines exported from
// the network to look at.

import * as THREE from "three";

import { Alignment } from "./alignment.ts";
import { createOverheadLine } from "./overhead-line.ts";
import { Tunnels } from "./tunnels.ts";
import { CHUNK_M, createPartsBuilder } from "./world-parts.ts";
import { GRASS_M, isGrass } from "./world.ts";
import { Mesher, sleeperVisibility } from "./world-surfaces.ts";

import type { TrackPlan } from "./alignment.ts";
import type { Place } from "./ribbon.ts";
import type { Bore } from "./tunnels.ts";
import type { Part } from "./world-parts.ts";
import type { Chunk, World } from "./world.ts";

export interface RouteWorld extends World {
  /** PROTOTYPE (windscreen-prototype.ts): also stands what is beside the line on each length. */
  dress(build: (key: number, chunk: Chunk) => void, paved: (x: number, y: number) => boolean): void;
}

export interface RouteWorldOpts {
  track: TrackPlan;
  gaugeM: number;
  sleeperSpacingM: number;
  /** How long the train is: that much is kept behind its nose. */
  trainM: number;
  contactWireM: number;
  /** What the Unit runs on: the overhead line's kind where the plan does not say. 0 is unknown. */
  volts: number;
}

const SEA_M = 0.3;

export function createRouteWorld(o: RouteWorldOpts): RouteWorld {
  const line = new Alignment(o.track), tunnels = new Tunnels(line, o.track.tunnels), overhead = createOverheadLine(line, o.track, tunnels, o.contactWireM, o.volts);
  const root = new THREE.Group(), mesher = new Mesher(o.gaugeM);
  let dressing: ((key: number, chunk: Chunk) => void) | null = null, paved: ((x: number, y: number) => boolean) | null = null;
  const builder = createPartsBuilder({ line, plan: o.track, tunnels, overhead, gaugeM: o.gaugeM, sleeperSpacingM: o.sleeperSpacingM, ownGround: true, lamps: false, paved: () => paved });

  // Under everything: open water at sea level where the land is known to the
  // horizon, or plain colour below the edge of the known ground, out in the haze.
  const { far } = o.track.ground;
  const beyond = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), far
    ? new THREE.MeshStandardMaterial({ color: 0x55676d, roughness: 0.22, metalness: 0.1 })
    : new THREE.MeshBasicMaterial({ color: 0x565c45 }));
  root.add(beyond);

  // ── The land to the horizon ────────────────────────────────────────────
  const horizon = far ? new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x5c6248, roughness: 1 })) : null;
  if (far && horizon) {
    const n = far.columns, pos = new Float32Array(far.z.length * 3), index: number[] = [], hidden = new Set(far.hidden);
    far.z.forEach((z, i) => pos.set([far.x + (i % n) * far.stepM, z, -(far.y + Math.floor(i / n) * far.stepM)], i * 3));
    for (let i = 0; i + n < far.z.length; i++) {
      if (i % n === n - 1 || [i, i + 1, i + n, i + n + 1].some((k) => hidden.has(k)) || Math.max(far.z[i], far.z[i + 1], far.z[i + n], far.z[i + n + 1]) < 0) continue;
      index.push(i, i + 1, i + n, i + 1, i + n + 1, i + n);
    }
    horizon.geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    horizon.geometry.setIndex(index);
    horizon.geometry.computeVertexNormals();
    horizon.frustumCulled = false;
    root.add(horizon);
  }

  const chunks = new Map<number | Bore, Chunk>();
  let jobs: { key: number | Bore; run: () => void }[] = [];
  const add = (chunk: Chunk, parts: Part[]) => { for (const p of parts) { const it = mesher.mesh(p); if (it) chunk.group.add(it); } };

  return {
    line, root, tunnels, mesher, horizon: !!far, shades: tunnels.bores.length > 0,
    groundAt: (s, off) => line.groundAt(s, off),
    lampsAt: () => 0,
    readyAt: () => true,
    dress(build, isPaved) { dressing = build; paved = isPaved; },
    keep(s, ahead, jumped) {
      const first = Math.floor((s - o.trainM - 250) / CHUNK_M), last = Math.floor((s + ahead) / CHUNK_M);
      const near = (b: Bore) => b.to > first * CHUNK_M && b.from < (last + 1) * CHUNK_M;
      for (const [key, { group }] of chunks) {
        if (typeof key === "number" ? key >= first && key <= last : near(key)) continue;
        root.remove(group);
        mesher.drop(group);
        chunks.delete(key);
        jobs = jobs.filter((j) => j.key !== key);
      }
      const open = (key: number | Bore, at: Place): Chunk => {
        const chunk: Chunk = { group: new THREE.Group(), ...at };
        chunks.set(key, chunk);
        root.add(chunk.group);
        return chunk;
      };
      for (let key = Math.max(0, first); key <= last && key * CHUNK_M < line.length; key++) {
        if (chunks.has(key)) continue;
        const chunk = open(key, builder.centre(key));
        for (const job of builder.jobs(key, chunk)) {
          jobs.push({ key, run: () => { const { parts, boards } = job(); add(chunk, parts); for (const b of boards) chunk.group.add(mesher.board(b, chunk)); } });
        }
        if (dressing) jobs.push({ key, run: () => dressing!(key, chunk) });
      }
      for (const bore of tunnels.bores) {
        if (chunks.has(bore) || !near(bore)) continue;
        const { x, y, z } = line.at((bore.from + bore.to) / 2), chunk = open(bore, { x, y, z });
        jobs.push({ key: bore, run: () => add(chunk, builder.hollow(bore, chunk)) });
      }
      // A cut to somewhere new is built at once; driving, one job a frame.
      for (let n = jumped ? jobs.length : 1; n > 0 && jobs.length; n--) jobs.shift()!.run();
    },
    place(nose, velMs) {
      for (const { group, x, y, z } of chunks.values()) {
        group.position.set(x - nose.x, z - nose.z, -(y - nose.y));
        for (const it of group.children) if (it instanceof THREE.Mesh && isGrass(it, mesher)) it.visible = Math.hypot(x - nose.x, y - nose.y) < GRASS_M;
      }
      beyond.position.y = far ? SEA_M - nose.z : -nose.z - 20;
      horizon?.position.set(-nose.x, -nose.z, nose.y);
      const { sleeper } = mesher.surfaces;
      sleeper.opacity = sleeperVisibility(velMs, o.sleeperSpacingM);
      sleeper.visible = sleeper.opacity > 0.01;
    },
    dispose() { for (const { group } of chunks.values()) mesher.drop(group); chunks.clear(); jobs = []; },
  };
}
