// START STEPS — how far a drive is from its start: the steps there are to it, and how much
// of each is done. Whoever does the work tells of it here; whoever shows it asks `howFar`.

/** What a start waits for, and about how many parts of the time each takes. */
const WEIGHS = { service: 1, trains: 4, cab: 2, card: 2, world: 5, film: 12 };
/** In a drive the world is made behind all the others, and little of it is left after them. */
const IN_DRIVE: typeof WEIGHS = { ...WEIGHS, trains: 6, cab: 5, card: 5, world: 2 };
export type StepName = keyof typeof WEIGHS;
/** The steps of each kind of start as they come to their ends, and what is said during each: into the cab of a train, or of a filmed one; and in the menu to go along beside a train, or to see it at its platform. */
const STARTS = {
  drive: { service: "Looking up the train…", trains: "Getting the train ready…", cab: "Getting into the cab…", card: "Getting into the cab…", world: "Laying the track…" },
  film: { service: "Looking up the ride…", cab: "Getting into the cab…", film: "Fetching the film…" },
  beside: { service: "Looking up the train…", trains: "Catching up with the train…", card: "Catching up with the train…", world: "Laying the track…" },
  platform: { service: "Looking up the train…", trains: "Bringing it to the platform…", card: "Bringing it to the platform…", world: "Building the station…" },
} satisfies Record<string, Partial<Record<StepName, string>>>;
export type Start = keyof typeof STARTS;

export interface HowFar {
  /** 0 to 1. It never goes back. */
  share: number;
  /** What is said of the first step that is not done. */
  said: string;
  /** Pieces done, of so many, as far as they are known yet. */
  steps: Readonly<Record<StepName, { done: number; of: number }>>;
}

const steps = Object.fromEntries(Object.keys(WEIGHS).map((name) => [name, { done: 0, of: 1 }])) as Record<StepName, { done: number; of: number }>;
let words: Partial<Record<StepName, string>> = STARTS.drive, share = 0, heard: ((far: HowFar) => void) | null = null;

export function howFar(): HowFar {
  const weighs = words === STARTS.drive ? IN_DRIVE : WEIGHS, names = Object.keys(words) as StepName[], parts = names.reduce((sum, name) => sum + weighs[name], 0), left = names.find((name) => steps[name].done < steps[name].of);
  share = Math.max(share, names.reduce((sum, name) => sum + (weighs[name] * steps[name].done) / steps[name].of, 0) / parts);
  return { share, said: words[left ?? names[names.length - 1]]!, steps };
}

/** Which kind of start this is, if not into the cab of a train of the timetable. */
export function startsAs(start: Start): void { words = STARTS[start]; }

/** So many pieces of a step are done. */
export function told(name: StepName, done = 1, of = 1): void {
  if (steps[name].done === done && steps[name].of === of) return;
  steps[name] = { done, of };
  heard?.(howFar());
}

/** Calls back whenever there is news of it; with null, no more. */
export function hear(news: ((far: HowFar) => void) | null): void { heard = news; news?.(howFar()); }
