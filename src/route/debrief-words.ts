// DEBRIEF WORDS: what the Service debrief says, as text. debrief.ts puts it on the page.

import { formatClock, INBOUND_M, parseClock, RULES } from "../engine/service-runner.ts";
import { lostAt } from "../engine/losses.ts";

import type { Axis, Loss, Reckoning } from "../engine/losses.ts";
import type { Fault, Scorecard } from "../engine/service-runner.ts";

export const AXIS_LABEL: Record<Axis, string> = { punctuality: "Punctuality", stopping: "Stopping accuracy", safety: "Safety", driving: "Driving quality" };
/** From so many points on a loss is told in the list, and from so many on in colour. */
export const TOLD = 0.35, DEAR = 1;

/** What one axis has to say of a station, in as few words as its column has room for, and in full. */
export interface Cell { axis: Axis; text: string; says: string; points: number }
export interface Line { clock: string; name: string; cells: Cell[]; lost: number }

/** A penalty in a word or two, and in full, the gravest first. `$`: by what it was. */
const MARKS: [reason: string, text: string, says: string][] = [
  ["overrun", "ran past", "ran past the stop"], ["signal-at-danger", "red signal", "red signal passed"], ["too-near", "too near", "too near the train ahead"],
  ["early-departure", "too early", "left before its time"], ["system-eb", "emergency", "emergency brake"], ["system-brake", "braked", "braked by $"], ["missed-confirm", "no answer", "call not answered"],
];
const BRAKED: Record<string, string> = {
  gross: `You were more than ${RULES.limitEbOverKmh} km/h over the limit.`, sustained: `You were over the limit for ${RULES.limitEbSustainS} s without slowing down.`,
  confirm: "Two calls in a row were not answered.", ats: "ATS rang before a red signal, and was not answered with the brake on.", device: "The vigilance device was not answered.",
};

const two = (n: number) => String(n).padStart(2, "0");
/** As the list has it, and in words. */
const late = (s: number) => `${s > 0 ? "+" : "−"}${Math.floor(Math.abs(s) / 60)}:${two(Math.abs(s) % 60)}`;
export const span = (s: number) => { const n = Math.abs(Math.round(s)); return n < 60 ? `${n} s` : `${Math.floor(n / 60)} min${n % 60 ? ` ${n % 60} s` : ""}`; };
const far = (m: number) => (m < 995 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const offMark = (m: number) => `${Math.abs(m) < 0.995 ? `${Math.round(Math.abs(m) * 100)} cm` : `${Math.abs(m).toFixed(1)} m`} ${m < 0 ? "short" : "too far"}`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The stations the train called at, each with what there is to tell of it. Nothing is told of what cost next to nothing. */
export function linesOf(card: Scorecard, it: Reckoning): (Line & { station: number })[] {
  const lost = lostAt(it, card);
  return card.stations.flatMap(({ name, arr, dep, stopErrorM, overrun, way }, station) => {
    const booked = (dep ?? arr)?.scheduledClock;
    if (!booked) return [];
    const own = it.losses.filter((l) => l.station === station), points = (axis: Axis) => own.reduce((sum, l) => sum + (l.of[axis] ?? 0), 0);
    const s = { arr, dep }[it.late[station].cell]?.deltaS ?? 0, off = stopErrorM ?? 0, over = Math.round(way.overKmh);
    const marks = MARKS.flatMap(([reason, text, says]) => { const fault = own.find((l) => l.fault?.reason === reason)?.fault; return fault ? [{ text, says: says.replace("$", () => fault.cause!) }] : []; });
    const cell = (axis: Axis, text: string, says = text): Cell => ({ axis, text, says: text && says, points: points(axis) });
    return [{
      station, clock: booked.slice(0, 5), name, lost: lost[station],
      cells: [
        cell("punctuality", Math.abs(s) > RULES.punctualFullS ? late(s) : "", `${span(s)} ${s > 0 ? "late" : "early"}`),
        cell("stopping", points("stopping") < TOLD ? "" : overrun ? "past" : `${off < 0 ? "−" : "+"}${Math.abs(off).toFixed(1)} m`, overrun ? "ran past" : `${Math.abs(off).toFixed(1)} metres ${off < 0 ? "short" : "too far"}`),
        cell("safety", marks[0]?.text ?? (over ? `+${over} km/h` : ""), [...marks.map((m) => m.says), ...(over ? [`${over} km/h over the limit`] : [])].join(", ")),
        cell("driving", points("driving") < TOLD ? "" : way.rough > way.jolt ? "rough" : "jolt"),
      ],
    }];
  });
}

interface Said { what: string; why: string; next: string }
const said = (what: string, why = "", next = ""): Said => ({ what, why, next });

/** What a loss was, where, why, and what to do about it. A reason is given only where the record bears it. `brakes`: what the whole brake of the train does (m/s²). */
export function tellLoss(loss: Loss, { stations }: Scorecard, brakes: number): Said {
  const { station, s = 0 } = loss, { name, arr, dep, stopErrorM, way } = stations[station], before = stations.slice(0, station).findLast((b) => b.arr || b.dep)?.name ?? name;
  const felt = loss.felt ? ` It was still felt at ${stations[loss.felt].name}.` : "";
  switch (loss.cause) {
    case "stood": return said(`Moved off ${span(s)} after you could`, `The doors were closed, the clock read ${formatClock(parseClock(dep!.actualClock!) - s).slice(0, 5)}, and the train stood.${felt}`, "have a power notch ready as the clock comes up to the time.");
    case "doors": return said(`${span(s)} lost at the doors`, `They need ${RULES.minRitualS} s, however late the train comes in.${felt}`);
    case "early": return loss.leaving ? said(`Left ${span(s)} too early`, "Early costs as much as late.") : said(`${span(s)} too early, coming from ${before}`, "Early costs as much as late.", "coast once the clock is on your side.");
    case "way": {
      const what = `${span(s)} lost on the way from ${before}`, crawlS = way.lastS - USUAL_LAST_S, { slow } = way;
      if (way.eb) return said(what, `The emergency brake was put in on the way.${felt}`);
      if (way.braked) return said(what, `${way.braked} braked on the way.${felt}`);
      if (crawlS > s / 2) return said(what, `The last 100 m took ${span(way.lastS)}.${felt}`, "brake later and firmly, so that the platform goes by faster.");
      if (slow && slow.s > s / 2 && slow.kmh < 0.9 * slow.limitKmh) return said(what, `For most of it you ran at about ${Math.round(slow.kmh)} km/h, where ${slow.limitKmh} is allowed.${felt}`, `go nearer to the ${slow.limitKmh}: the time booked here needs it.`);
      return said(what, felt.trim());
    }
    case "stop": {
      const off = stations.flatMap((b) => b.stopErrorM ?? []), short = off.filter((m) => m < -RULES.ringFullM).length, over = off.filter((m) => m > RULES.ringFullM).length, isShort = stopErrorM! < 0, [same, other] = isShort ? [short, over] : [over, short];
      const often = same > 1.5 * other && same > 1;
      return said(`Stopped ${offMark(stopErrorM!)}`, `Within ${RULES.ringFullM * 100} cm it costs nothing.`, `${isShort ? "let it run on a little" : "a little more brake at the end"}${often ? `: you stopped ${isShort ? `short ${same} times and too far` : `too far ${same} times and short`} ${other || "never"}.` : ". The guide on the screen shows the last 6 m."}`);
    }
    case "rough": return said(`Rough handling${way.roughM ? `, ${placeOf(way.roughM, name)}` : ""}`, "The handle went over more than one notch at a time, or the pull changed at once.", "one notch at a time, and a moment between them.");
    case "jolt": return said("Stopped with a jolt", "The brake was still on as the train came to a stand.", "ease the brake to B1 in the last few metres.");
    case "fault": return tellFault(loss.fault!, name, way.inKmh, arr ? brakes : 0);
  }
}
/** How long a train takes over the last 100 m that is braked as it should be (s). */
const USUAL_LAST_S = 25;
const BRAKE_AS_TOLD = "brake as the screen says it: it counts with half the brake.";
const placeOf = (m: number, name: string) => (m < 10 ? `at ${name}` : `${far(m)} before ${name}`);

function tellFault({ reason, kmh, beforeM, cause, name: signal, label, over, points }: Fault, name: string, inKmh: number | null, brakes: number): Said {
  const place = placeOf(beforeM, name);
  switch (reason) {
    case "overrun": {
      const v = (inKmh ?? 0) / 3.6, needs = (rate: number) => far(v ** 2 / (2 * rate));
      return v && brakes ? said("Ran past the stop", `${INBOUND_M} m before the mark it was still doing ${Math.round(inKmh!)} km/h. With the full brake it needs ${needs(brakes)}.`, `from ${Math.round(inKmh!)} km/h begin ${needs(brakes / 2)} before the mark: that is half the brake.`) : said("Ran past the stop");
    }
    case "signal-at-danger": return said(`Signal${signal ? ` ${signal}` : ""} passed at danger, ${place}`, `At ${Math.round(kmh)} km/h. The train was stopped and put back before it.`, "a yellow signal says that the next one can be red. Brake at the yellow.");
    case "too-near": return said(`Too near the train ahead, ${place}`, `At sight you have to stand ${RULES.sightRoomM} m short of it.`, "at sight go no faster than you can stop in what you see.");
    case "early-departure": return said("Left before its time", "The doors were open, or the clock had not come to it.", "wait until the screen says to depart.");
    case "missed-confirm": return said(`Call not answered, ${place}`, `“${label}” stood on the screen for ${RULES.confirmWindowS} s.`, "press Enter as soon as it shows.");
    case "system-eb": return said(`Emergency brake, ${place}`, BRAKED[cause ?? ""] ?? "", ["confirm", "device", "ats"].includes(cause ?? "") ? "press Enter as soon as it asks." : "over the limit, brake at once: slowing down keeps the system off.");
    case "system-brake": return said(`${cause} braked, ${place}`, `At ${Math.round(kmh)} km/h, where ${over!.limitKmh} is allowed.`, over!.lower ? BRAKE_AS_TOLD : "slow down as soon as it sounds.");
    case "overspeed": {
      const { limitKmh, mostKmh, lower, power } = over!, most = Math.round(limitKmh + mostKmh);
      return said(`${span(Math.max(1, points))} over the ${limitKmh}, ${place}`, lower ? `The limit comes down to ${limitKmh} there, and you did ${most} km/h.` : `You reached ${most} km/h${power ? " with power still on" : ""}.`, lower ? BRAKE_AS_TOLD : power ? "shut off power before the limit, not at it: the train still gains." : "");
    }
    default: return said(reason);
  }
}

/** What is said of a station that is chosen: what cost most there, or that nothing did; and by the clock how it came and left. */
export function tellStation(station: number, card: Scorecard, it: Reckoning, brakes: number): { what: string; why: string; clocks: string } {
  const { arr, dep, stopErrorM, stopScore } = card.stations[station], main = it.losses.find((l) => l.station === station && l.points >= TOLD), { cell, from } = it.late[station], told = { arr, dep }[cell], s = told?.deltaS ?? 0;
  const { what, why, next } = main ? tellLoss(main, card, brakes) : Math.abs(s) <= RULES.punctualFullS ? said("In time") : said(`${upper(span(s))} ${s > 0 ? "late" : "early"}${from === station ? "" : `, most of it from ${card.stations[from].name}`}`);
  const clocks = [arr?.actualClock && `arrived ${arr.actualClock}`, dep?.actualClock && `left ${dep.actualClock}`].filter(Boolean).join(", "), keptS = told?.keptS ?? 0;
  return {
    what: `${what}.`, why: [why, next && `Next time: ${next}`].filter(Boolean).join(" "),
    clocks: [clocks && `${upper(clocks)}.`, main?.cause !== "stop" && stopErrorM != null && `Stopped ${offMark(stopErrorM)}${stopScore == null ? ", which is not scored: the line ends there" : ""}.`, keptS > 0 && `Signals kept it ${span(keptS)}, which costs nothing.`].filter(Boolean).join(" "),
  };
}

/** What a row of the list says to who hears it. */
export const heard = ({ clock, name, cells, lost }: Line): string => `${clock} ${name}. ${cells.filter((c) => c.text).map((c) => `${AXIS_LABEL[c.axis]}: ${c.says}`).join(". ") || "Nothing to tell"}.${lost >= TOLD ? ` ${lost.toFixed(1)} points lost.` : ""}`;
