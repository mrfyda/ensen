// What the destination signs say, against the photographs they were read off.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";

import { BIG, dotsWide, SMALL, stationSign } from "../src/unit-models/signs.ts";
import * as UQE_2300 from "../src/unit-models/cp-uqe-2300.ts";
import * as UTE_3150 from "../src/unit-models/cp-ute-3150.ts";

test("every letter is drawn in even rows, down to the foot of a capital at least", () => {
  for (const { letters, capital } of [SMALL, BIG]) for (const [letter, rows] of Object.entries(letters)) {
    assert.ok(rows.length >= capital, letter);
    assert.ok(rows.every((row) => row.length === rows[0].length && /^[.#]+$/.test(row)), letter);
  }
});

test("a name is shortened as the 450's sign was photographed", () => {
  const says = (name: string) => stationSign(name, 56, SMALL);
  assert.deepEqual(["Beja", "Pocinho", "Caldas da Rainha", "Viana do Castelo", "Mira Sintra - Meleças"].map(says), ["BEJA", "POCINHO", "C.RAINHA", "V.CASTELO", "MELECAS"]);
});

test("the 2300 leaves the city out, and breaks two names over two lines", () => {
  const says = ["Sintra", "Lisboa Rossio", "Lisboa Oriente", "Barreiro", "Praias do Sado-A", "Castanheira do Ribatejo"].map(UQE_2300.signFor);
  assert.deepEqual(says, [["SINTRA"], ["ROSSIO"], ["ORIENTE"], ["BARREIRO"], ["PRAIAS DO", "SADO A"], ["CAST. DO", "RIBATEJO"]]);
});

test("the 3150 says so when it calls everywhere, if that fits its twelve letters", () => {
  const says = (destination: string, everyStation: boolean) => UTE_3150.signFor({ destination, everyStation });
  assert.deepEqual([says("Cais do Sodré", true), says("Cascais", true)], ["CSODRE-TODAS", "CASCAISTODAS"]);
  assert.deepEqual([says("Cais do Sodré", false), says("Cascais", false)], ["CSODRE", "CASCAIS"]);
  assert.ok(says("São Pedro do Estoril", true).length <= 12);
});

test("every station of the network has something to stand on the narrowest sign", () => {
  const { stops } = JSON.parse(fs.readFileSync("network/index.json", "utf8")) as { stops: { name: string }[] };
  assert.ok(stops.length > 100);
  for (const { name } of stops) {
    const text = stationSign(name, 56, SMALL);
    assert.ok(text && dotsWide(text, SMALL) <= 56, `${name}: "${text}"`);
    assert.ok([...text].every((letter) => letter in SMALL.letters), `${name}: "${text}"`);
  }
});
