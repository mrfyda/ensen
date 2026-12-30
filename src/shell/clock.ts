// The menu's clock: the real one, or in development one that `?at=2026-12-30T10:15:00Z` sets.

const at = import.meta.env.DEV ? Date.parse(new URLSearchParams(location.search).get("at") ?? "") : NaN;
/** How far it is from the real one (ms). */
export const SHIFT = Number.isNaN(at) ? 0 : at - Date.now();
export const now = () => Date.now() + SHIFT;
