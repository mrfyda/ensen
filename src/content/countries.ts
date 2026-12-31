// COUNTRIES — what the game has to be told of the country whose trains it runs. All else
// is in the files of that country's folder, and each country's are of the same kinds.
//
// How one is added is ADR-0015's.

export interface Country {
  id: string;
  name: string;
  /** Where its network/, scenery/ and timetable/ lie, from the game's own address: nothing, or a path with a slash at its end. */
  folder: string;
  /** What its operator calls each category of train. */
  categories: Record<string, string>;
  /** What its replacement buses are, to go with "instead of this train". Left out where the timetable has none. */
  bus?: string;
  /** Whose trains there are, and which are missing. */
  others: string;
  /** What is assumed on every drive there, to go with "Assumed:". */
  assumed: string[];
  /** Whose limit boards stand beside the track. Null: the game does not have that country's yet, and shows none. Signals say so for themselves, by their block system. */
  boards: "portugal" | null;
  /** Of books in its folder that do not carry their credits to the screen themselves. */
  credits: string[];
}

export const PORTUGAL: Country = {
  id: "portugal", name: "Portugal", folder: "",
  // CP's own names.
  categories: { AP: "Alfa Pendular", IC: "Intercidades", IR: "InterRegional", R: "Regional", U: "Urbano" },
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
  id: "japan", name: "Japan", folder: "countries/japan/",
  categories: { Local: "Local" },
  others: "The other trains are JR West's on this line, by its timetable. Those of JR East at Minami-Otari and of the other lines at Itoigawa are left out.",
  assumed: ["that no curve and no points have a lower limit than the whole section, as none was found", "that trains arrive half a minute before they leave, as only that is published", "which signals and boards there are: none is drawn"],
  boards: null,
  credits: [],
};

const COUNTRIES = [PORTUGAL, JAPAN];

/** The country an address names; without a name it is Portugal. */
export function countryOf(id: string | null): Country {
  const country = id === null ? PORTUGAL : COUNTRIES.find((c) => c.id === id);
  if (!country) throw new Error(`There is no country "${id}" in the game. It has ${COUNTRIES.map((c) => c.id).join(" and ")}.`);
  return country;
}
