// The trains of the Depot, in the order they stand there. Pure, for depot.ts and its tests.

/** What tools/depot-pictures.ts writes of a Unit. */
export interface DepotUnit {
  id: string;
  name: string;
  what?: string;
  railway: string;
  country: string;
  builder?: string;
  since?: number | string;
  kw?: number;
  kmh?: number;
  lengthM: number;
  /** Whether there is a picture of it, and it can be walked round. */
  modelled: boolean;
  /** Its cars (m), where it has no model. */
  cars?: number[];
  /** The ride that was filmed from it. */
  film?: string;
}

/** Railway by railway, those with the most trains first, and the longest trains first in each. */
export function inOrder(units: readonly DepotUnit[]): DepotUnit[][] {
  const by = new Map<string, DepotUnit[]>();
  for (const u of units) by.set(u.railway, [...(by.get(u.railway) ?? []), u]);
  return [...by.values()].sort((a, b) => b.length - a.length).map((own) => own.sort((a, b) => b.lengthM - a.lengthM));
}

/** "CP LE 5600" is a "CP LE" of the series "5600". */
export function named(name: string): { kind: string; series: string } {
  const plain = name.replace(/«.*?»/, "").trim(), at = plain.lastIndexOf(" ");
  return { kind: plain.slice(0, at), series: plain.slice(at + 1) };
}

/** So many metres stand beside each other in a row: the longest train, and a little more. */
export const rowM = (units: readonly DepotUnit[]): number => Math.ceil((Math.max(...units.map(({ lengthM }) => lengthM)) + 4) / 10) * 10;
