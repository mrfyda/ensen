// MAP NAMES — the stations on the map: a ring each, and names where there is room for them.
// They are written on a canvas of their own over the land.

export interface Mark {
  id: string;
  name: string;
  /** Of two that are in each other's way the higher one is named. */
  rank: number;
  /** How large its ring is (px), and its name; 0 leaves the name out. */
  ring: number;
  type: number;
  bold?: boolean;
  /** Named whatever is in its way. */
  sure?: boolean;
}
export interface Placed { mark: Mark; x: number; y: number }

const INK = "#ecf2f7", DARK = "#05080c", BESIDE = { x: 9, y: -3 }, ROOM = 4;

export class Names {
  private readonly ctx: OffscreenCanvasRenderingContext2D;
  /** Every name is written once, with the dark about it that lets it be read on any land. */
  private readonly written = new Map<string, OffscreenCanvas>();
  private ratio = 1;
  constructor(canvas: OffscreenCanvas) { this.ctx = canvas.getContext("2d")!; }

  fit(w: number, h: number, ratio: number): void {
    Object.assign(this.ctx.canvas, { width: Math.round(w * ratio), height: Math.round(h * ratio) });
    if (ratio !== this.ratio) this.written.clear();
    this.ratio = ratio;
  }
  /** They are to be written anew: the type has come. */
  forget(): void { this.written.clear(); }

  /** `placed`: those in the picture, the highest rank first. */
  draw(placed: Placed[]): void {
    const { ctx, ratio } = this, taken: number[][] = [];
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    for (const { mark, x, y } of [...placed].reverse()) this.ring(x, y, mark.ring);
    for (const { mark, x, y } of placed) {
      if (!mark.type) continue;
      const it = this.write(mark), w = it.width / ratio, h = it.height / ratio, left = x + BESIDE.x, top = y + BESIDE.y - h / 2;
      if (!mark.sure && taken.some(([a, b, c, d]) => a < left + w - ROOM && c > left + ROOM && b < top + h - ROOM && d > top + ROOM)) continue;
      taken.push([left, top, left + w, top + h]);
      // On whole pixels of the screen, or the type would be blurred.
      ctx.drawImage(it, Math.round(left * ratio) / ratio, Math.round(top * ratio) / ratio, w, h);
    }
  }

  private ring(x: number, y: number, size: number) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, 2 * Math.PI);
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.lineWidth = Math.max(1, size * 0.17);
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  private write({ name, type, bold }: Mark): OffscreenCanvas {
    const key = `${type} ${bold} ${name}`;
    let it = this.written.get(key);
    if (it) return it;
    const font = `${bold ? 700 : 500} ${type * this.ratio}px Zen, sans-serif`, edge = 5 * this.ratio;
    this.ctx.save();
    this.ctx.font = font;
    const width = this.ctx.measureText(name).width;
    this.ctx.restore();
    it = new OffscreenCanvas(Math.ceil(width + 2 * edge), Math.ceil(type * this.ratio * 1.3 + 2 * edge));
    const ctx = it.getContext("2d")!;
    Object.assign(ctx, { font, textBaseline: "middle", fillStyle: INK, shadowColor: DARK });
    for (const blur of [6, 3, 3]) { ctx.shadowBlur = blur * this.ratio; ctx.fillText(name, edge, it.height / 2); }
    this.written.set(key, it);
    return it;
  }
}
