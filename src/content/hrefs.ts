// Where a drive is: route.html, one page for them all, with what to drive in its address.

/** Its country, if that is not Portugal; a stretch of it, by the names of its first and last station; and where in the menu to come back to. */
interface Part { country?: string | null; from?: string | null; to?: string | null; back?: string | null }

const rest = ({ country, from, to, back }: Part) => Object.entries({ country, from, to, back }).map(([name, value]) => (value ? `&${name}=${encodeURIComponent(value)}` : "")).join("");

/** A filmed Route. */
export const routeHref = (id: string, part: Part = {}) => `route.html?route=${encodeURIComponent(id)}${rest(part)}`;
/** A train of a timetable. The date is the one it runs under. */
export const serviceHref = (number: number, date: string, part: Part = {}) => `route.html?service=${number}&date=${date}${rest(part)}`;
