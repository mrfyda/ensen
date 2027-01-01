// LIVING — what changes in the world around the train while it is driven: the signals and
// what they show, and the other trains. The boards of the speed limits stand here too.

import * as THREE from "three";

import { Glow } from "./glow.ts";
import { createOtherTrains, kindsOf } from "./other-trains.ts";
import { createSignalPosts } from "./signal-posts.ts";
import { TrainForms } from "./train-forms.ts";

import type { Train } from "../content/trains.ts";
import type { Traffic, TrafficService } from "../engine/traffic.ts";
import type { NetworkSignals } from "../../schemas/types.js";
import type { Lamp } from "./glow.ts";
import type { Light, Stage } from "./light.ts";
import type { Signs } from "./limit-boards.ts";
import type { Seen } from "./other-trains.ts";
import type { Place } from "./ribbon.ts";
import type { SectionTrack } from "./section-track.ts";
import type { LitCar } from "./window-light.ts";

export interface Living {
  readonly root: THREE.Group;
  /** Builds what would take too long to build while driving. `between` is called now and then, for what the graphics card can do meanwhile. */
  build(nose: Place, camera: THREE.Camera, between: () => void): Promise<void>;
  /** Makes ready what is seen first. */
  prepare(): Promise<void>;
  /** Brings it all up to date for a picture taken with a camera, whose place is about the train's nose. A `busy` one has other work in it already. */
  show(nose: Place, camera: THREE.PerspectiveCamera, busy?: boolean): void;
  /** What is near, and how each car is drawn: for the sound, and for whoever checks it. */
  readonly seen: Seen[];
  /** Every car of another train that is drawn. */
  readonly trains: THREE.Object3D;
  /** The cars that are near, whose windows light what is beside them. */
  readonly lit: LitCar[];
  dispose(): void;
}

export interface LivingOpts {
  signals: NetworkSignals;
  /** The country's boards and signs beside the track; null where the game does not have them. */
  signs: Signs | null;
  traffic(): Traffic | null;
  track: SectionTrack;
  unit(id: string): Promise<Train>;
  /** Every train there is, by which it is seen which of them call at all stations. */
  services: TrafficService[];
  /** The trains that come near on the drive, the soonest first. No other is drawn. */
  expected: TrafficService[];
  /** Those of them that are not near at the start are made when they come near, and not before it. */
  stands: boolean;
}

export function createLiving({ renderer, scene, surfaces, ground }: Stage, light: Light, o: LivingOpts): Living {
  const root = new THREE.Group(), posts = createSignalPosts(o.signals, o.track, surfaces.painted), boards = o.signs, forms = new TrainForms(renderer, scene, o.unit);
  const kindOf = kindsOf(o.services), others = createOtherTrains(o.track, forms, kindOf, new Set(o.expected), ground), glow = new Glow(), size = new THREE.Vector2(), lamps: Lamp[] = [];
  root.add(posts.root, ...(boards ? [boards.root] : []), others.root, glow.points);
  return {
    root,
    async build(nose, camera, between) {
      posts.place(nose);
      boards?.place(nose, light.night);
      const traffic = o.traffic();
      await forms.build(traffic ? others.near(traffic, nose).map(kindOf) : [], o.stands ? [] : o.expected.map(kindOf), camera, between);
    },
    prepare: () => forms.prepare(),
    show(nose, camera, busy) {
      if (!busy) forms.work();
      posts.place(nose);
      boards?.place(nose, light.night);
      const traffic = o.traffic();
      lamps.length = 0;
      if (traffic) {
        posts.lamps(traffic, nose, lamps);
        others.show(traffic, nose, camera.position, lamps);
      }
      glow.show(lamps);
      glow.see(camera, renderer.getDrawingBufferSize(size).y, light.night);
    },
    get seen() { return others.seen(); },
    trains: others.root,
    lit: others.lit,
    dispose() { posts.dispose(); boards?.dispose(); forms.dispose(); glow.dispose(); },
  };
}
