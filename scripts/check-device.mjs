/** Optional WebDriver smoke test on a trusted runner with an attached device. */
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const target = process.env.DEVICE;
const preview = new URL(process.env.DOCS_ORIGIN);
assert.match(preview.origin, /^https:\/\/[a-z0-9-]+\.vercel\.app$/);
const desktop = target === 'safari';
const android = target === 'android';
assert.ok(desktop || android || target === 'ios');
const driver = desktop ? 'http://127.0.0.1:4444' : 'http://127.0.0.1:4723';
if (!desktop)
  assert.ok(
    process.env.DEVICE_UDID,
    'Configure a physical device on the runner',
  );
const capabilities = desktop
  ? { browserName: 'safari' }
  : {
      platformName: android ? 'Android' : 'iOS',
      browserName: android ? 'Chrome' : 'Safari',
      'appium:automationName': android ? 'UiAutomator2' : 'XCUITest',
      'appium:udid': process.env.DEVICE_UDID,
      'appium:noReset': true,
    };
async function request(path, payload, method = 'POST') {
  const response = await fetch(driver + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90000),
  });
  const { value } = await response.json();
  assert.ok(
    response.ok && !value?.error,
    'WebDriver ' + (value?.error ?? response.status),
  );
  return value;
}
const { sessionId } = await request('/session', {
  capabilities: { alwaysMatch: capabilities },
});
const root = '/session/' + sessionId;
try {
  await request(root + '/url', {
    url: new URL('/examples/basic', preview.origin).href,
  });
  const evaluate = (script) =>
    request(root + '/execute/sync', { script, args: [] });
  const until = async (script) => {
    for (let i = 0; i < 60; i++) {
      if (await evaluate(script)) return;
      await delay(500);
    }
    throw Error('Timed out on ' + target + ' checking ' + script);
  };
  await until(
    "return document.querySelector('.mermaid > svg')?.getBoundingClientRect().width>0 && document.querySelector('.mermaid-container [role=status]')?.textContent.includes('loaded')",
  );
  const selector = '.mermaid-container [data-mermaid-control=toggleFullscreen]';
  const button = await evaluate(
    "return [...document.querySelectorAll('" +
      selector +
      "')].find(b=>b.offsetWidth>0)",
  );
  const id = button['element-6066-11e4-a52e-4f735466cecf'];
  await request(root + '/element/' + id + '/click', {});
  await until(
    "return !!(document.fullscreenElement || document.querySelector('.mermaid-container[role=dialog], .mermaid-container.fullscreen'))",
  );
  console.log('PASS', target, 'render and fullscreen');
} finally {
  await request(root, undefined, 'DELETE');
}
