// VERSION — which version of the game this is: the commit it was built from, by its day.

export interface Version {
  /** The commit's own day, YYYY-MM-DD, and its whole hash. */
  day: string;
  commit: string;
  /** Files that git knows had been changed since. */
  changed: boolean;
}

/** Put in by the build (vite.config.ts): null where there was no git to ask. The dev server has none. */
declare const __VERSION__: Version | null;
export const BUILT: Version | null | undefined = typeof __VERSION__ === "undefined" ? undefined : __VERSION__;

/** How About says it; nothing where it is not known. */
export function versionLine(version: Version | null | undefined): string {
  if (version === undefined) return "Development version";
  if (!version) return "";
  const { day, commit, changed } = version;
  return `Version ${day.replaceAll("-", ".")} (<a href="https://github.com/mrfyda/ensen/commit/${commit}" rel="external noopener" target="_blank">${commit.slice(0, 7)}</a>${changed ? ", with changes" : ""})`;
}
