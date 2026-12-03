export function slugify(input: string): string {
  const normalized = input.normalize("NFKD").replace(/[\u0300-\u036F]/g, "");
  const lowercased = normalized.toLowerCase();
  const replaced = lowercased.replace(/[^a-z0-9]+/g, "-");
  const trimmed = replaced.replace(/^-+|-+$/g, "");
  return trimmed;
}
