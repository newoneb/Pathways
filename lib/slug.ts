// Written by the local worker (T000, pipeline proof).
export function slugify(input: string): string {
  const normalized = input.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  const lowercased = normalized.toLowerCase();
  const replaced = lowercased.replace(/[^a-z0-9]+/g, "-");
  const trimmed = replaced.replace(/^-+|-+$/g, "");
  return trimmed;
}
