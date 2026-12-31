// The finer land of the menu's map (assets/map/near/, made by tools/menu_map.py): is it whole,
// and does all of the railway lie on it?

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, test } from "vitest";

import LANDS from "../assets/map/lands.json";
import OITO from "../assets/map/near-oito.json";
import PORTUGAL from "../assets/map/near.json";
import { unstepped } from "../src/shell/ways.ts";

import type { Track } from "../src/shell/ways.ts";

const file = (name: string) => new URL(`../assets/map/${name}`, import.meta.url);

describe.each([[PORTUGAL, "near", "track.json"], [OITO, "near/oito", "track-japan.json"]] as const)("$of", (near, folder, lines) => {
  const { across, up, cells } = near, squares: Record<string, string> = near.squares, [WEST, SOUTH, EAST, NORTH] = LANDS[near.of as keyof typeof LANDS].box;

  test("every square has its picture and says of all its cells whether they are kept", () => {
    for (const [id, rows] of Object.entries(squares)) {
      assert.ok(existsSync(file(`${folder}/${id}.webp`)), id);
      assert.match(rows, new RegExp(`^([0-9a-f]{2}){${cells}}$`), id);
    }
  });

  test("all of the railway runs over land that is there from close by", () => {
    const track = JSON.parse(readFileSync(file(lines), "utf8")) as Track;
    for (const [id, [lon, lat]] of Object.entries(track)) {
      const north = unstepped(lat, 1e-5);
      for (const [i, east] of unstepped(lon, 1e-5).entries()) {
        const x = ((east - WEST) / (EAST - WEST)) * across * cells, y = ((north[i] - SOUTH) / (NORTH - SOUTH)) * up * cells;
        const rows = squares[`${Math.floor(x / cells)}-${Math.floor(y / cells)}`], row = Math.floor(y % cells);
        assert.ok(rows && parseInt(rows.slice(2 * row, 2 * row + 2), 16) & (1 << Math.floor(x % cells)), `section ${id}`);
      }
    }
  });
});
