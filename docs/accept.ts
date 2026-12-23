/**
 * Only serve Markdown on explicit opt-in. Prefer HTML on ties and use
 * the most specific matching media range for the HTML quality.
 */
export function wantsMarkdown(accept: string | null): boolean {
  const weights = new Map<string, number>();
  for (const part of accept?.toLowerCase().split(',') ?? []) {
    const [type, ...params] = part.split(';').map((value) => value.trim());
    const q = params
      .find((p) => /^q\s*=/.test(p))
      ?.split('=')[1]
      ?.trim();
    const weight = q === undefined ? 1 : Number(q);
    weights.set(
      type,
      Number.isFinite(weight) && weight >= 0 && weight <= 1 ? weight : 0,
    );
  }
  const html =
    weights.get('text/html') ??
    weights.get('text/*') ??
    weights.get('*/*') ??
    0;
  return (weights.get('text/markdown') ?? 0) > html;
}
