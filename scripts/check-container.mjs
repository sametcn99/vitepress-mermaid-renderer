/** Test clean URLs directly against the built Docker image. */
import assert from 'node:assert/strict';

const origin = new URL(process.argv[2]);
assert.equal(origin.hostname, '127.0.0.1');
const sitemap = await fetch(new URL('/sitemap.xml', origin));
assert.equal(sitemap.status, 200);
const routes = new Set(
  Array.from(
    (await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g),
    ([, url]) => new URL(url).pathname,
  ),
);
assert.ok(routes.size >= 30);
for (const route of routes) {
  const target = new URL(route, origin);
  assert.equal(target.origin, origin.origin);
  const page = await fetch(target, { redirect: 'error' });
  assert.equal(page.status, 200, route);
  assert.match(page.headers.get('content-type') || '', /^text\/html/, route);
  const html = await page.text();
  assert.doesNotMatch(html, /<title>404/i, route);
  assert.match(html, /id="app"/, route);
}
console.log('Docker HTML routes', routes.size);
