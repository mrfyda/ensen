// The side views of the trains, made by tools/depot-pictures.ts. A Unit without a model has none.

const DRAWINGS = import.meta.glob<string>("../../assets/menu/depot/*.webp", { query: "?url", import: "default", eager: true });
export const drawingOf = (unit: string): string | undefined => DRAWINGS[`../../assets/menu/depot/${unit}.webp`];
