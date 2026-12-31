// Where a drive is: route.html, one page for them all, with what to drive in its address.

/** A stretch of it, by the names of its first and last station, and where in the menu to come back to. */
interface Part { from?: string | null; to?: string | null; back?: string | null }

const rest = ({ from, to, back }: Part) => Object.entries({ from, to, back }).map(([name, value]) => (value ? `&${name}=${encodeURIComponent(value)}` : "")).join("");

/** A filmed Route. */
export const routeHref = (id: string, part: Part = {}) => `route.html?route=${encodeURIComponent(id)}${rest(part)}`;
/** A train of Portugal's timetable. The date is the one CP runs it under. Another country's has `&country=` too (countries.ts). */
export const serviceHref = (number: number, date: string, part: Part = {}) => `route.html?service=${number}&date=${date}${rest(part)}`;
