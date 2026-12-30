// BY HAND — what a pointer, two fingers or a wheel mean for what is seen: the map, or a train
// that one walks round.

/** Moved by less than this it was a click (px). */
const CLICK_PX = 5;
/** So much of a turn of the wheel counts at once (px), and how much nearer a pixel of it comes. */
const TURN_PX = 60, NEARER = 0.0022;

export interface Hand {
  /** By so many pixels to the right and down. */
  moves(x: number, y: number, e: PointerEvent): void;
  /** What is seen is to be so many times as far away. */
  nearer(by: number): void;
  clicks?(e: PointerEvent): void;
}

export function byHand(root: HTMLElement, { moves, nearer, clicks }: Hand): void {
  const held = new Map<number, { x: number; y: number }>(), apart = () => { const [a, b] = [...held.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  let moved = 0;
  root.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("button")) return;
    root.setPointerCapture(e.pointerId);
    if (!held.size) moved = 0;
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  root.addEventListener("pointermove", (e) => {
    const was = held.get(e.pointerId);
    if (!was) return;
    const x = e.clientX - was.x, y = e.clientY - was.y, wide = held.size === 2 ? apart() : 0;
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.abs(x) + Math.abs(y);
    if (moved < CLICK_PX) return;
    if (wide) nearer(wide / Math.max(1, apart()));
    // Two fingers move it half each.
    moves(x / held.size, y / held.size, e);
  });
  root.addEventListener("pointerup", (e) => { if (held.delete(e.pointerId) && moved < CLICK_PX) clicks?.(e); });
  root.addEventListener("pointercancel", (e) => { held.delete(e.pointerId); });
  root.addEventListener("wheel", (e) => { e.preventDefault(); nearer(Math.exp(Math.max(-TURN_PX, Math.min(TURN_PX, e.deltaY)) * NEARER)); }, { passive: false });
}
