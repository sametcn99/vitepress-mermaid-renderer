import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

/** Wait for the actual diagram, not a toolbar icon or an error SVG. */
async function basic(page: Page) {
  await page.goto('/examples/basic');
  await expect(page.locator('.mermaid > svg').first()).toBeVisible({
    timeout: 15000,
  });
}

test('HTML labels survive PNG and JPEG export, SVG stays available', async ({
  page,
}) => {
  await basic(page);
  const first = page.locator('.mermaid-container').first();
  const before = await first.locator('.mermaid > svg').innerHTML();
  for (const format of ['png', 'jpg', 'svg']) {
    await page.evaluate((downloadFormat) => {
      document.dispatchEvent(
        new CustomEvent('vitepress-mermaid:toolbar-updated', {
          detail: { desktop: { download: 'enabled' }, downloadFormat },
        }),
      );
    }, format);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 9000 }),
      first
        .locator('.desktop-controls [data-mermaid-control=download]')
        .click(),
    ]);
    expect(download.suggestedFilename()).toBe('diagram.' + format);
    const bytes = await readFile(await download.path());
    if (format === 'svg') {
      expect(bytes.toString()).toContain('Start');
    } else {
      expect(bytes.subarray(0, 2).toString('hex')).toEqual(
        format === 'png' ? '8950' : 'ffd8',
      );
      const ink = await page.evaluate(
        async (url) => {
          const img = new Image();
          img.src = url;
          await img.decode();
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return ctx
            .getImageData(0, 0, canvas.width, canvas.height)
            .data.some((c, i) => i % 4 !== 3 && c < 200);
        },
        'data:image/' +
          (format === 'png' ? 'png' : 'jpeg') +
          ';base64,' +
          bytes.toString('base64'),
      );
      expect(ink).toBe(true);
    }
    await expect(first.locator('.diagram-error')).toHaveCount(0);
    expect(await first.locator('.mermaid > svg').innerHTML()).toBe(before);
  }
});

test('a late code block does not orphan pending offscreen diagrams', async ({
  page,
}) => {
  await basic(page);
  const last = page.locator('.language-mermaid').last();
  await expect(last.locator('pre[data-mermaid-processed]')).toHaveCount(1);
  await page.evaluate(() => {
    const block = document.createElement('pre');
    block.className = 'language-mermaid';
    block.textContent = 'flowchart LR\n New-->Node';
    document.querySelector('.vp-doc')!.prepend(block);
  });
  await expect(
    page.locator('.vp-doc > .mermaid-wrapper .mermaid > svg').first(),
  ).toBeVisible();
  await last.scrollIntoViewIfNeeded();
  await expect(last.locator('.mermaid > svg')).toBeVisible();
});

test('unique toolbar IDs, zoom bounds, synchronous wheel handling and modal focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1900 });
  await basic(page);
  const group = page.locator('.mermaid-container').first();
  const wrapper = group.locator('.diagram-wrapper');
  await expect(page.locator('.mermaid > svg').nth(1)).toBeVisible();
  const ids = await page
    .locator('.toolbar-items')
    .evaluateAll((nodes) => nodes.map((n) => n.id));
  expect(new Set(ids).size).toBe(ids.length);
  expect(
    await wrapper.evaluate((el) =>
      [false, true].map((ctrlKey) =>
        el.dispatchEvent(
          new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            ctrlKey,
            deltaY: -1,
          }),
        ),
      ),
    ),
  ).toEqual([true, false]);
  await page.evaluate(() => {
    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:toolbar-updated', {
        detail: { fullscreenMode: 'dialog' },
      }),
    );
    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:navigation-updated', {
        detail: { minScale: 0.5, maxScale: 2, zoomStep: 1.5 },
      }),
    );
  });
  for (const [key, expected] of [
    ['zoomIn', '200%'],
    ['zoomOut', '50%'],
  ]) {
    await group
      .locator('.desktop-controls [data-mermaid-control=' + key + ']')
      .evaluate((button) => {
        for (let n = 0; n < 20; n++) (button as HTMLElement).click();
      });
    await expect(group.locator('.desktop-controls .zoom-level')).toHaveText(
      expected,
    );
  }
  const toggle = group.locator(
    '.desktop-controls [data-mermaid-control=toggleFullscreen]',
  );
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(wrapper).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(toggle).toBeFocused();
});

test('SPA links release detached roots and preserve listener counts', async ({
  page,
}) => {
  test.slow();
  await page.addInitScript(() => {
    const counts: Record<string, number> = {};
    Object.assign(window, { listenerCounts: counts });
    for (const key of ['addEventListener', 'removeEventListener'] as const) {
      const original = document[key].bind(document);
      document[key] = ((type: string, fn: EventListener, options?: boolean) => {
        if (type.startsWith('vitepress-mermaid:'))
          counts[type] =
            (counts[type] ?? 0) + (key === 'addEventListener' ? 1 : -1);
        return original(type, fn, options);
      }) as typeof original;
    }
  });
  await basic(page);
  const start = await page.evaluate(() => performance.timeOrigin);
  for (let n = 0; n < 20; n++) {
    const route = n % 2 ? '/examples/basic' : '/examples/advanced';
    await page
      .locator('.VPSidebar a[href="' + route + '"]')
      .first()
      .click();
    await page.waitForURL('**' + route);
    await expect(page.locator('.mermaid > svg').first()).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const counts = (
            window as unknown as { listenerCounts: Record<string, number> }
          ).listenerCounts;
          const size = document.querySelectorAll('.mermaid-container').length;
          return [
            counts['vitepress-mermaid:config-updated'] - 2 * size,
            counts['vitepress-mermaid:toolbar-updated'] - size,
          ];
        }),
      )
      .toEqual([0, 0]);
  }
  expect(await page.evaluate(() => performance.timeOrigin)).toEqual(start);
});

test('renderer styles do not restyle host controls', async ({ page }) => {
  await basic(page);
  expect(
    await page.evaluate(() => {
      const el = document.createElement('div');
      el.className = 'controls';
      document.body.appendChild(el);
      return getComputedStyle(el).position;
    }),
  ).toBe('static');
});

test('theme change preserves zoom and raster failure offers SVG', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await basic(page);
  const first = page.locator('.mermaid-container').first();
  const svg = first.locator('.mermaid > svg');
  const original = await svg.getAttribute('id');
  await first
    .locator('.desktop-controls [data-mermaid-control=zoomIn]')
    .click();
  await expect(first.locator('.desktop-controls .zoom-level')).toHaveText(
    '120%',
  );
  await page.locator('button.VPSwitchAppearance:visible').first().click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(svg).not.toHaveAttribute('id', original!);
  await expect(svg).toBeVisible();
  await expect(first.locator('[role=status]')).toContainText(/loaded/i);
  await expect(first.locator('.desktop-controls .zoom-level')).toHaveText(
    '120%',
  );
  const button = first.locator(
    '.desktop-controls [data-mermaid-control=download]',
  );
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:toolbar-updated', {
        detail: { desktop: { download: 'enabled' }, downloadFormat: 'png' },
      }),
    ),
  );
  const [png] = await Promise.all([
    page.waitForEvent('download'),
    button.click(),
  ]);
  expect(
    (await readFile(await png.path())).subarray(0, 2).toString('hex'),
  ).toBe('8950');
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = (callback) => callback(null);
  });
  await button.click();
  const fallback = first.getByRole('button', { name: 'SVG', exact: true });
  await expect(fallback).toBeVisible();
  const [vector] = await Promise.all([
    page.waitForEvent('download'),
    fallback.click(),
  ]);
  expect(vector.suggestedFilename()).toBe('diagram.svg');
  await expect(first.locator('.diagram-error')).toHaveCount(0);
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:static-mode-updated', {
        detail: true,
      }),
    ),
  );
  await expect(first.locator('.desktop-controls')).toHaveCount(0);
  await expect(svg).toBeVisible();
});

test('C4 and GitGraph fit after resize and theme changes', async ({ page }) => {
  const markdown = await readFile('test-project/examples/advanced.md', 'utf8');
  const sources = Array.from(
    markdown.matchAll(/```mermaid\s+((?:C4Context|gitGraph)[\s\S]*?)```/gi),
    (match) => match[1],
  );
  expect(sources).toHaveLength(2);
  await page.setViewportSize({ width: 1280, height: 1800 });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(
    await page.evaluate(
      () =>
        performance
          .getEntriesByType('resource')
          .filter((r) => r.name.includes('/mermaid.core.')).length,
    ),
  ).toBe(0);
  await page.evaluate((blocks) => {
    for (const code of blocks) {
      const pre = document.createElement('pre');
      pre.className = 'language-mermaid';
      pre.textContent = code;
      document.querySelector('.VPHome')!.prepend(pre);
    }
  }, sources);
  const checkFit = async () => {
    for (const kind of ['c4', 'gitgraph']) {
      const svg = page.locator('.mermaid-' + kind + ' > svg');
      await expect(svg).toBeVisible();
      await expect
        .poll(() =>
          svg.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            const parent = el
              .closest('.diagram-wrapper')!
              .getBoundingClientRect();
            return Math.round(
              Math.max(
                Math.abs(rect.x + rect.width / 2 - parent.x - parent.width / 2),
                Math.abs(
                  rect.y + rect.height / 2 - parent.y - parent.height / 2,
                ),
                rect.width - parent.width,
                rect.height - parent.height,
              ),
            );
          }),
        )
        .toBeLessThanOrEqual(4);
    }
  };
  await checkFit();
  const first = page.locator('.mermaid-c4 > svg');
  const id = await first.getAttribute('id');
  await page.locator('button.VPSwitchAppearance:visible').first().click();
  await expect(first).not.toHaveAttribute('id', id!);
  await checkFit();
  await page.setViewportSize({ width: 390, height: 1500 });
  await checkFit();
});
