import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, it } from "vitest";

import { uicNumber } from "../src/unit-models/cp-uqe-3500-blender.ts";

const FILE = "assets/models/cp-uqe-3500.glbz";

describe("the 3500 made in Blender", () => {
  const packed = fs.readFileSync(FILE), file = gunzipSync(packed), doc = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  const node = (name: string) => doc.nodes.find((n: { name: string }) => n.name === name);
  const span = (name: string, axis: number) => {
    const { mesh, scale } = node(name), all = doc.meshes[mesh].primitives.map((p: any) => doc.accessors[p.attributes.POSITION]);
    return (Math.max(...all.map((a: any) => a.max[axis])) - Math.min(...all.map((a: any) => a.min[axis]))) * scale[axis];
  };

  it("is small enough to download and to keep", () => assert.ok(packed.length < 4e6, `${packed.length} bytes`));

  it("has every mesh the game looks for", () => {
    for (const car of ["motor", "trailer"]) for (const part of ["body", "body-afar", "glass", "lit", "lamp", "mark-name-right", "mark-name-left", ...["right", "left"].flatMap((s) => ["ahead", "behind"].flatMap((w) => [`door-${s}-${w}`, `door-${s}-${w}-glass`]))])
      assert.ok(node(`${car}.${part}`), `${car}.${part}`);
    for (const part of ["screen", "mark-number", "mark-logo", "mark-sign", ...["head", "tail"].flatMap((l) => [`lens-${l}-left`, `lens-${l}-right`])]) assert.ok(node(`motor.${part}`), part);
  });

  it("is as long as the drawing says", () => {
    for (const form of ["body", "body-afar"]) {
      assert.ok(Math.abs(span(`motor.${form}`, 0) - 26.9) < 0.3, `${span(`motor.${form}`, 0)}`);
      assert.ok(Math.abs(span(`trailer.${form}`, 0) - 26.4) < 0.1, `${span(`trailer.${form}`, 0)}`);
    }
  });

  it("numbers its units as photographed", () => assert.equal(uicNumber("3521"), "90 94 9 473521-2"));
});
