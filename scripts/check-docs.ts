/** Verify generated clean URLs and run the real Markdown middleware locally. */
import assert from 'node:assert/strict';
import middleware from '../docs/middleware';
import config from '../docs/vercel.json';

const root = 'docs/.vitepress/dist';
const deployment = process.env.DOCS_ORIGIN;
const xml = deployment
  ? await (await fetch(new URL('/sitemap.xml', deployment))).text()
  : await Bun.file(root + '/sitemap.xml').text();
const paths = new Set(
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname),
);
assert.equal(config.cleanUrls, true);
assert.ok(paths.size >= 30);

const server = deployment
  ? undefined
  : Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path.endsWith('.md')) {
          const file = Bun.file(root + path);
          return (await file.exists())
            ? new Response(file)
            : new Response(null, { status: 404 });
        }
        if (!paths.has(path)) return new Response(null, { status: 404 });
        const response = await middleware(request);
        if (response.headers.get('content-type')?.startsWith('text/markdown'))
          return response;
        const file = Bun.file(
          root + path + (path.endsWith('/') ? 'index' : '') + '.html',
        );
        return new Response(request.method === 'HEAD' ? null : file, {
          headers: { 'Content-Type': 'text/html', Vary: 'Accept' },
        });
      },
    });
const origin = deployment ?? server!.url;
try {
  for (const path of paths) {
    const url = new URL(path, origin);
    assert.ok(
      config.headers.some(
        (rule) =>
          rule.source === path &&
          rule.headers.some((h) => h.key === 'Vary' && h.value === 'Accept'),
      ),
      path,
    );
    const twin = await fetch(
      new URL((path.replace(/\/$/, '') || '/index') + '.md', origin),
    );
    assert.equal(twin.status, 200, path);
    assert.ok((await twin.text()).includes('Canonical HTML page:'), path);
    for (const method of ['GET', 'HEAD']) {
      for (const accept of [
        'text/html',
        'text/markdown',
        'text/html, text/markdown;q=0',
        'text/markdown;q=0.7, text/html;q=0.2',
        '*/*',
        'text/markdown, text/html',
      ]) {
        const res = await fetch(url, { method, headers: { accept } });
        assert.equal(res.status, 200, path);
        assert.match(res.headers.get('vary') ?? '', /(^|,\s*)Accept(,|$)/i);
        const md =
          accept === 'text/markdown' ||
          accept.startsWith('text/markdown;q=0.7');
        assert.equal(
          res.headers.get('content-type')?.split(';')[0],
          md ? 'text/markdown' : 'text/html',
          path,
        );
        const body = await res.text();
        if (method === 'HEAD') assert.equal(body, '');
        else if (md) assert.ok(body.includes('Canonical HTML page:'), path);
        else {
          assert.match(body, /<title>[^<]+<\/title>/);
          assert.doesNotMatch(body, /404 \| VitePress|GPL-3\.0/);
        }
      }
    }
  }
  assert.equal((await fetch(new URL('/absent-route', origin))).status, 404);
  console.log(
    paths.size +
      ' routes passed HTML, Markdown and q=0 checks for GET and HEAD',
  );
} finally {
  server?.stop(true);
}
