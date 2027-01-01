// PROTOTYPE — many small values for a shader in one uniform buffer: WebGPU has room for twelve buffers in a shader, and the game's
// uniform arrays alone would be more. WGSL reads them by name, and the buffer is filled again once for each picture.

import { T } from "./tsl.ts";

import type { N } from "./tsl.ts";

type Value = { value: any };
/** How many rows of four numbers a value takes, and how it is laid in them. */
function rowsOf(v: any): number { return Array.isArray(v) ? v.reduce((n: number, one) => n + rowsOf(one), 0) : v?.isMatrix4 ? 4 : 1; }
function lay(v: any, to: Float32Array, at: number): number {
  if (Array.isArray(v)) { for (const one of v) at = lay(one, to, at); return at; }
  if (v.isMatrix4) { to.set(v.elements, 4 * at); return at + 4; }
  if (typeof v === "number") to[4 * at] = v; else if (v.isColor) to.set([v.r, v.g, v.b], 4 * at); else v.toArray(to, 4 * at);
  return at + 1;
}

export interface Held { /** The buffer, which a function that reads it has to include. */ node: N; /** WGSL that says where each value begins. */ names: string }
/** `buffer` is its name in WGSL: `buffer.value[winAt + i]`. */
export function held(buffer: string, values: Record<string, Value>): Held {
  let at = 0;
  const names = Object.entries(values).map(([k, { value }]) => { const line = `const ${buffer}_${k} = ${at};`; at += Math.max(1, rowsOf(value)); return line; }).join("\n"), data = new Float32Array(4 * at);
  const fill = () => { let n = 0; for (const { value } of Object.values(values)) n = Math.max(n + 1, lay(value, data, n)); };
  fill();
  const node = T.buffer(data, "vec4", at).setName(buffer).setGroup(T.renderGroup).onRenderUpdate(() => { fill(); });
  return { node, names };
}
