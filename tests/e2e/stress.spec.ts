import { expect, test } from '@playwright/test';

test('100 SPA transitions release old diagrams and event listeners', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const cdp = await context.newCDPSession(page);
  const sample = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    return { usedSize, ...(await cdp.send('Memory.getDOMCounters')) };
  };
  await page.goto('/examples/basic');
  await page.locator('.mermaid > svg').first().waitFor();
  const origin = await page.evaluate(() => performance.timeOrigin);
  const samples = [];
  for (let n = 0; n < 5; n++) {
    await page.evaluate(async () => {
      for (let i = 0; i < 20; i++) {
        const route = i % 2 ? '/examples/basic' : '/examples/advanced';
        const previous = document.querySelector('.mermaid-container');
        document
          .querySelector<HTMLAnchorElement>(
            '.VPSidebar a[href="' + route + '"]',
          )!
          .click();
        const start = performance.now();
        while (
          location.pathname !== route ||
          previous?.isConnected ||
          !document.querySelector('.mermaid-container .mermaid > svg') ||
          !document
            .querySelector('.mermaid-container [role=status]')
            ?.textContent?.includes('loaded')
        ) {
          if (performance.now() - start > 8000)
            throw Error('Navigation stalled at ' + route);
          await new Promise((r) => setTimeout(r, 25));
        }
      }
    });
    samples.push(await sample());
  }
  console.log('After GC every 20 transitions', samples);
  const last = samples[samples.length - 1];
  expect(last.usedSize - samples[0].usedSize).toBeLessThan(16 * 1024 * 1024);
  expect(last.jsEventListeners - samples[0].jsEventListeners).toBeLessThan(200);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
});

test('500 lazy blocks stay bounded and a distant block still renders', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() => {
    const list = document.createElement('section');
    list.id = 'long';
    for (let i = 0; i < 500; i++) {
      const pre = document.createElement('pre');
      pre.style.minHeight = '400px';
      pre.className = 'language-mermaid';
      pre.textContent = 'flowchart LR; A[Item' + i + ']-->B';
      list.append(pre);
    }
    document.querySelector('.VPHome')!.prepend(list);
  });
  const list = page.locator('#long');
  await expect(list.locator('.mermaid > svg').first()).toBeVisible();
  await expect
    .poll(() => list.locator('pre[data-mermaid-processed]').count())
    .toBeGreaterThan(490);
  await list
    .locator('pre')
    .last()
    .evaluate((el) => el.scrollIntoView());
  await expect(
    list.locator('.mermaid > svg').filter({ hasText: 'Item499' }),
  ).toBeVisible();
  expect(await list.locator('.mermaid-container').count()).toBeLessThan(15);
});

for (const count of [100, 500, 1000]) {
  test(count + ' nodes render in an isolated graph', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await page.evaluate((count) => {
      const pre = document.createElement('pre');
      pre.className = 'language-mermaid';
      pre.textContent =
        'graph TB\n' +
        Array.from(
          { length: count },
          (_, index) => 'N' + index + '[Node ' + index + ']',
        ).join('\n');
      const root = document.createElement('section');
      root.id = 'large';
      root.append(pre);
      document.querySelector('.VPHome')!.prepend(root);
    }, count);
    await expect(page.locator('#large [role=status]')).toContainText(
      'Diagram loaded',
      { timeout: 70000 },
    );
    await expect(page.locator('#large .mermaid > svg .node')).toHaveCount(
      count,
    );
  });
}
