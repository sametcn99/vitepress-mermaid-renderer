import { describe, expect, it } from 'vitest';
import { wantsMarkdown } from '../docs/accept';
import { exportSize } from '../src/composables/useMermaidDownload';
import { mergeConfig } from '../src/mergeConfig';
import { useMermaidNavigation } from '../src/composables/useMermaidNavigation';

describe('renderer maintenance', () => {
  it.each([
    [null, false],
    ['*/*', false],
    ['text/markdown', true],
    ['text/html, text/markdown;q=0', false],
    ['text/markdown;q=0.2,text/html;q=0.6', false],
    ['text/markdown;q=1,text/html;q=0.5', true],
    ['text/markdown, */*', false],
    ['TEXT/MARKDOWN; charset=utf-8', true],
    ['text/markdown;q=2', false],
  ] as const)('negotiates %s', (accept, expected) =>
    expect(wantsMarkdown(accept)).toBe(expected),
  );

  it('preserves nested defaults', () => {
    expect(
      mergeConfig(
        { flowchart: { useMaxWidth: false } },
        { flowchart: { htmlLabels: false } },
      ).flowchart,
    ).toEqual({ useMaxWidth: false, htmlLabels: false });
  });
  it('limits the raster surface without stretching a large diagram', () => {
    expect(exportSize(100, 50)).toEqual({ width: 100, height: 50 });
    expect(exportSize(10000, 10000)).toEqual({ width: 4000, height: 4000 });
    expect(exportSize(100000, 100).width).toBe(8192);
    expect(() => exportSize(0, 10)).toThrow();
  });
  it('keeps repeated toolbar steps inside the gesture range', () => {
    const nav = useMermaidNavigation();
    for (let i = 0; i < 100; i++) nav.zoomIn();
    expect(nav.scale.value).toBe(10);
    for (let i = 0; i < 100; i++) nav.zoomOut();
    expect(nav.scale.value).toBe(0.2);
  });
});
