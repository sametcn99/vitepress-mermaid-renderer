/**
 * Install a real tarball outside the checkout. npm enforces peer ranges and
 * cannot resolve optional plugins from the repository's node_modules.
 */
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  cpSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [mermaid = '13.0.0', vitepress = '1.6.4', zen = 'none'] =
  process.argv.slice(2);
const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
const cwd = mkdtempSync(join(tmpdir(), 'mermaid-consumer-'));
const dependencies = {
  vue: '3.5.48',
  mermaid,
  vitepress,
  typescript: '7.1.2',
  [name]: 'file:' + resolve(name + '-' + version + '.tgz'),
  ...(zen === 'external' ? { '@mermaid-js/mermaid-zenuml': '1.0.1' } : {}),
};
const overrides = vitepress.startsWith('1.') ? { vite: '6.4.6' } : {};
const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd, stdio: 'inherit', timeout: 240000 });
const write = (file, text) => writeFileSync(join(cwd, file), text);
try {
  cpSync('test-project', cwd, {
    recursive: true,
    filter: (source) =>
      !['node_modules', 'dist', 'cache', 'bun.lock'].includes(basename(source)),
  });
  write(
    'package.json',
    JSON.stringify({
      name: 'consumer',
      version: '1.0.0',
      type: 'module',
      private: true,
      dependencies,
      overrides,
    }),
  );
  run('npm', [
    'install',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--maxsockets=4',
  ]);
  const pkg = join(cwd, 'node_modules', name);
  assert.match(readFileSync(join(pkg, 'LICENSE'), 'utf8'), /MIT License/);
  assert.match(
    readFileSync(join(pkg, 'dist/index.css'), 'utf8'),
    /mermaid-container/,
  );
  const api = await import(
    pathToFileURL(join(pkg, 'dist/vitepress-mermaid-renderer.js'))
  );
  assert.equal(typeof api.useMermaidNavigation, 'function');
  api.createMermaidRenderer().setToolbar();
  write(
    'consumer.ts',
    `import {createMermaidRenderer, type MermaidRendererOptions, type MermaidToolbarOptions, useMermaidNavigation} from 'vitepress-mermaid-renderer';
const options: MermaidRendererOptions = {theme:'forest', securityLevel:'strict', htmlLabels:false, flowchart:{htmlLabels:false, useMaxWidth:true}, navigation:{maxScale:4}};
const toolbar: MermaidToolbarOptions = {desktop:{toggleToolbar:'enabled'}};
createMermaidRenderer(options).setToolbar(toolbar);
useMermaidNavigation({minScale:0.2}).resetView();`,
  );
  for (const compiler of [
    resolve('node_modules/.bin/tsc'),
    join(cwd, 'node_modules/.bin/tsc'),
  ])
    run(compiler, [
      '--strict',
      '--skipLibCheck',
      'false',
      '--noEmit',
      '--target',
      'ES2022',
      '--module',
      'esnext',
      '--moduleResolution',
      'bundler',
      'consumer.ts',
    ]);
  console.log('Strict consumer type check passed', { mermaid, vitepress, zen });
  // Compile the three real setup and navigation snippets as published.
  const guides = [];
  for (const locale of ['en', 'tr', 'zh']) {
    for (const page of ['installation', 'configuration']) {
      const source = readFileSync(
        join('docs/content', locale, 'guide', page + '.md'),
        'utf8',
      );
      const examples = [
        ...source.matchAll(/\x60{3}typescript\n([\s\S]*?)\x60{3}/g),
      ];
      const snippet = examples.find(([, code]) =>
        code.includes(
          page === 'installation' ? 'DefaultTheme.Layout' : 'navigation:',
        ),
      );
      assert.ok(snippet, locale + '/' + page);
      const file = locale + '-' + page + '.ts';
      write(file, snippet[1]);
      guides.push(file);
    }
  }
  run(resolve('node_modules/.bin/tsc'), [
    '--strict',
    '--skipLibCheck',
    '--noEmit',
    '--target',
    'ES2022',
    '--module',
    'esnext',
    '--moduleResolution',
    'bundler',
    ...guides,
  ]);
  run(join(cwd, 'node_modules/.bin/vitepress'), ['build']);
  execFileSync(
    resolve('node_modules/.bin/playwright'),
    [
      'test',
      'examples.spec.ts',
      'regressions.spec.ts',
      'quality.spec.ts',
      '--grep',
      'advanced examples|HTML labels|unique toolbar|theme change preserves|WCAG checks',
      '--project=chromium',
      '--reporter=list',
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        CONSUMER_ROOT: cwd,
        SKIP_ZENUML:
          zen !== 'external' && !mermaid.startsWith('13.') ? '1' : '0',
      },
    },
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
