/** A content file that is not there, as against one that is wrong. */
export class MissingFile extends Error {}

export async function fetchJson<T>(url: string): Promise<T> {
  const resp = await fetch(url);
  // Vite answers a missing file with index.html and a 200, not a 404.
  if (resp.status === 404 || (resp.ok && resp.headers.get("content-type")?.includes("html"))) throw new MissingFile(`${url} is not there`);
  if (!resp.ok) throw new Error(`${url} → HTTP ${resp.status}`);
  return resp.json();
}
