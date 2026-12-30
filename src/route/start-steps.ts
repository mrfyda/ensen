// START STEPS — how far a drive is from its start: the steps there are to it, and how much
// of each is done. Whoever does the work tells of it here; whoever shows it asks `howFar`.

/** What a start waits for: what is said meanwhile, and about how many parts of the time it takes. */
const STEPS = {
  service: { said: "Looking up the train…", weighs: 1 },
  trains: { said: "Calling the other trains…", weighs: 4 },
  cab: { said: "Getting into the cab…", weighs: 2 },
  world: { said: "Laying the track…", weighs: 5 },
  card: { said: "Putting up the lights…", weighs: 2 },
  film: { said: "Fetching the film…", weighs: 12 },
};
export type StepName = keyof typeof STEPS;

export interface HowFar {
  /** 0 to 1. It never goes back. */
  share: number;
  /** What is said of the first step that is not done. */
  said: string;
  /** Pieces done, of so many, as far as they are known yet. */
  steps: Readonly<Record<StepName, { done: number; of: number }>>;
}

const steps = Object.fromEntries(Object.keys(STEPS).map((name) => [name, { done: 0, of: 1 }])) as Record<StepName, { done: number; of: number }>;
let names: StepName[] = ["service", "trains", "cab", "world", "card"], last: StepName = "world", share = 0, heard: ((far: HowFar) => void) | null = null;

export function howFar(): HowFar {
  const parts = names.reduce((sum, name) => sum + STEPS[name].weighs, 0), left = names.find((name) => steps[name].done < steps[name].of);
  share = Math.max(share, names.reduce((sum, name) => sum + (STEPS[name].weighs * steps[name].done) / steps[name].of, 0) / parts);
  return { share, said: STEPS[left ?? last].said, steps };
}

/** This start waits for these steps, and not for those that a drive in the built world does; the last of them is what ends it. */
export function waitsFor(...these: StepName[]): void { [names, last] = [these, these[these.length - 1]]; }

/** So many pieces of a step are done. */
export function told(name: StepName, done = 1, of = 1): void {
  if (steps[name].done === done && steps[name].of === of) return;
  steps[name] = { done, of };
  heard?.(howFar());
}

/** Calls back whenever there is news of it; with null, no more. */
export function hear(news: ((far: HowFar) => void) | null): void { heard = news; news?.(howFar()); }
