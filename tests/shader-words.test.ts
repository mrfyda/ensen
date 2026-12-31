// Our light, paint and wear get into three.js's shaders in place of words of theirs. A word that is no longer there
// is passed over in silence, and with it what should have come in its place: asked here of every one, for the next update.

import { test } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";

const files = fs.globSync("src/**/*.ts").map((file) => ({ file, text: fs.readFileSync(file, "utf8") })).filter(({ text }) => text.includes("onBeforeCompile"));
const shaders = ["physical", "basic"].flatMap((name) => { const { vertexShader, fragmentShader } = THREE.ShaderLib[name as "physical"]; return [vertexShader, fragmentShader]; }).join("\n");
const theirs = [shaders, ...Object.values(THREE.ShaderChunk)].join("\n");
/** All that is ours, less what it replaces: one patch may go into another. */
const REPLACED = /\.replace(?:All)?\(\s*(?:("(?:[^"\\]|\\.)+")|\/((?:[^/\\\n]|\\.)+)\/(\w*)),/g;
const ours = files.map(({ text }) => text.replace(REPLACED, "")).join("\n").replaceAll("\\n", "\n");

test("every word that is replaced in a shader is there", () => {
  let asked = 0;
  for (const { file, text } of files) for (const [, word, pattern, flags] of text.matchAll(REPLACED)) {
    asked++;
    if (pattern) { assert.ok([theirs, ours].some((all) => new RegExp(pattern, flags).test(all)), `${file}: /${pattern}/`); continue; }
    const plain = JSON.parse(word) as string;
    assert.ok((plain.startsWith("#include") ? [shaders] : [theirs, ours]).some((all) => all.includes(plain)), `${file}: ${plain}`);
  }
  assert.ok(asked > 100, `${asked} found in the source`);
});

test("a shader takes in no part that three.js no longer has", () => {
  for (const { file, text } of files) for (const [, part] of text.matchAll(/#include <(\w+)>/g)) assert.ok(part in THREE.ShaderChunk, `${file}: ${part}`);
});
