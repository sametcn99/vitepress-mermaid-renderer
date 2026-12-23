import { expect, test, type Locator, type Page } from '@playwright/test';
type AxeStatic = typeof import('axe-core');

async function settle(first: Locator) {
  await expect(first.locator('[role=status]')).toHaveText('Diagram loaded');
  await first.evaluate(async (el) => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    // VitePress also transitions the text color of HTML edge labels.
    const animations = el
      .getAnimations({ subtree: true })
      .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.allSettled(animations.map((a) => a.finished));
  });
}

async function basic(page: Page) {
  await page.goto('/examples/basic');
  const container = page.locator('.mermaid-container').first();
  await settle(container);
  return container;
}

test('WCAG checks cover the renderer, its toolbar and dialog in both color schemes', async ({
  page,
}) => {
  const first = await basic(page);
  await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
  for (const dark of [false, true]) {
    if (
      (await page
        .locator('html')
        .evaluate((el) => el.classList.contains('dark'))) !== dark
    ) {
      const old = await first.locator('.mermaid > svg').getAttribute('id');
      await page.locator('.VPSwitchAppearance:visible').first().click();
      await expect(first.locator('.mermaid > svg')).not.toHaveAttribute(
        'id',
        old!,
      );
      await settle(first);
    }
    await page.evaluate(() =>
      document.dispatchEvent(
        new CustomEvent('vitepress-mermaid:toolbar-updated', {
          detail: { fullscreenMode: 'dialog' },
        }),
      ),
    );
    await expect(first.locator('[role=status]')).toContainText(
      'Diagram loaded',
    );
    for (const dialog of [false, true]) {
      if (dialog) {
        await first
          .locator('.desktop-controls [data-mermaid-control=toggleFullscreen]')
          .click();
        await expect(first).toHaveAttribute('role', 'dialog');
      }
      await settle(first);
      const problems = await first.evaluate(async (el) => {
        const axe = (window as unknown as { axe: AxeStatic }).axe;
        const result = await axe.run(el, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
        });
        return result.violations.map((v) => [
          v.id,
          v.nodes.map((n) => [n.target, n.failureSummary]),
        ]);
      });
      expect.soft(problems, JSON.stringify({ dark, dialog })).toEqual([]);
      if (dialog) await page.keyboard.press('Escape');
    }
  }
});

test('zoom and reset reproduce the same pixels under reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const first = await basic(page);
  const viewport = first.locator('.diagram-wrapper');
  const shot = async () => {
    await page.mouse.move(0, 0);
    await settle(first);
    return viewport.screenshot({
      animations: 'disabled',
      // Keep the host's antialiased code-fence corners and button hover
      // states out of the comparison. All diagram pixels must match.
      style:
        '.vp-doc .language-mermaid {border-radius:0!important} .mermaid-container .desktop-controls {visibility:hidden!important}',
    });
  };
  await viewport.evaluate((el) =>
    el.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  const before = await shot();
  await first
    .locator('.desktop-controls [data-mermaid-control=zoomIn]')
    .click();
  await expect(first.locator('.desktop-controls .zoom-level')).toHaveText(
    '120%',
  );
  expect((await shot()).equals(before)).toBe(false);
  await first
    .locator('.desktop-controls [data-mermaid-control=resetView]')
    .click();
  await expect(first.locator('.desktop-controls .zoom-level')).toHaveText(
    '100%',
  );
  await expect.poll(async () => (await shot()).equals(before)).toBe(true);
});

for (const [width, height, dpr] of [
  [320, 640, 2],
  [390, 844, 3],
  [768, 1024, 2],
]) {
  test(
    'touch, rotation and scaling at ' + width + 'px / DPR ' + dpr,
    async ({ browser, baseURL }) => {
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height },
        deviceScaleFactor: dpr,
        isMobile: true,
        hasTouch: true,
      });
      try {
        const page = await context.newPage();
        const first = await basic(page);
        await first
          .locator('.mobile-controls [data-mermaid-control=zoomIn]')
          .tap();
        await expect(first.locator('.mobile-controls .zoom-level')).toHaveText(
          '120%',
        );
        await page.setViewportSize({ width: height, height: width });
        await expect(first.locator('.zoom-level:visible')).toHaveText('120%');
        await page.evaluate(() => {
          document.body.style.zoom = '125%';
        });
        await first.locator('[data-mermaid-control=resetView]:visible').tap();
        await expect(first.locator('.zoom-level:visible')).toHaveText('100%');
        await expect
          .poll(() =>
            first.evaluate((el) => {
              const a = el
                .querySelector('.diagram-wrapper')!
                .getBoundingClientRect();
              const b = el
                .querySelector('.mermaid-viewport')!
                .getBoundingClientRect();
              return (
                b.width > 0 &&
                b.height > 0 &&
                b.width <= a.width + 2 &&
                b.height <= a.height + 2
              );
            }),
          )
          .toBe(true);
      } finally {
        await context.close();
      }
    },
  );
}

test('hidden panels wait for layout, then render once without touching other fences', async ({
  page,
}) => {
  await basic(page);
  await page.evaluate(() => {
    const panel = document.createElement('section');
    panel.id = 'panels';
    panel.innerHTML =
      '<pre class="language-js">unrelated</pre><details><summary>Diagram</summary><pre class="language-mermaid">graph LR;A-->B</pre></details><div style="display:none"><pre><code class="mermaid">graph LR;C-->D</code></pre></div>';
    document.querySelector('.vp-doc')!.prepend(panel);
  });
  const panel = page.locator('#panels');
  await expect(panel.locator('pre[data-mermaid-processed]')).toHaveCount(2);
  await expect(panel.locator('.mermaid-container')).toHaveCount(0);
  await panel.locator('summary').click();
  await expect(panel.locator('details .mermaid > svg')).toBeVisible();
  await panel.evaluate((el) => {
    (el.lastElementChild as HTMLElement).style.display = 'block';
  });
  await panel.locator(':scope > div').evaluate((el) => el.scrollIntoView());
  await expect(panel.locator('.mermaid > svg')).toHaveCount(2);
  await expect(panel.locator('.language-js')).toHaveText('unrelated');
  await panel.locator('summary').click();
  await panel.locator('summary').click();
  await expect(panel.locator('.mermaid-container')).toHaveCount(2);
});

test('warm diagrams work offline with a throttled CPU', async ({
  page,
  context,
}) => {
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 3 });
  const first = await basic(page);
  await context.setOffline(true);
  await first
    .locator('.desktop-controls [data-mermaid-control=zoomIn]')
    .click();
  await expect(first.locator('.desktop-controls .zoom-level')).toHaveText(
    '120%',
  );
  const initial = await first.locator('.mermaid > svg').getAttribute('id');
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent('vitepress-mermaid:config-updated', {
        detail: { theme: 'forest' },
      }),
    ),
  );
  await expect(first.locator('.mermaid > svg')).not.toHaveAttribute(
    'id',
    initial!,
  );
  await expect(first.locator('[role=status]')).toHaveText('Diagram loaded');
});

test('the mobile example reserves layout before hydration and serves its icon', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const icon = await page.request.get('/favicon.svg');
  expect(icon.status()).toBe(200);
  expect(icon.headers()['content-type']).toContain('image/svg+xml');
  // Pause the application while measuring the actual server-rendered fence.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  const next = page.locator('#sequence-diagram');
  const gap = () =>
    next.evaluate(
      (el) =>
        el.getBoundingClientRect().top -
        document.querySelector('.language-mermaid')!.getBoundingClientRect()
          .top,
    );
  let before: number;
  try {
    await page.goto('/examples/basic', { waitUntil: 'commit' });
    await expect(next).toBeAttached();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.language-mermaid')!)
          .minHeight === '320px',
    );
    await page.evaluate(() => document.fonts.ready.then(() => true));
    before = await gap();
    await expect(page.locator('.mermaid-container')).toHaveCount(0);
  } finally {
    release();
  }
  await settle(page.locator('.mermaid-container').first());
  expect(Math.abs((await gap()) - before)).toBeLessThanOrEqual(1);
});
