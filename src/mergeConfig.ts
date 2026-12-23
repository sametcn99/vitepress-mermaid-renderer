import type { MermaidConfig as EngineConfig } from 'mermaid';

// Mermaid 13 removed these options from its types. Existing configurations
// can still be shared with sites using Mermaid 11 and 12.
export type MermaidConfig = EngineConfig & {
  htmlLabels?: boolean;
  flowchart?: EngineConfig['flowchart'] & { htmlLabels?: boolean };
};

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
