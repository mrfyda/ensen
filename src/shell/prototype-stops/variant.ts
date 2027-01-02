// PROTOTYPE, to be thrown away. ensen#32: how should one choose where to get off (Drive), a stretch (Cab rides) and another
// stop (the pause), without the choice of a drive becoming busier? Variants on the screens that are there, by `?variant=`:
//   0 As built     a list of stops in place of the trains, behind a quiet link
//   A From and to  the destination is a field like the one for the station, and comes before the train
//   B On the map   nothing in the column: the end of the lit way is a handle on the map
//   C The line     a small line diagram in place of the sentence about the train, always there
// [ and ] or the bar change it. Start it with `pnpm prototype:stops`.

export const VARIANTS = { 0: "As built", A: "From and to", B: "On the map", C: "The line" } as const;
export type Variant = keyof typeof VARIANTS extends infer K ? `${K & (string | number)}` : never;
const ALL = Object.keys(VARIANTS) as Variant[], KEPT = "prototype-variant", AT = "prototype-at";

const named = (name: string | null) => ALL.find((v) => v === name?.toUpperCase());
export const variant = (): Variant => (import.meta.env.DEV && (named(new URLSearchParams(location.search).get("variant")) ?? named(sessionStorage.getItem(KEPT)))) || "0";

/** The hour of the menu's clock is kept over a drive too. */
export function keptAt(): string | null {
  const at = new URLSearchParams(location.search).get("at");
  if (at) sessionStorage.setItem(AT, at);
  return at ?? sessionStorage.getItem(AT);
}

/** Writes it into the address, where it can be seen and sent. */
function stamp(v = variant()) {
  sessionStorage.setItem(KEPT, v);
  const to = new URL(location.href);
  if (to.searchParams.get("variant") === v) return;
  to.searchParams.set("variant", v);
  history.replaceState(history.state, "", to);
}

/** The bar that goes from one to the next. Not part of any design. */
export function switcher(changed: () => void): void {
  document.querySelector("#prototype-bar")?.remove();
  const bar = Object.assign(document.createElement("div"), { id: "prototype-bar", innerHTML: '<button aria-label="Variant before">◀ [</button><b></b><button aria-label="Next variant">] ▶</button>' }), [before, next] = bar.querySelectorAll("button"), style = document.createElement("style");
  style.textContent = `#prototype-bar { position: fixed; z-index: 99; left: 50%; bottom: 8px; translate: -50%; display: flex; align-items: center; gap: 10px; padding: 3px 6px; border-radius: 99px; background: #ffe14d; color: #111; font: 600 13px/1.6 ui-monospace, Menlo, monospace; box-shadow: 0 2px 12px #000a; white-space: nowrap; }
    #prototype-bar button { all: unset; cursor: pointer; padding: 1px 9px; border-radius: 99px; } #prototype-bar button:hover { background: #0002; } #prototype-bar b { min-width: 11em; text-align: center; }
    body:has(#hud:not([hidden])) #prototype-bar { bottom: 74px; } body:has(#menu) #prototype-bar { bottom: 8px !important; }`;
  const say = () => { stamp(); bar.querySelector("b")!.textContent = `${variant()} · ${VARIANTS[variant() as "A"]}`; };
  const go = (by: number) => { stamp(ALL[(ALL.indexOf(variant()) + by + ALL.length) % ALL.length]); say(); changed(); };
  before.onclick = () => { go(-1); before.blur(); };
  next.onclick = () => { go(1); next.blur(); };
  if (!("prototypeKeys" in window)) {
    Object.assign(window, { prototypeKeys: true });
    addEventListener("keydown", (e) => {
      const key = { "[": 0, "]": 1 }[e.key];
      if (key === undefined || (e.target as HTMLElement).closest("input")) return;
      e.preventDefault(); e.stopImmediatePropagation();
      document.querySelectorAll<HTMLElement>("#prototype-bar button")[key]?.click();
    }, true);
  }
  bar.append(style);
  document.body.append(bar);
  say();
}
