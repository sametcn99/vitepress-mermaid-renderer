import type { MermaidConfig } from 'mermaid';

/** Merge plain config objects. Preserve callback values and replace arrays. */
export function mergeConfig(
  base: MermaidConfig,
  updates: MermaidConfig,
): MermaidConfig {
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(updates)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
    const previous = result[key];
    const plain = (v: unknown): v is MermaidConfig =>
      !!v &&
      typeof v === 'object' &&
      Object.getPrototypeOf(v) === Object.prototype;
    result[key] =
      plain(previous) && plain(value) ? mergeConfig(previous, value) : value;
  }
  return result;
}
