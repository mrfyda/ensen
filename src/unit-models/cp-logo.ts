// The operator's ribbon mark, its outline traced off the 1400's drawing (trainlogistic.com,
// eg-1400), which shows it larger than any other: thicker and rounder than `cpMark`.

/** Fills the mark with the context's fill, `w` wide and 0.504 w high, its top left at (x, y). */
export function cpRibbon(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 242, w / 242);
  ctx.beginPath();
  ctx.moveTo(107, 0); ctx.lineTo(42, 0);
  ctx.bezierCurveTo(18, 0, 0, 22, 0, 48); ctx.bezierCurveTo(0, 75, 18, 97, 42, 97);
  ctx.lineTo(93, 97); ctx.quadraticCurveTo(105, 97, 112, 80);
  ctx.lineTo(140, 37); ctx.quadraticCurveTo(143, 32, 151, 32);
  ctx.lineTo(193, 32); ctx.bezierCurveTo(205, 32, 211, 40, 211, 50); ctx.bezierCurveTo(211, 61, 205, 69, 193, 69);
  ctx.lineTo(157, 69); ctx.quadraticCurveTo(143, 69, 137, 80);
  ctx.lineTo(112, 122); ctx.lineTo(149, 122); ctx.lineTo(160, 105); ctx.quadraticCurveTo(164, 98, 168, 98);
  ctx.lineTo(197, 98); ctx.bezierCurveTo(223, 98, 242, 78, 242, 50); ctx.bezierCurveTo(242, 22, 223, 0, 197, 0);
  ctx.lineTo(145, 0); ctx.quadraticCurveTo(133, 0, 124, 13);
  ctx.lineTo(97, 57); ctx.quadraticCurveTo(92, 65, 80, 65);
  ctx.lineTo(42, 65); ctx.bezierCurveTo(34, 65, 29, 57, 29, 48); ctx.bezierCurveTo(29, 36, 37, 28, 47, 28);
  ctx.lineTo(90, 28); ctx.closePath(); ctx.fill();
  ctx.restore();
}
