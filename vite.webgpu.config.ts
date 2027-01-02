// PROTOTYPE — the game's own dev server, which also writes down what webgpu-check.html finds:
//   WEBGPU_CHECK=<file> pnpm exec vite --config vite.webgpu.config.ts --port 5227 --strictPort

import fs from "node:fs";

import { mergeConfig } from "vite";

import game from "./vite.config.ts";

import type { Plugin } from "vite";

const keep: Plugin = {
  name: "webgpu-check",
  configureServer(server) {
    server.middlewares.use("/webgpu-check", (req, res, next) => {
      const file = process.env.WEBGPU_CHECK;
      if (req.method !== "POST" || !file) { next(); return; }
      let body = "";
      req.setEncoding("utf8").on("data", (part: string) => { body += part; }).on("end", () => {
        try { fs.appendFileSync(file, `${JSON.stringify(JSON.parse(body))}\n`); res.end("kept"); } catch { res.statusCode = 400; res.end("not kept"); }
      });
    });
  },
};

export default mergeConfig(game, { plugins: [keep], optimizeDeps: { entries: ["index.html", "route.html", "webgpu-check.html", "webgpu-faults.html"] } });
