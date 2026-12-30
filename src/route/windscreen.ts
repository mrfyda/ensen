// WINDSCREEN — what is seen ahead from the cab: the film of the line, or the built world.
//
// The one asked for comes up once it is ready to be seen, and until then the other stays.
// It is a change of view and of nothing else: this module is told what is ready, and has no
// way to say anything to the drive.

export type Sight = "film" | "world";

export interface Windscreen {
  readonly shows: Sight;
  /** The one asked for, while it is made ready. */
  readonly coming: Sight | null;
  /** Asks for the other one. Asked again before it has come, the Player keeps the one there is. */
  ask(): void;
  /** Gives up on the one asked for. */
  stay(): void;
  /**
   * Once a frame: whether each could be shown where the train is, or null for a place that no film shows.
   * Returns what has changed: the one now shown, or that the film is over.
   */
  look(film: boolean | null, world: boolean): Sight | "over" | null;
}

export function createWindscreen(opensOn: Sight): Windscreen {
  let shows = opensOn, coming: Sight | null = null;
  return {
    get shows() { return shows; },
    get coming() { return coming; },
    ask() { coming = coming ? null : shows === "film" ? "world" : "film"; },
    stay() { coming = null; },
    look(film, world) {
      if (film === null && (shows === "film" || coming === "film")) { shows = "world"; coming = null; return "over"; }
      if (!coming || !(coming === "film" ? film : world)) return null;
      shows = coming; coming = null;
      return shows;
    },
  };
}

// ── What is said of it ─────────────────────────────────────────────────────
export const CALLED: Record<Sight, string> = { film: "film", world: "built world" };
/** What a Player has to know of a view that the drive did not open on. */
export const CAUTION: Record<Sight, string> = {
  film: "It is a view only. Its signals and trains do not count. Go by the signal, the times and the distances on this screen.",
  world: "The sky and the look of everything beside the line are assumed: I says more.",
};
/** While it is made ready. */
export const COMING: Record<Sight, string> = { film: "Finding the place in the film…", world: "Making the built world…" };
