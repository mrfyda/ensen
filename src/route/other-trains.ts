// OTHER TRAINS — the trains of the traffic that are near, each car on its own two bogies
// on the track the traffic has it on: the Unit's own model from near by, a box with its
// pictures further off, and only lamps before either is ready.
//
// ASSUMED: where a model has no tail lamps that are lit, two red ones as far from the middle
// and as high as its lowest headlamps.

import * as THREE from "three";

import { TrainMirrors } from "../unit-models/mirrors.ts";
import { saloonNight } from "../unit-models/saloon.ts";
import { ofOtherTrain } from "./layers.ts";
import { leanAt, leanOver } from "./tilting.ts";
import { trackShade } from "./track-shade.ts";
import { LEANS } from "./train-forms.ts";
import { carryDark } from "./tunnels.ts";

import type { Trip } from "../content/trains.ts";
import type { OtherTrain, Traffic, TrafficService } from "../engine/traffic.ts";
import type { Lamp } from "./glow.ts";
import type { Place } from "./ribbon.ts";
import type { SectionTrack } from "./section-track.ts";
import type { Afar, Kind, Look, TrainForms } from "./train-forms.ts";
import type { LitCar } from "./window-light.ts";

/** How far off a train is there at all; and a car as its model, and then no longer. */
const SEEN_M = 2600, CLOSE_M = 105, NO_LONGER_M = 120;
/** How near a train has to come for its model to be made ready. */
const READY_M = 1500;
const HEAD = 0xfff1d6, TAIL = 0xff2010, LAMP_M = 0.24;

interface Car { far: THREE.Mesh | null; near: THREE.Object3D | null; leans: THREE.Object3D | null; close: boolean }
interface Body { kind: Kind; cars: Car[]; afar: Afar | null; look: Look | null; mirrors: TrainMirrors; seen: number; awayM: number; vel: number }

/** Tells the kind of each train. It calls at every station if none between the same two calls at more. */
export function kindsOf(services: TrafficService[]): (s: TrafficService) => Kind {
  const ends = ({ runs }: TrafficService) => ({ origin: runs[0].calls[0].name, destination: runs.at(-1)!.calls.at(-1)!.name });
  const calls = ({ runs }: TrafficService) => runs.reduce((n, r) => n + r.calls.length, 0), name = (s: TrafficService) => Object.values(ends(s)).join(" > ");
  const most = new Map<string, number>();
  for (const s of services) most.set(name(s), Math.max(most.get(name(s)) ?? 0, calls(s)));
  return (s) => {
    const trip: Trip = { ...ends(s), everyStation: calls(s) === most.get(name(s)) };
    return { train: s.train, coupledUnits: s.coupledUnits, trip };
  };
}

/** `unit`: its kind, by its profile. */
export interface Seen { train: string; unit: string; awayM: number; kmh: number; cars: ("model" | "box" | "none")[]; at: THREE.Vector3Tuple[] }

export interface OtherTrains {
  readonly root: THREE.Group;
  /** Those that are near enough to be drawn, the nearest first. */
  near(traffic: Traffic, nose: Place): TrafficService[];
  /** Hangs every train that is near where it is now, as seen from the nose of the Player's, and says what its lamps show. */
  show(traffic: Traffic, nose: Place, eye: THREE.Vector3, lamps: Lamp[]): void;
  seen(): Seen[];
  readonly lit: LitCar[];
}

/** `ground` is what platforms are found in. */
export function createOtherTrains(track: SectionTrack, forms: TrainForms, kindOf: ReturnType<typeof kindsOf>, drawn: Set<TrafficService>, ground: THREE.Object3D): OtherTrains {
  const root = new THREE.Group(), bodies = new Map<TrafficService, Body>(), shade = trackShade(), lit: LitCar[] = [];
  let frame = 0, lastS = NaN;

  /** The pose of what rides on bogies `half` ahead and behind of a place `backM` behind the nose. */
  function pose(o: OtherTrain, backM: number, half: number) {
    const a = o.spot(backM - half), b = o.spot(backM + half), p = track.at(a), q = track.at(b);
    if (!p || !q) return null;
    const x = p.x - q.x, y = p.y - q.y;
    return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2, heading: Math.atan2(y, x), pitch: Math.atan2(p.z - q.z, Math.hypot(x, y)), spot: a };
  }

  const drop = (it: THREE.Object3D | null) => {
    if (!it) return;
    root.remove(it);
    it.traverse((v) => { if (v instanceof THREE.InstancedMesh) v.dispose(); });
  };

  function hang(at: THREE.Object3D, p: NonNullable<ReturnType<typeof pose>>, nose: Place): void {
    at.position.set(p.x - nose.x, p.z - nose.z, -(p.y - nose.y));
    at.rotation.set(0, p.heading, p.pitch, "YZX");
    carryDark(at, track.dark(p.spot));
  }

  return {
    root, lit,
    near(traffic, nose) {
      const away = (o: OtherTrain) => { const p = pose(o, 0, 0.5); return p ? Math.hypot(p.x - nose.x, p.y - nose.y) : Infinity; };
      return traffic.near(nose.x, nose.y, SEEN_M).filter((o) => drawn.has(o.service)).sort((a, b) => away(a) - away(b)).map((o) => o.service);
    },
    seen: () => [...bodies].map(([s, { cars, awayM, vel }]) => ({
      train: `${s.category} ${s.number}`, unit: s.train, awayM, kmh: vel * 3.6, cars: cars.map((c) => (c.near ? "model" : c.far?.visible ? "box" : "none")), at: cars.map((c) => (c.near ?? c.far!).position.toArray()),
    } satisfies Seen)).sort((a, b) => a.awayM - b.awayM),
    show(traffic, nose, eye, lamps) {
      frame++;
      lit.length = 0;
      const nowS = traffic.clockS(), passed = Math.max(0, nowS - lastS);
      lastS = nowS;
      for (const o of traffic.near(nose.x, nose.y, SEEN_M)) {
        if (!drawn.has(o.service)) continue;
        let body = bodies.get(o.service);
        if (!body) bodies.set(o.service, body = { kind: kindOf(o.service), cars: [], afar: null, look: null, mirrors: new TrainMirrors(ground), seen: 0, awayM: Infinity, vel: 0 });
        body.seen = frame;
        body.afar ??= forms.afar(body.kind);
        const front = pose(o, 0, 0.5);
        if (!front) { for (const c of body.cars) for (const it of [c.far, c.near]) if (it) it.visible = false; continue; }
        const awayM = body.awayM = Math.hypot(front.x - nose.x, front.y - nose.y);
        body.vel = o.vel;
        if (awayM < READY_M + o.service.lengthM || !body.afar) body.look = forms.look(body.kind);
        const { afar, look, cars, mirrors } = body;
        if (afar && !cars.length) {
          for (let i = 0; i < body.kind.coupledUnits; i++) for (const { geometry } of afar.cars) {
            const far = ofOtherTrain(new THREE.Mesh(geometry, afar.material));
            root.add(far);
            cars.push({ far, near: null, leans: null, close: false });
          }
        }
        cars.forEach((car, k) => {
          const one = afar!.cars[k % afar!.cars.length], behind = one.behind + Math.floor(k / afar!.cars.length) * afar!.lengthM, p = pose(o, behind, one.pivot);
          if (!p) { car.far!.visible = false; if (car.near) car.near.visible = false; return; }
          const x = p.x - nose.x - eye.x, y = p.z - nose.z - eye.y, z = -(p.y - nose.y) - eye.z;
          let fresh = false;
          car.close = Math.hypot(x, y, z) < (car.close ? NO_LONGER_M : CLOSE_M) && look !== null;
          if (car.close && !car.near) {
            const { object, lengthM = 0, centreM } = look!.cars[k];
            car.near = object.clone();
            car.leans = car.near.getObjectByName(LEANS) ?? null;
            fresh = true;
            if (lengthM) car.near.add(shade(lengthM, centreM));
            car.near.traverse(ofOtherTrain);
            root.add(car.near);
            if (!k) mirrors.on(car.near);
          }
          if (!car.close && car.near) { drop(car.near); car.near = car.leans = null; }
          car.far!.visible = !car.close;
          const it = car.near ?? car.far!;
          hang(it, p, nose);
          if (one.print) lit.push({ car: it, print: one.print, eyes: Math.max(saloonNight.value, track.dark(p.spot)) });
          if (car.leans && look!.tilt) {
            const line = { at: (s: number, half = 2.5) => ({ ...p, ...pose(o, -s, half) }) };
            car.leans.rotation.x = leanOver(car.leans.rotation.x, leanAt(line, -behind, o.vel, look!.tilt), fresh ? Infinity : passed);
          }
        });
        mirrors.pass(passed, { velMs: o.vel, stopM: o.stopM, doorsOpen: !o.stopM });
        // Lamps: by themselves where no model with its own is there.
        if (!cars[0]?.close) shine(front, afar, true, nose, lamps);
        if (!cars.at(-1)?.close) { const back = pose(o, o.service.lengthM, 0.5); if (back) shine(back, afar, false, nose, lamps); }
      }
      for (const [service, { seen, cars }] of bodies) if (seen !== frame) { for (const c of cars) { drop(c.far); drop(c.near); } bodies.delete(service); }
    },
  };

  function shine(p: NonNullable<ReturnType<typeof pose>>, afar: Afar | null, ahead: boolean, nose: Place, lamps: Lamp[]): void {
    const cos = Math.cos(p.heading), sin = Math.sin(p.heading), sign = ahead ? 1 : -1, all = afar?.heads.length ? afar.heads : [[0, 1.5, 0.9], [0, 1.5, -0.9]] as THREE.Vector3Tuple[];
    const low = Math.min(...all.map(([, y]) => y)), some = ahead ? all : afar?.tails.length ? afar.tails : all.filter(([, y]) => y < low + 0.1);
    for (const [, y, right] of some) {
      const out = sign * 0.25;                                  // just off the end of it
      lamps.push({ x: p.x - nose.x + cos * out + sin * right, y: p.z - nose.z + y, z: -(p.y - nose.y) - sin * out + cos * right, dx: sign * cos, dz: -sign * sin, color: ahead ? HEAD : TAIL, sizeM: LAMP_M });
    }
  }
}
