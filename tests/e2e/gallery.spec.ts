import { expect, test } from '@playwright/test';

/** Exercise the live export buttons without saving 180 files in the test runner. */
test('all gallery diagrams support both themes, dialogs and three export formats', async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/examples/advanced');
  await page.locator('.mermaid > svg').first().waitFor();
  await page.evaluate(async () => {
    for (let y = 0; y <= document.body.scrollHeight; y += 550) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 95));
    }
    window.scrollTo(0, document.body.scrollHeight);
  });
  const groups = page.locator('.mermaid-container');
  await expect(groups).toHaveCount(30, { timeout: 30000 });
  for (const theme of ['forest', 'dark']) {
    const results = await page.evaluate(async (theme) => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>('.mermaid-container'),
      );
      const fire = (name: string, detail: unknown) =>
        document.dispatchEvent(
          new CustomEvent('vitepress-mermaid:' + name + '-updated', { detail }),
        );
      const wait = async (check: () => unknown, ms = 30000) => {
        const start = performance.now();
        while (!check()) {
          if (performance.now() - start > ms)
            throw Error('Timed out waiting for gallery');
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      };
      const rendered = () =>
        nodes.every(
          (node) =>
            node
              .querySelector('.mermaid')
              ?.getAttribute('style')
              ?.includes('opacity: 1') &&
            node.querySelector('.mermaid > svg') &&
            !node.querySelector('.mermaid-rendering'),
        );
      await wait(rendered);
      const old = nodes.map((node) => node.querySelector('.mermaid > svg'));
      fire('config', { theme });
      await wait(() => rendered() && old.every((el) => !el?.isConnected));
      const urls = new Map<string, Blob>();
      const saved = URL.createObjectURL;
      const click = HTMLAnchorElement.prototype.click;
      const captured: { value?: Blob } = {};
      URL.createObjectURL = function (blob) {
        const url = saved.call(URL, blob);
        if (blob instanceof Blob) urls.set(url, blob);
        return url;
      };
      HTMLAnchorElement.prototype.click = function () {
        captured.value = urls.get(this.href);
      };
      const failures: string[] = [];
      try {
        for (const downloadFormat of ['svg', 'png', 'jpg']) {
          fire('toolbar', {
            desktop: { download: 'enabled', toggleFullscreen: 'enabled' },
            fullscreenMode: 'dialog',
            downloadFormat,
          });
          await Promise.resolve();
          for (const [i, node] of nodes.entries()) {
            const key = [
              i + 1,
              node
                .querySelector('.mermaid')
                ?.getAttribute('aria-label')
                ?.split(': ')[1]
                ?.split('\n')[0],
              downloadFormat,
            ].join(' ');
            const svg = node.querySelector('.mermaid > svg');
            if (
              !svg ||
              !svg.getBoundingClientRect().width ||
              node.querySelector('.error-message')
            ) {
              failures.push(key + ' missing');
              continue;
            }
            if (downloadFormat === 'svg') {
              node
                .querySelector<HTMLButtonElement>(
                  '.desktop-controls [data-mermaid-control=toggleFullscreen]',
                )!
                .click();
              await Promise.resolve();
              if (node.getAttribute('role') !== 'dialog')
                failures.push(key + ' dialog');
              node.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
              );
              await Promise.resolve();
              if (node.getAttribute('role') === 'dialog')
                failures.push(key + ' close');
            }
            delete captured.value;
            urls.clear();
            node
              .querySelector<HTMLButtonElement>(
                '.desktop-controls [data-mermaid-control=download]',
              )!
              .click();
            await Promise.resolve();
            await wait(
              () => captured.value || node.querySelector('.diagram-error'),
              9000,
            );
            const data = captured.value as Blob | undefined;
            if (!data) {
              failures.push(key + ' fallback');
              node
                .querySelector<HTMLButtonElement>(
                  '.diagram-error button:last-child',
                )
                ?.click();
              continue;
            }
            const bytes = new Uint8Array(await data.arrayBuffer());
            if (
              bytes.length < 100 ||
              bytes[0] !==
                ({ svg: 60, png: 137, jpg: 255 } as Record<string, number>)[
                  downloadFormat
                ]
            )
              failures.push(key + ' invalid');
            if (downloadFormat !== 'svg') {
              const bitmap = await createImageBitmap(data);
              const canvas = document.createElement('canvas');
              canvas.width = 128;
              canvas.height = 128;
              const ctx = canvas.getContext('2d')!;
              ctx.drawImage(bitmap, 0, 0, 128, 128);
              bitmap.close();
              if (
                !ctx
                  .getImageData(0, 0, 128, 128)
                  .data.some((v, index) => index % 4 !== 3 && v < 248)
              )
                failures.push(key + ' blank');
            }
          }
        }
      } finally {
        URL.createObjectURL = saved;
        HTMLAnchorElement.prototype.click = click;
      }
      return failures;
    }, theme);
    console.log('Gallery', theme, results);
    expect.soft(results).toEqual([]);
  }
});
