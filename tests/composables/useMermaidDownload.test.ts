import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMermaidDownload } from '../../src/composables/useMermaidDownload';

describe('diagram downloads', () => {
  const diagramId = 'export-target';
  const onError = vi.fn();
  const decode = vi.fn();
  const clicked = vi.fn();
  const revoked = vi.fn();
  const drawImage = vi.fn();
  const urls: Blob[] = [];
  beforeEach(() => {
    vi.clearAllMocks();
    urls.length = 0;
    document.body.innerHTML =
      '<div id="export-target"><svg viewBox="0 0 10000 10000"><text>Label</text></svg></div>';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'Image',
      class {
        decode = decode;
      },
    );
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      (blob) => 'blob:local-' + urls.push(blob as Blob),
    );
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoked);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(clicked);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
    } as unknown as CanvasRenderingContext2D);
  });
  it.each(['png', 'jpg'] as const)(
    'awaits %s encoding and releases both URLs',
    async (format) => {
      let finish: BlobCallback | undefined;
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
        (callback) => {
          finish = callback;
        },
      );
      const pending = useMermaidDownload({ diagramId, onError }).handleDownload(
        format,
      );
      await vi.waitFor(() => expect(finish).toBeDefined());
      expect(clicked).not.toHaveBeenCalled();
      expect(revoked).not.toHaveBeenCalled();
      expect(drawImage).toHaveBeenCalledWith(
        expect.anything(),
        0,
        0,
        4000,
        4000,
      );
      finish!(new Blob(['data']));
      await pending;
      expect(clicked).toHaveBeenCalledOnce();
      expect(revoked.mock.calls).toEqual([['blob:local-1'], ['blob:local-2']]);
      expect(onError).not.toHaveBeenCalled();
      expect(document.querySelector('a')).toBeNull();
    },
  );
  it.each(['decode', 'encode', 'canvas'])(
    'releases the temporary SVG on %s failure',
    async (cause) => {
      if (cause === 'decode')
        decode.mockRejectedValueOnce(new Error('bad image'));
      if (cause === 'canvas')
        vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValueOnce(
          null,
        );
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) =>
        cb(null),
      );
      await useMermaidDownload({ diagramId, onError }).handleDownload('png');
      expect(clicked).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledOnce();
      expect(revoked).toHaveBeenCalledWith('blob:local-1');
    },
  );
  it('does not touch the visible SVG during export', async () => {
    const svg = document.querySelector('svg')!;
    svg.setAttribute('onclick', 'noop()');
    await useMermaidDownload({ diagramId, onError }).handleDownload('svg');
    expect(svg.hasAttribute('onclick')).toBe(true);
    const text = await urls[0].text();
    expect(text).not.toContain('onclick');
    expect(text).toContain('Label');
  });
  it('decodes retained HTML from a data URL and revokes only the download', async () => {
    document.querySelector('svg')!.innerHTML =
      '<foreignObject><div>İşlem #1</div></foreignObject>';
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) =>
      cb(new Blob(['png'])),
    );
    await useMermaidDownload({ diagramId, onError }).handleDownload('png');
    expect(drawImage.mock.calls[0][0].src).toContain(
      'data:image/svg+xml;charset=utf-8,',
    );
    expect(decodeURIComponent(drawImage.mock.calls[0][0].src)).toContain(
      'İşlem #1',
    );
    expect(revoked.mock.calls).toEqual([['blob:local-1']]);
    expect(onError).not.toHaveBeenCalled();
  });
  it('reports a detached diagram', async () => {
    await useMermaidDownload({ diagramId: 'absent', onError }).handleDownload(
      'jpg',
    );
    expect(onError).toHaveBeenCalledOnce();
    expect(urls).toHaveLength(0);
  });
});
