// HUD LAYOUT: where each part of the display while driving is. No place reaches into another, and a part ends where its place does.

export interface Rect { x: number; y: number; w: number; h: number }
export type Part = "say" | "sheet" | "column" | "score" | "guide" | "corner";

/** What else the picture holds, in points of the 1920 x 1080 canvas: drawn instruments, and the card in the cab while it is read. */
export interface Held { panel: Rect | null; paper: Rect | null }

export interface Layout {
  /** On the page. */
  picture: Rect;
  /** On the picture, like all that follows. `sheet` is null while the card in the cab is read. */
  parts: Record<Exclude<Part, "sheet">, Rect> & { sheet: Rect | null };
  rows: Rect[];
  /** Pixels to one unit of size. */
  unit: number;
}

export const CANVAS = { w: 1920, h: 1080 };
/** Time, next stop, next lower limit, next signal, what is now, and the slope. */
const ROWS = [40, 46, 52, 52, 62, 36], ROW_GAP = 3;
const COLUMN = 300, SCORE = 134, GUIDE = { w: 40, h: 330 }, SAY = { h: 76, narrow: 240 }, CORNER = 34, SHEET = 800, GAP = 10;
/** The smallest print is 18 units, and WCAG's reading of small print starts below 12 px. */
const SMALLEST = 12 / 18;

export function layOut(width: number, height: number, { panel, paper }: Held): Layout {
  const w = Math.min(width, (height * CANVAS.w) / CANVAS.h), h = (w * CANVAS.h) / CANVAS.w, point = w / CANVAS.w;
  const unit = Math.max(SMALLEST, 0.12 + w * 0.00043), edge = 24 * point, gap = GAP * unit, right = w - edge;
  const below = (r: Rect) => r.y + r.h + gap, on = (r: Rect) => ({ x: r.x * point, y: r.y * point, w: r.w * point, h: r.h * point });
  const inset = panel && on(panel), card = paper && on(paper);

  let y = edge;
  const x = right - COLUMN * unit, rows = ROWS.map((high) => {
    const row = { x: 0, y: y - edge, w: COLUMN * unit, h: high * unit };
    y += row.h + ROW_GAP * unit;
    return row;
  });
  const column = { x, y: edge, w: COLUMN * unit, h: y - ROW_GAP * unit - edge };
  const score = { x, y: below(column), w: column.w, h: SCORE * unit };

  const from = inset ? inset.x + inset.w + edge : edge, lines = inset ? 2 : 1, tall = (lines * CORNER + (lines - 1) * 6) * unit;
  const corner = { x: from, y: h - 20 * point - tall, w: right - from, h: tall };
  const guide = { x: right - GUIDE.w * unit, y: below(score), w: GUIDE.w * unit, h: Math.min(GUIDE.h * unit, corner.y - gap - below(score)) };

  const say = { x: edge, y: edge, w: (card ? card.x : x) - 2 * edge, h: (card ? SAY.narrow : SAY.h) * unit };
  const top = below(say) - gap / 2, foot = Math.min(corner.y, inset?.y ?? Infinity) - gap;
  const sheet = card ? null : { x: edge, y: top, w: Math.min(SHEET * unit, x - 2 * edge), h: foot - top };

  return { picture: { x: (width - w) / 2, y: (height - h) / 2, w, h }, parts: { say, sheet, column, score, guide, corner }, rows, unit };
}
