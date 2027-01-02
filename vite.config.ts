// vitest's defineConfig, not vite's: the suite's config lives in this same file
// (one resolution setup for the app and the tests), and `test` is its field.
import { defineConfig } from "vitest/config";

import { versionOf } from "./tools/version.ts";

// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — dev server + build.  (ensen#9)
//
//  Two entries: index.html (the menu) and route.html?route=<id> (the engine).
//  No framework — Canvas, WebCodecs and Web Audio are vanilla APIs and a
//  framework adds nothing to a render loop that draws one frame per rAF.
// ─────────────────────────────────────────────────────────────────────────
export default defineConfig(({ command }) => ({
  // Of a build alone: the dev server has no version, and does not ask git.
  define: command === "build" ? { __VERSION__: JSON.stringify(versionOf(import.meta.dirname)) } : {},

  // ── Media. webcodec-source.ts seeks by HTTP Range, and without 206 every
  //    seek degrades to re-reading the Recording from byte 0.
  //
  //    PROBED, not assumed (ensen#9 step 0, Vite 8.2.0): Vite's static
  //    middleware answers 206 with a correct Content-Range, the returned bytes
  //    checksum-match the file on disk, it works past the 2 GB mark, and it
  //    handles the open-ended `bytes=N-` form the demuxer actually sends. So the
  //    media is served directly and there is NO proxy to tools/serve.py. That
  //    script stays as a standalone fallback, out of the dev path.
  //
  //    (One Vite bug found and ruled harmless: a SUFFIX range, `bytes=-N`,
  //    returns the FIRST N+1 bytes instead of the last N. The demuxer never
  //    sends one.)
  server: {
    watch: {
      // Vite only ignores node_modules/.git/test-results/cache/outDir by
      // default. Left alone, the watcher would crawl 9.1 GB of Recordings, a
      // leftover 545 MB frame dump and the Python venv — and the file handles
      // alone will take the dev server down.
      ignored: [
        "**/routes/**/*.mp4",
        "**/*.mp4",
        "**/frames/**",
        "**/venv/**",
        "**/.spot-check/**",
        "**/__pycache__/**",
      ],
    },
  },

  // Pinned to the real entries. Otherwise Vite's dependency scan walks the repo
  // looking for imports and treats the content directories as source.
  optimizeDeps: {
    entries: ["index.html", "route.html"],
  },

  // ── Tests. Vitest reads this config, so the suite and the app share one
  //    resolution setup. node:assert/strict is KEPT — 222 assertions in the
  //    trace-driven tests read as prose already, and expect() would be a rewrite
  //    for nothing. What Vitest brings is the ESM/resolution story the engine
  //    already needs, plus per-test isolation and skipIf.
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // The Bernina Route integrates a 420 325-sample series per build, so a
    // couple of these are seconds long by nature rather than by accident.
    // And on a busy computer all take many times as long.
    testTimeout: 120_000,
  },

  // The menu's worlds are workers that open workers and load their parts when they are wanted.
  // What they share with those parts must lie in a file beside theirs, never in theirs: to Safari a
  // worker's own file, imported by one of its parts, is another module, and it runs it a second time.
  // Vite asks for the opposite and leaves no setting for it, so it is set where the bundler begins.
  worker: {
    format: "es",
    plugins: () => [{ name: "workers-stand-alone", options: (o) => ({ ...o, preserveEntrySignatures: "strict" as const }) }],
  },

  build: {
    // Top-level await: route-page.ts cannot be configured before its Route arrives, and
    // awaiting at the top keeps the whole module readable as a straight line.
    target: "esnext",
    rollupOptions: {
      input: {
        shell: "index.html",
        route: "route.html",
      },
    },
    // NOTE: ALL content is fetched at run time by design (D2/D8) — the Route
    // packages, the Unit profiles, the lines catalogue, the network, the land, the
    // timetable and the models. None of it is bundled, so a `vite build` alone is not
    // a game. tools/build-online.ts (`pnpm build:online`) runs this build and puts
    // beside it what the page asks for. What IS bundled is first-party code the
    // content only references by id: the HUD skins (D4).
  },
}));
