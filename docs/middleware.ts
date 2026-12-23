import { next, rewrite } from '@vercel/functions';
import { wantsMarkdown } from './accept';
import routes from './vercel.json';

export const config = {
  matcher: ['/((?!assets/|.*\\.).*)'],
};

// Only the generated page twins have token counts. Keep their metadata in
// sync with direct .md requests and pass through other routes, including 404s.
const twins = new Map<string, string>();
for (const { source, headers } of routes.headers) {
  const tokens = headers.find((header) => header.key === 'x-markdown-tokens');
  if (tokens) twins.set(source, tokens.value);
}

export default function middleware(request: Request): Response {
  if (
    (request.method !== 'GET' && request.method !== 'HEAD') ||
    !wantsMarkdown(request.headers.get('accept'))
  ) {
    return next();
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/index';
  const twin = path + '.md';
  const tokens = twins.get(twin);
  if (!tokens) return next();

  // A bodyless middleware response loses Content-Type on Vercel HEAD.
  // Let the static file server handle both methods for the same resource.
  url.pathname = twin;
  return rewrite(url, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'x-markdown-tokens': tokens,
      Vary: 'Accept',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
