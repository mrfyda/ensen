// WORLD WORKER — world-builder.ts at work beside the page, so that no frame waits for it.
//
// First comes the address of the country's folder, and then one `WorldRun`. After
// that requests, each answered in turn with what was made, its arrays handed over whole.

import * as THREE from "three";

import { assertContent, networkPieceProblems, networkProblems, sceneryGroundProblems, sceneryProblems, sceneryThingsProblems } from "../content/content-invariants.ts";
import { MissingFile, fetchJson } from "../content/fetch-json.ts";
import { WorldBuilder } from "./world-builder.ts";

import type { Coarse } from "./houses.ts";
import type { Made, Wanted, WorldRun, WorldSources } from "./world-builder.ts";
import type { NetworkPiece, NetworkBridges, NetworkCanopies, NetworkPlants, NetworkPlantsSquare, NetworkRoads, NetworkRoadsSquare, NetworkRock, NetworkTunnels, RailwayNetwork, Scenery, SceneryGround, SceneryThings } from "../../schemas/types.js";

export type Request = { open: string } | { start: WorldRun } | { make: Wanted };
export type Answer =
  /** The credits of the scenery, or null where there is none to show. */
  | { ready: Scenery["source"] | null }
  | { made: Packed<Made>; missing: string[] }
  | { failed: string; wanted: Wanted | null };

/** A geometry as what can be sent: its arrays. */
export interface PackedGeometry { attributes: Record<string, [THREE.TypedArray, number, boolean]>; index: THREE.TypedArray | null; sphere: [number, number, number, number]; coarse: Coarse | null }
/** A thing with every geometry in it packed. */
export type Packed<T> = T extends THREE.BufferGeometry ? PackedGeometry : T extends THREE.TypedArray | ImageBitmap ? T : T extends (infer U)[] ? Packed<U>[] : T extends object ? { [K in keyof T]: Packed<T[K]> } : T;

function pack(value: unknown, give: Transferable[]): unknown {
  if (value instanceof THREE.BufferGeometry) {
    const attributes: PackedGeometry["attributes"] = {}, { center: c, radius } = value.boundingSphere ?? new THREE.Sphere();
    for (const [name, a] of Object.entries(value.attributes) as [string, THREE.BufferAttribute][]) { attributes[name] = [a.array, a.itemSize, a.normalized]; give.push(a.array.buffer); }
    const n = value.attributes.position?.count ?? 0, index = value.index && (n < 65536 ? new Uint16Array(value.index.array) : new Uint32Array(value.index.array));
    if (index) give.push(index.buffer);
    return { attributes, index, sphere: [c.x, c.y, c.z, radius], coarse: (value.userData.coarse as Coarse | undefined) ?? null };
  }
  if (value instanceof ImageBitmap) { give.push(value); return value; }
  if (ArrayBuffer.isView(value)) { give.push(value.buffer as ArrayBuffer); return value; }
  if (Array.isArray(value)) return value.map((v) => pack(v, give));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pack(v, give)]));
  return value;
}

const scope = self as unknown as { onmessage: (e: MessageEvent<Request>) => void; postMessage(message: Answer, give?: Transferable[]): void };
let sources: WorldSources, builder: WorldBuilder | null = null, before: Promise<void> = Promise.resolve();

scope.onmessage = ({ data }) => { before = before.then(() => answer(data)); };

async function answer(request: Request): Promise<void> {
  const wanted = "make" in request ? request.make : null;
  try {
    if ("open" in request) {
      const at = (file: string) => new URL(file, request.open).href;
      const load = async <T>(file: string, problems: (data: T) => string[]): Promise<T> => { 
        const data = await fetchJson<T>(at(file)).catch((err: Error) => { err.message = err.message.replace(at(file), file); throw err; });
        assertContent(file, problems(data));
        return data;
      };
      const without = (err: unknown) => { if (err instanceof MissingFile) return undefined; throw err; };
      /** What a country may not have: the world is made without it. */
      const book = <T>(name: string) => load<T>(`network/${name}.json`, () => []).catch(without);
      const scenery = await load<Scenery>("scenery/index.json", sceneryProblems).catch(without) ?? null;
      const [index, rock, bridges, tunnels, canopies, plants, roads] = await Promise.all([load<RailwayNetwork>("network/index.json", networkProblems), book<NetworkRock>("rock"), book<NetworkBridges>("bridges"), book<NetworkTunnels>("tunnels"), book<NetworkCanopies>("canopies"), book<NetworkPlants>("plants"), book<NetworkRoads>("roads")]);
      sources = {
        index, scenery, rock, bridges, tunnels, canopies,
        plants: plants && { index: plants, square: (id) => load<NetworkPlantsSquare>(`network/plants/${id}.json`, () => []) }, roads: roads && { index: roads, square: (id) => load<NetworkRoadsSquare>(`network/roads/${id}.json`, () => []) },
        piece: (id) => load<NetworkPiece>(`network/pieces/${id}.json`, (p) => networkPieceProblems(p, { id })),
        ground: (id) => load<SceneryGround>(`scenery/ground/${id}.json`, (p) => sceneryGroundProblems(p, { id })),
        things: (id) => load<SceneryThings>(`scenery/things/${id}.json`, (p) => sceneryThingsProblems(p, { id })),
      };
    } else if ("start" in request) {
      builder = new WorldBuilder(sources, request.start, (px) => new OffscreenCanvas(px, px));
      scope.postMessage({ ready: sources.scenery?.source ?? null });
    } else {
      const give: Transferable[] = [], made = pack(await builder!.make(request.make), give) as Packed<Made>;
      scope.postMessage({ made, missing: builder!.missing.splice(0) }, [...new Set(give)]);
    }
  } catch (err) {
    console.error(err);
    scope.postMessage({ failed: err instanceof Error ? err.message : String(err), wanted });
  }
}
