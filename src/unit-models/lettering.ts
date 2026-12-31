// LETTERING — the one place that writes on a canvas, so that letters stand in the same place in every browser.

type Ctx = CanvasRenderingContext2D;

/** Letters are set at this size and scaled down: Firefox rounds what it knows of a font to whole pixels, and its size to sixtieths of one, before a context's scale. */
const SET_PX = 100;
/** How far above the foot of the letters a font's "middle" is, by its size, as Chrome has it: Firefox takes another place. */
const MIDDLE: Record<string, number> = { Helvetica: 0.3153, "DIN Condensed": 0.212, "Arial Narrow": 0.2758, "Avenir Next Condensed": 0.2321, "ui-monospace": 0.25, KiHa: 0.38, "Noto Cab": 0.38, Zen: 0.38 };

/** Has `write` work at the size letters are set at, `k` times as large as asked for, from the foot of its letters at (x, y). */
function set<T>(c: Ctx, font: string, x: number, y: number, write: (k: number) => T): T {
  const [, style, size, family] = /^(.*?)([\d.]+)px (.+)$/.exec(font)!, k = SET_PX / Number(size), apart = parseFloat(c.letterSpacing);   // Chrome no longer tells it after `save`
  c.save();
  c.translate(x, y);
  c.scale(1 / k, 1 / k);
  c.font = `${style}${SET_PX}px ${family}`;
  c.letterSpacing = `${apart * k}px`;
  c.lineWidth *= k;
  if (c.textBaseline === "middle") {
    c.translate(0, (MIDDLE[family.split(",")[0].replace(/["']/g, "")] ?? MIDDLE.Helvetica) * SET_PX);
    c.textBaseline = "alphabetic";
  }
  const written = write(k);
  c.restore();
  return written;
}

/** As the context's own, with the font given: its `font` is not to be set. Its `textBaseline` is "middle" or "alphabetic". */
export const fillText = (c: Ctx, font: string, text: string, x: number, y: number, most?: number): void => set(c, font, x, y, (k) => c.fillText(text, 0, 0, most && most * k));
export const strokeText = (c: Ctx, font: string, text: string, x: number, y: number, most?: number): void => set(c, font, x, y, (k) => c.strokeText(text, 0, 0, most && most * k));
/** How wide a text is, and how far it reaches above and below where it stands. */
export const measureText = (c: Ctx, font: string, text: string) => set(c, font, 0, 0, (k) => {
  const { width, actualBoundingBoxAscent, actualBoundingBoxDescent } = c.measureText(text);
  return { width: width / k, above: actualBoundingBoxAscent / k, below: actualBoundingBoxDescent / k };
});
