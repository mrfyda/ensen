/** What the drive page asks of either 3D view, cab or outside. */
export interface View3D {
  /** Shown under the HUD canvas, at the display's own resolution. */
  canvas: HTMLCanvasElement;
  setActive(on: boolean): void;
  /** Step to the next preset camera. */
  nextShot(): void;
  /** Keyboard look: hold a direction until told 0. */
  turn(direction: -1 | 0 | 1): void;
  /** Below 1 is closer. */
  zoom(factor: number): void;
}
