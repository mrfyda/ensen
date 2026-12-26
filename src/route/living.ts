// LIVING — what changes in the world around the train while it is driven: the signals and
// what they show, and the other trains.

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
import type { OtherTrains, Seen } from "./other-trains.ts";
import type { Place } from "./ribbon.ts";
import type { SectionTrack } from "./section-track.ts";

export interface Living {
  readonly root: THREE.Group;
  /** Makes ready what is seen first, and what would take too long while driving. */
  prepare(nose: Place, camera: THREE.Camera): Promise<void>;
  /** Brings it all up to date for a picture taken with a camera, whose place is about the train's nose. */
  show(nose: Place, camera: THREE.PerspectiveCamera): void;
  /** For whoever checks it: what is near, and how each car is drawn. */
  readonly seen: Seen[];
  /** The train that can be heard, if any. */
  readonly nearest: OtherTrains["nearest"];
  dispose(): void;
}

export interface LivingOpts {
  signals: NetworkSignals;
  traffic(): Traffic | null;
  track: SectionTrack;
  unit(id: string): Promise<Train>;
  /** Every train there is, by which it is seen which of them call at all stations. */
  services: TrafficService[];
  /** The trains that come near on the drive, the soonest first. */
  expected: TrafficService[];
}

export function createLiving({ renderer, scene, surfaces }: Stage, light: Light, o: LivingOpts): Living {
  const root = new THREE.Group(), posts = createSignalPosts(o.signals, o.track, surfaces.painted), forms = new TrainForms(renderer, scene, o.unit);
  const kindOf = kindsOf(o.services), others = createOtherTrains(o.track, forms, kindOf), glow = new Glow(), size = new THREE.Vector2(), lamps: Lamp[] = [];
  root.add(posts.root, others.root, glow.points);
  return {
    root,
    async prepare(nose, camera) {
      // One of each type: another with its own sign takes little more, and is made on the way.
      const types = new Map(o.expected.toReversed().map((s) => [s.train, s]));
      await forms.prepare([...types.values()].map(kindOf), camera);
      posts.place(nose);
    },
    show(nose, camera) {
      forms.work();
      forms.night = light.night;
      posts.place(nose);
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
    get nearest() { return others.nearest; },
    dispose() { posts.dispose(); forms.dispose(); glow.dispose(); },
  };
}
