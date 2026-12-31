// WINDOW LIGHTS — what lights a cab made in code: its view (cab-view.ts), the shader of those whose light was worked out
// beforehand (cab-rays.ts), and Blender, which works out how far they reach (tools/cab-shapes.ts).

/** The windows of a cab made in code as lights far off: which way each stands (x, y, z) and its share of the daylight. The last comes in off the bulkhead behind. */
export const WINDOW_LIGHTS = [[-0.5, 0.5, -1, 1.1], [-0.1, 0.9, -1, 1.5], [0.3, 0.45, -1, 1.1], [1.1, 0.6, -0.9, 0.9], [-1, 0.45, -0.15, 0.8], [0.5, 0.25, 1, 0.45]] as const;
