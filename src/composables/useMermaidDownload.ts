/**
 * @module useMermaidDownload
 *
 * Vue 3 composable that handles downloading a rendered Mermaid diagram
 * as SVG, PNG, or JPEG.
 *
 * Extracted from `MermaidDiagram.vue` to reduce component complexity
 * and improve testability.
 *
 * @example
 * ```ts
 * const { handleDownload } = useMermaidDownload({ diagramId });
 * handleDownload('svg');
 * ```
 */
import { type DownloadFormat } from '../toolbar.js';

/**
 * Strips potentially dangerous elements and event-handler attributes from
 * a cloned SVG before it is serialised for download. This prevents scripts,
 * iframes, and other embedded content from being saved to the user's disk
 * when the diagram was rendered with `securityLevel: 'loose'`.
 *
 * @param svg - The cloned SVG element to sanitise (mutated in place).
 */
const sanitiseSvgForExport = (svg: SVGElement): void => {
  // Remove dangerous elements entirely
  const dangerousSelectors =
    'script, iframe, object, embed, link[rel="stylesheet"]';
  svg.querySelectorAll(dangerousSelectors).forEach((el) => el.remove());

  // Strip event-handler attributes (onclick, onload, onerror, etc.)
  [svg, ...Array.from(svg.querySelectorAll('*'))].forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      if (attr.name.toLowerCase().startsWith('on') && attr.name.length > 2) {
        el.removeAttribute(attr.name);
      }
    });
  });
};

/**
 * Options accepted by the {@link useMermaidDownload} composable.
 */
export interface UseMermaidDownloadOptions {
  /** Reactive reference to the diagram container's DOM id. */
  diagramId: string;
  rasterSource?: () => Promise<SVGElement>;
  onError?: () => void;
}

const mime = 'image/svg+xml;charset=utf-8';

/** Limit both the canvas area and the image decoder's intrinsic dimensions. */
export function exportSize(width: number, height: number) {
  if (!(width > 0 && height > 0 && Number.isFinite(width * height))) {
    throw new Error('Invalid diagram dimensions');
  }
  const factor = Math.min(
    1,
    8192 / width,
    8192 / height,
    Math.sqrt(16_000_000 / (width * height)),
  );
  return {
    width: Math.max(1, Math.floor(width * factor)),
    height: Math.max(1, Math.floor(height * factor)),
  };
}

/** Decode a standalone SVG before drawing it on a bounded white canvas. */
async function rasterize(
  svg: SVGElement,
  format: 'png' | 'jpg',
  original: SVGSVGElement,
): Promise<Blob> {
  const viewBox = svg
    .getAttribute('viewBox')
    ?.trim()
    .split(/[ ,]+/)
    .map(Number);
  const rect = original.getBoundingClientRect();
  const { width, height } = exportSize(
    viewBox?.[2] ?? rect.width,
    viewBox?.[3] ?? rect.height,
  );
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.style.width = width + 'px';
  svg.style.height = height + 'px';
  svg.style.maxWidth = 'none';
  const image = new Image();
  const xml = new XMLSerializer().serializeToString(svg);
  // Some renderers keep foreignObject even with htmlLabels off. Chromium
  // taints a canvas drawn from a blob URL containing these elements.
  const inline = !!svg.querySelector('foreignObject');
  const url = inline
    ? 'data:' + mime + ',' + encodeURIComponent(xml)
    : URL.createObjectURL(new Blob([xml], { type: mime }));
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error('Image encoding failed')),
        format === 'png' ? 'image/png' : 'image/jpeg',
      ),
    );
  } finally {
    if (!inline) URL.revokeObjectURL(url);
  }
}

/** Export a clone, leaving the on-screen SVG and its current zoom untouched. */
export function useMermaidDownload(options: UseMermaidDownloadOptions) {
  const handleDownload = async (format: DownloadFormat): Promise<void> => {
    const original = document
      .getElementById(options.diagramId)
      ?.querySelector('svg');
    if (!original) {
      console.error('SVG element not found for download');
      options.onError?.();
      return;
    }
    try {
      const svg =
        format !== 'svg' &&
        original.querySelector('foreignObject') &&
        options.rasterSource
          ? await options.rasterSource()
          : (original.cloneNode(true) as SVGElement);
      sanitiseSvgForExport(svg);
      const blob =
        format === 'svg'
          ? new Blob([new XMLSerializer().serializeToString(svg)], {
              type: mime,
            })
          : await rasterize(svg, format, original);
      const link = document.createElement('a');
      link.download = 'diagram.' + format;
      link.href = URL.createObjectURL(blob);
      try {
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        URL.revokeObjectURL(link.href);
      }
    } catch (error) {
      console.error('Diagram export failed', error);
      options.onError?.();
    }
  };
  return { handleDownload };
}
