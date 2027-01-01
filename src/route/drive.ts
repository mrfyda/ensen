// What the drive page drives: a filmed Route (filmed-drive.ts), or a train of the
// timetable over the national network (timetabled-drive.ts). The page itself, its
// controls, clock and score, are the same for both.

import type { EngineCoordinate } from "../engine/engine-coordinate.ts";
import type { Board } from "../engine/autopilot.ts";
import type { ServiceRunnerOpts } from "../engine/service-runner.ts";
import type { Slope } from "../engine/slopes.ts";
import type { Train, Trip } from "../content/trains.ts";
import type { SoundWorld } from "../media/sound/scene.ts";
import type { VideoSource } from "../media/webcodec-source.ts";
import type { DriveTraffic } from "./drive-traffic.ts";
import type { OutsideView } from "./outside-view.ts";
import type { RouteWorld } from "./route-world.ts";
import type { Booked } from "../shell/stretch.ts";
import type { Coming } from "./way-in.ts";

/** One run of a Service, driven forwards from end to end. A train that changes ends on the way has two. */
export interface Leg {
  /** All the runner is told but the clock it takes over at. */
  runner: ServiceRunnerOpts;
  /** Where its track, or its Recording, ends. */
  totalM: number;
  /** Rise per metre under the train. */
  gradient(posM: number): number;
  /** How steep the track is, for the display; null where no height is known. */
  slopes: Slope[] | null;
  /** What it sounds like along the way. */
  sounds: SoundWorld;
  /** The speed limits as the autopilot wants them told, in order along the line. */
  boards?: Board[];
  /** Whether a place on the way has Convel. Left out where nothing tells of its signals. */
  convel?(posM: number): boolean;
  /** Makes the view of its world, for a train that stands at `startM` when the Service's clock reads `clockS`. `canvas`: what to draw it on, if not on one of its own. `stands`: it stays about there, and a train that is not near yet can be made when it comes. */
  outside(surface: HTMLCanvasElement, startM: number, clockS: number, canvas?: OffscreenCanvas, stands?: boolean): Promise<OutsideView>;
  /** The built world, where `outside` is another and there is a Network to make it from. */
  built?(surface: HTMLCanvasElement, startM: number): Promise<OutsideView>;
  /** The part of it that a film shows, where the drive has none of its own. */
  filmed?: { fromM: number; toM: number; open(): Film };
  /** Lets the world know what the clock reads. */
  tellTime?(view: OutsideView, clockS: number, posM: number): void;
}

/** A Recording, and how distance along it turns into frames. */
export interface Film {
  coord: EngineCoordinate;
  /** The frame that shows a place on the leg. */
  frameAt(posM: number): number;
  source: VideoSource;
  /** For the debug readout. */
  frames: number;
}

export interface Drive {
  title: string;
  train: Train;
  /** How many of them are coupled. */
  units: number;
  legs: Leg[];
  /** Left out where the timetable does not say. */
  trip?: Trip;
  /** The Recording it is made of. */
  film: Film | null;
  /** The other trains, and the signals. Null on a filmed Route: they are in the film. */
  traffic: DriveTraffic | null;
  /** What is said of it while it is made ready. */
  coming: Coming;
  /** Where a Player goes who has had enough, and what that is called. */
  back: { href: string; label: string };
  /** Every call of the train, in the stretch that is driven and beyond it, for who wants to go on from another; the one that it is driven to; and the address of the drive from one of them. */
  calls: Booked[];
  end: number;
  onFrom(call: number): string;
  /** What the Player should know of this drive: a bus instead of the train, what is assumed. In full, for the debrief. */
  notes: string[];
  /** The same while driving: which train it is, and what is assumed in a few short lines. */
  about: string;
  assumed(): string[];
  /** Whose data is seen. Can grow as the world loads. */
  credits(): string[];
  /** PROTOTYPE (windscreen-prototype.ts): where the surroundings of a line with no Recording are, and its world once there is a view of it. */
  prototype: { dir: string; world(): RouteWorld } | null;
}
