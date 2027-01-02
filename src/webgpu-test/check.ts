// PROTOTYPE — webgpu-check.html: bench.ts in whatever browser opens it, a cab and two places of the world by either renderer.

const need = (id: string) => document.getElementById(id)!, doing = need("doing"), stage = need("stage"), PATIENCE_S = 120;
const COAST = "service=19221&date=2026-12-30&at=9000", DOURO = "service=995&date=2026-12-28&at=30000";
const WHAT = [["Cab of the 3150", `${COAST}&part=cab&look=full`], ["The coast at Oeiras", `${COAST}&look=lit`], ["The Douro", `${DOURO}&look=lit`]] as const, KINDS = { webgl: "the one the game has", webgpu: "the new one" };
const r = (v: unknown) => (typeof v === "number" ? v.toFixed(1) : "");

/** One of them in a frame of its own, and what it tells. */
async function one(query: string, kind: string): Promise<Record<string, any>> {
  const frame = document.createElement("iframe"), from = performance.now();
  frame.src = `/route.html?${query}&bench=${kind}&seconds=3&shoot`;
  stage.replaceChildren(frame);
  for (;;) {
    await new Promise((done) => setTimeout(done, 250));
    const told = (frame.contentWindow as unknown as { __bench?: Record<string, any> } | null)?.__bench;
    if (told) return told;
    if (performance.now() - from > PATIENCE_S * 1000) return { kind, failed: `nothing after ${PATIENCE_S} s` };
  }
}

need("go").addEventListener("click", async () => {
  (need("go") as HTMLButtonElement).disabled = true;
  const rows: Record<string, any>[] = [], table = document.createElement("table");
  table.innerHTML = "<tr><th>What</th><th>Renderer</th><th>Draws with</th><th>First picture (ms)</th><th>A picture (ms)</th><th>Render calls (ms)</th><th></th></tr>";
  need("result").append(table);
  for (const [name, query] of WHAT) for (const kind of ["webgl", "webgpu"] as const) {
    doing.textContent = `${name}, with ${KINDS[kind]} …`;
    const { picture, ...told } = await one(query, kind), row = table.insertRow();
    rows.push({ name, asked: kind, ...told });
    for (const text of [name, KINDS[kind], told.backend ?? "", r(told.firstMs), r(told.frame), r(told.cpu), String(told.failed ?? "").slice(0, 300)]) row.insertCell().textContent = text;
    if (picture) { const it = new Image(); it.src = picture; it.alt = it.title = `${name}, ${KINDS[kind]}`; need("pictures").append(it); }
  }
  stage.replaceChildren();
  const kept = await fetch("/webgpu-check", { method: "POST", body: JSON.stringify({ browser: navigator.userAgent, hidden: document.hidden, rows }) }).then((a) => a.ok, () => false);
  doing.textContent = `Done.${kept ? " The result is in the file that the server was given." : ""}`;
});
