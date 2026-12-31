// NEAR FILES — where the pictures of map-near.ts are. Loaded when the first of them is wanted.

export const FILES = import.meta.glob<string>("../../assets/map/near/**/*.webp", { query: "?url&no-inline", import: "default", eager: true });
