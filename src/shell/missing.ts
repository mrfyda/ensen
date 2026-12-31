// MISSING — what the game does not have yet of a country and of a train there, in the words of
// every screen that leads to one.

import type { Country } from "../content/countries.ts";

/** Tells at once what is missing of the country, and then of the train too. `train`: the id of its Unit. Nothing is said where all is there. */
export async function missing({ lacks }: Country, train: string, tell: (said: string) => void): Promise<void> {
  const say = (all: string[]) => tell(all.length ? `Not there yet: ${all.join(", ")}.` : "");
  say(lacks);
  const { loadTrain } = await import("../content/trains.ts"), { standIn, model } = await loadTrain(train);
  if (standIn && !model) say([...lacks, "the train's own body and cab, for which it borrows another's"]);
}
