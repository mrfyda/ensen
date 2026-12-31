// COUNTRIES — what the game has to be told of the country whose trains it runs. All else
// is in the files of that country's folder, and each country's are of the same kinds.
//
// How one is added is ADR-0015's.

export interface Country {
  id: string;
  name: string;
  /** Where its network/, scenery/ and timetable/ lie, from the game's own address: nothing, or a path with a slash at its end. */
  folder: string;
  /** Where its name stands on the globe. */
  lat: number;
  lon: number;
  /** What its operator calls each category of train, the furthest going first, and the colour of those on the map. */
  categories: Record<string, { name: string; colour: string }>;
  /** The language of its stations' other names, where they have one. */
  lang?: string;
  /** What its clocks are called, to stand beside the time. Left out where that is Lisbon's. */
  clock?: string;
  /** What its trains go by, to go after "by"; and what of its railway is there, where it is not all of it. */
  times: string;
  part?: string;
  /** What the game does not have of it yet. */
  lacks: string[];
  /** What its replacement buses are, to go with "instead of this train". Left out where the timetable has none. */
  bus?: string;
  /** Whose trains there are, and which are missing. */
  others: string;
  /** What is assumed on every drive there, to go with "Assumed:". */
  assumed: string[];
  /** Whose boards and signs stand beside the track. Null: the game does not have that country's yet, and shows none. Signals say so for themselves, by their block system. */
  boards: "portugal" | "japan" | null;
  /** Of books in its folder that do not carry their credits to the screen themselves. */
  credits: string[];
}

export const PORTUGAL: Country = {
  id: "portugal", name: "Portugal", folder: "", lat: 39.6, lon: -8.2,
  // CP's own names.
  categories: { AP: { name: "Alfa Pendular", colour: "#ff6a58" }, IC: { name: "Intercidades", colour: "#ffd166" }, IR: { name: "InterRegional", colour: "#7ed3ff" }, R: { name: "Regional", colour: "#9be28f" }, U: { name: "Urbano", colour: "#f4f1ea" } },
  times: "the timetable", lacks: [],
  bus: "CP runs a bus",
  others: "The other trains are CP's, by its timetable. Freight and Fertagus trains are left out: the timetable does not have them.",
  assumed: [],
  boards: "portugal",
  credits: [
    "Rock: EuroGeoSurveys, BGR and IGME, by Macrostrat.org (CC BY 4.0)",
    "What grows: Carta de Uso e Ocupação do Solo 2023, Direção-Geral do Território (CC BY 4.0), in cells of 25 and 50 m",
  ],
};

const JAPAN: Country = {
  id: "japan", name: "Japan", folder: "countries/japan/", lat: 36.9, lon: 137.9,
  categories: { Local: { name: "Local", colour: "#9be28f" } },
  lang: "ja", clock: "JST", times: "times read off a train diagram, to a few minutes", part: "One line so far, JR West's Ōito Line from Minami-Otari to Itoigawa", lacks: ["scenery"],
  others: "The other trains are JR West's on this line, by the same diagram. Those of JR East at Minami-Otari and of the other lines at Itoigawa are left out.",
  assumed: ["that no curve and no points have a lower limit than the whole section, as none was found", "the times, read off a train diagram at Minami-Otari, Hiraiwa and Itoigawa, to a few minutes, and worked out between them", "where just the posts and signs beside the track stand, and what the gradient posts say, which is the slope of the surveyed track"],
  boards: "japan",
  credits: [],
};

export const COUNTRIES = [PORTUGAL, JAPAN];

/** The country an address names; without a name it is Portugal. */
export function countryOf(id: string | null): Country {
  const country = id === null ? PORTUGAL : COUNTRIES.find((c) => c.id === id);
  if (!country) throw new Error(`There is no country "${id}" in the game. It has ${COUNTRIES.map((c) => c.id).join(" and ")}.`);
  return country;
}

/** What comes before a place there in an address of the menu: nothing for Portugal. */
export const placeIn = ({ id, folder }: Country): string[] => (folder ? [id] : []);

/** What the game does not have of it yet, as every screen that leads there says it: nothing where all is there. */
export const notThere = ({ lacks }: Country): string => (lacks.length ? `Not there yet: ${lacks.join(", ")}.` : "");
