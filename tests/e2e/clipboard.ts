import type { BrowserContext } from '@playwright/test';

/** Chromium supports permission grants. Other engines use an isolated clipboard adapter. */
export async function setupClipboard(context: BrowserContext) {
  if (context.browser()?.browserType().name() === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    return;
  }
  await context.addInitScript(() => {
    let text = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          text = value;
        },
        readText: async () => text,
      },
    });
  });
}
