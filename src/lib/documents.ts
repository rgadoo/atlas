/** Working out what an uploaded Markdown file is about. Plain functions, so the browser and tests can run them. */
export const DOC_KIND_LABEL = { note: "Note", evaluation: "Evaluation", decision: "Decision", reference: "Reference" } as const;
export type DocKind = keyof typeof DOC_KIND_LABEL;
export const DOC_KINDS = Object.keys(DOC_KIND_LABEL) as DocKind[];
export const MAX_DOC_CHARS = 400_000;
export const MAX_DOC_FILES = 200;

/**
 * The document a link inside an uploaded file points to. `files`: path → id.
 * The path as written comes first; if folders were lost on upload, a file name that only one document has.
 */
export function linkedDocument(from: string, href: string, files: Readonly<Record<string, string>>): string | undefined {
  let target: string;
  try {
    target = decodeURIComponent(href.split(/[?#]/)[0]!);
  } catch {
    return undefined;
  }
  if (!target || target.startsWith("/")) return undefined;
  const at = from.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") at.pop();
    else if (part !== "." && part !== "") at.push(part);
  }
  if (Object.hasOwn(files, at.join("/"))) return files[at.join("/")];
  const name = at.at(-1)?.toLowerCase();
  const hits = Object.keys(files).filter((p) => p.split("/").pop()!.toLowerCase() === name);
  return hits.length === 1 ? files[hits[0]!] : undefined;
}

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const base = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.(md|markdown|txt)$/i, "");

/** The first heading, or the file's name made readable. */
export function docTitle(path: string, body: string): string {
  const heading = body.match(/^\s{0,3}#{1,2}\s+(.+?)\s*#*\s*$/m)?.[1]?.replace(/[*_`]/g, "").trim();
  const name = base(path).replace(/[-_]+/g, " ").trim();
  return (heading || name.charAt(0).toUpperCase() + name.slice(1) || "Untitled").slice(0, 200);
}

/** The app a file is about: its file name first, then its first heading, then its folder. null = can't tell. */
export function matchDocument<T extends { code: string; name: string }>(path: string, body: string, apps: readonly T[]): { app: T; how: string } | null {
  const one = (test: (a: T) => boolean) => {
    const hits = apps.filter(test);
    return hits.length === 1 ? hits[0]! : null;
  };
  const exact = (s: string) => one((a) => words(a.code) === words(s)) ?? one((a) => words(a.name) === words(s));
  const byFile = exact(base(path));
  if (byFile) return { app: byFile, how: "file name" };
  const title = ` ${words(docTitle(path, body))} `;
  const named = apps.filter((a) => words(a.name).length > 2 && title.includes(` ${words(a.name)} `)).sort((a, b) => b.name.length - a.name.length);
  // "Billing Hub Reports" also contains "Billing Hub": the longest name wins, if it is the only one that long.
  if (named[0] && (named.length === 1 || named[0].name.length > named[1]!.name.length)) return { app: named[0], how: "title" };
  const bracket = body.slice(0, 500).match(/^\s{0,3}#.*\(([A-Za-z0-9_.-]{2,16})\)/m)?.[1];
  const byCode = bracket ? one((a) => a.code.toLowerCase() === bracket.toLowerCase()) : null;
  if (byCode) return { app: byCode, how: "title" };
  // "notes-order-center.md": the app's name is part of the file's.
  const inFile = apps.filter((a) => words(a.name).length > 2 && ` ${words(base(path))} `.includes(` ${words(a.name)} `)).sort((a, b) => b.name.length - a.name.length);
  if (inFile[0] && (inFile.length === 1 || inFile[0].name.length > inFile[1]!.name.length)) return { app: inFile[0], how: "file name" };
  for (const folder of path.split(/[\\/]/).slice(0, -1).reverse()) {
    const hit = exact(folder);
    if (hit) return { app: hit, how: "folder" };
  }
  return null;
}
