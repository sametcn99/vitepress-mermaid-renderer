/** Install a real archive in a standalone VitePress project, build and hydrate it. */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  readFileSync,
  realpathSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const [
  manager = 'npm',
  mermaid = '13.0.0',
  vitepress = '1.6.4',
  vue = '3.5.48',
  scenario = 'fresh',
] = process.argv.slice(2);
const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
assert.ok(
  ['npm', 'pnpm', 'bun', 'yarn1', 'yarn4', 'yarn-pnp'].includes(manager),
);
assert.ok(
  [
    'fresh',
    'workspace',
    'turbo',
    'init',
    'standalone',
    'theme',
    'zen-legacy',
  ].includes(scenario) || /^upgrade-1\.\d+\.\d+$/.test(scenario),
);
const nonce = randomBytes(16).toString('base64');
// On Windows os.tmpdir() may contain a DOS alias such as RUNNER~1.
// Use the same canonical paths that Vite resolves for the workspace.
const temp = realpathSync.native(process.env.RUNNER_TEMP || tmpdir());
const root = mkdtempSync(join(temp, 'vmr-'));
const workspace = ['workspace', 'turbo'].includes(scenario);
const cwd = workspace ? join(root, 'site') : root;
const runner = process.env.PM_CLI;
const pm = manager.startsWith('yarn') ? 'yarn' : manager;
const file = name + '-' + version + '.tgz';
const env = {
  ...process.env,
  CI: '1',
  YARN_ENABLE_TELEMETRY: '0',
  YARN_ENABLE_IMMUTABLE_INSTALLS: 'false',
  TURBO_TELEMETRY_DISABLED: '1',
};
const run = (bin, args, dir = cwd) =>
  execFileSync(bin, args, {
    cwd: dir,
    env,
    timeout: 180000,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
const command = (args, dir = cwd) =>
  runner ? run(process.execPath, [runner, ...args], dir) : run(pm, args, dir);
const write = (f, s) => writeFileSync(join(cwd, f), s);
const install = () =>
  command(
    [
      'install',
      ...({
        npm: ['--no-fund', '--no-audit', '--ignore-scripts'],
        pnpm: ['--ignore-scripts', '--config.confirmModulesPurge=false'],
        bun: ['--ignore-scripts'],
        yarn1: [
          '--ignore-scripts',
          '--ignore-engines',
          '--registry',
          'https://registry.npmjs.org',
        ],
      }[manager] || []),
    ],
    root,
  );
const archive = 'file:./' + file;
const upgrade = scenario.startsWith('upgrade-');
const dep = upgrade ? scenario.slice(8) : archive;
const manifest = {
  name: 'fixture-site',
  private: true,
  type: 'module',
  version: '0.0.1',
  scripts: { build: 'vitepress build' },
  dependencies: { mermaid, vue, vitepress, [name]: dep },
};
// Allow the site build to run on older Node releases while the Playwright
// controller runs on a supported version.
const siteNode = process.env.SITE_NODE;
const runtime = siteNode
  ? execFileSync(siteNode, ['--version'], { encoding: 'utf8' }).trim()
  : process.version;
const standalone = scenario === 'standalone';
const legacyPlugin = scenario === 'zen-legacy';
if (standalone) delete manifest.dependencies.vitepress;
if (legacyPlugin) manifest.dependencies['@mermaid-js/mermaid-zenuml'] = '0.2.3';
const pnp = manager === 'yarn-pnp';
const init = process.env.INIT_PROJECT;
if (scenario === 'init')
  assert.ok(init, 'Set INIT_PROJECT to a VitePress init scaffold');
const subdir = init || standalone ? '/' : '/handbook/';
const dist = standalone ? cwd : join(cwd, '.vitepress/dist');
const server = createServer((req, res) => {
  if (standalone)
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:`,
    );
  const key = decodeURIComponent(
    new URL(req.url, 'http://localhost').pathname.slice(subdir.length),
  );
  const target = resolve(dist, key || 'index.html');
  if (!target.startsWith(dist + sep) || !existsSync(target)) {
    res.writeHead(404);
    res.end();
    return;
  }
  const ext = target.split('.').pop();
  res.setHeader(
    'Content-Type',
    {
      css: 'text/css',
      js: 'application/javascript',
      mjs: 'application/javascript',
      html: 'text/html',
      json: 'application/json',
    }[ext] || 'application/octet-stream',
  );
  res.end(readFileSync(target));
});
try {
  console.log({
    manager,
    mermaid,
    vitepress,
    vue,
    scenario,
    node: runtime,
    root,
  });
  if (init) cpSync(init, cwd, { recursive: true });
  mkdirSync(join(cwd, '.vitepress/theme'), { recursive: true });
  if (workspace) {
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'workspace-root',
        private: true,
        workspaces: ['site'],
        packageManager:
          manager === 'pnpm'
            ? 'pnpm@10.34.10'
            : manager === 'bun'
              ? 'bun@1.5.0'
              : 'npm@11.21.3',
      }),
    );
    if (manager === 'pnpm')
      writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - site\n');
    if (scenario === 'turbo')
      writeFileSync(
        join(root, 'turbo.json'),
        JSON.stringify({
          tasks: { build: { outputs: ['.vitepress/dist/**'] } },
        }),
      );
  }
  if (manager === 'yarn4' || pnp)
    write(
      '.yarnrc.yml',
      'nodeLinker: ' +
        (pnp ? 'pnp' : 'node-modules') +
        '\nnpmRegistryServer: "https://registry.npmjs.org"\nenableScripts: false\nnetworkConcurrency: 3\n',
    );
  cpSync(file, join(cwd, file));
  write('package.json', JSON.stringify(manifest));
  if (!init)
    write(
      '.vitepress/config.mjs',
      "export default {base:'/handbook/',cleanUrls:false,vite:{build:{minify:false}}}",
    );
  write(
    '.vitepress/theme/index.js',
    "import DefaultTheme from 'vitepress/theme';import {createMermaidRenderer} from '" +
      name +
      "';export default {extends:DefaultTheme,enhanceApp(){const app=createMermaidRenderer({theme:'forest'});app.setToolbar?.({desktop:{download:'enabled'}})}}",
  );
  write(
    'check.md',
    '# Compatibility\n\n```mermaid\nflowchart LR\n A[Ready]-->B[Done]\n```\n',
  );
  if (scenario === 'theme') {
    write(
      '.vitepress/theme/index.js',
      `import {h,ref,onMounted} from 'vue';
      import {Content} from 'vitepress';
      import {createMermaidRenderer} from 'vitepress-mermaid-renderer';
      export default {Layout:{setup(){
        const visible=ref(true);
        onMounted(()=>createMermaidRenderer({theme:'forest'}));
        return ()=>h('main',{class:'vp-doc'},[
          h('button',{id:'toggle',onClick:()=>visible.value=!visible.value},'Toggle'),
          h(Content),
          visible.value?h('section',{id:'conditional'},[h('pre',{class:'language-mermaid'},'graph LR; A[Dynamic]-->B')]):null
        ]);
      }}}`,
    );
  }
  install();
  if (upgrade) {
    const old = join(cwd, 'node_modules', name, 'package.json');
    assert.equal(JSON.parse(readFileSync(old)).version, dep);
    command(['run', 'build']);
    manifest.dependencies[name] = archive;
    write('package.json', JSON.stringify(manifest));
    install();
    assert.equal(JSON.parse(readFileSync(old)).version, version);
  }
  if (standalone) {
    // Use the real peer's browser build without a bundler or VitePress,
    // whose own Vue dependency would mask missing helpers in older runtimes.
    write(
      'app.mjs',
      "import {createMermaidRenderer} from 'vitepress-mermaid-renderer'; createMermaidRenderer().setToolbar({desktop:{zoomIn:'enabled'}});",
    );
    run(process.execPath, ['app.mjs']);
    const imports = {
      vue: '/node_modules/vue/dist/vue.esm-browser.prod.js',
      mermaid: '/node_modules/mermaid/dist/mermaid.esm.min.mjs',
      [name]: '/node_modules/' + name + '/dist/' + name + '.js',
    };
    write(
      'check.html',
      '<!doctype html><link id="vitepress-mermaid-renderer-styles" rel="stylesheet" href="/node_modules/' +
        name +
        '/dist/index.css"><script type="importmap" nonce="' +
        nonce +
        '">' +
        JSON.stringify({ imports }) +
        '</script><script type="module" src="/app.mjs"></script><div class="vp-doc"><pre class="language-mermaid">graph LR; A[Ready]-->B</pre></div>',
    );
  } else if (scenario === 'turbo')
    run(
      process.env.TURBO_BIN || 'turbo',
      ['run', 'build', '--concurrency=1'],
      root,
    );
  else if (siteNode)
    run(siteNode, [
      join(cwd, 'node_modules/vitepress/bin/vitepress.js'),
      'build',
    ]);
  else command(['run', 'build']);
  assert.match(readFileSync(join(dist, 'check.html'), 'utf8'), /Ready/);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ channel: process.env.TEST_BROWSER });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error('Page error', e.message);
    });
    page.on('response', (response) => {
      if (response.status() >= 400)
        console.error(response.status(), response.url());
    });
    page.on('requestfailed', (request) => {
      console.error(
        'Request failed',
        request.url(),
        request.failure()?.errorText,
      );
    });
    page.on('console', (message) => {
      if (message.type() === 'error')
        console.error('Browser error', message.text());
    });
    const response = await page.goto(
      'http://127.0.0.1:' + server.address().port + subdir + 'check.html',
    );
    assert.equal(response?.status(), 200, page.url());
    const first = page.locator('.mermaid-container').first();
    try {
      await first.locator('.mermaid > svg').waitFor({ timeout: 16000 });
    } catch (error) {
      console.error(
        'Fixture DOM',
        await page.evaluate(() => ({
          url: location.pathname,
          title: document.title,
          text: document.body.innerText.slice(0, 450),
          diagrams: document.querySelectorAll('.mermaid-container').length,
          fences: document.querySelectorAll('pre.language-mermaid').length,
        })),
      );
      throw error;
    }
    await first
      .locator('[role=status]')
      .filter({ hasText: 'Diagram loaded' })
      .waitFor({ state: 'attached', timeout: 16000 });
    assert.match(await first.locator('.mermaid > svg').textContent(), /Ready/);
    await first
      .locator('.desktop-controls [data-mermaid-control=zoomIn]')
      .click();
    assert.equal(
      await first.locator('.desktop-controls .zoom-level').innerText(),
      '120%',
    );
    if (standalone) {
      assert.equal(
        await page.locator('#vitepress-mermaid-renderer-styles').count(),
        1,
      );
      assert.equal(
        await first.evaluate((el) => getComputedStyle(el).position),
        'relative',
      );
    }
    if (scenario === 'theme') {
      const dynamic = page
        .locator('#conditional .mermaid > svg')
        .filter({ hasText: 'Dynamic' });
      for (let i = 0; i < 3; i++) {
        await page
          .locator('#conditional')
          .evaluate((el) => el.scrollIntoView());
        await dynamic.waitFor({ timeout: 6000 });
        assert.equal(await page.locator('.mermaid-container').count(), 2);
        await page.locator('#toggle').click();
        await dynamic.waitFor({ state: 'detached' });
        assert.equal(await page.locator('.mermaid-container').count(), 1);
        await page.locator('#toggle').click();
      }
      await page.locator('#conditional').evaluate((el) => el.scrollIntoView());
      await dynamic.waitFor({ timeout: 6000 });
    }
    const extraDiagrams = legacyPlugin
      ? ['zenuml\n Customer->Service: Place order']
      : !standalone && mermaid.startsWith('13.')
        ? [
            'agentflow LR\n A --> B',
            'usecase-beta\n actor User',
            'json\n{"name":"Ready"}',
            'railroad-beta\n word = terminal("text") ;',
            'info',
          ]
        : [];
    for (const source of extraDiagrams) {
      console.log('Checking', source.split('\n')[0]);
      await page.evaluate((code) => {
        const container = document.createElement('section');
        container.id = 'extra-diagram';
        const pre = document.createElement('pre');
        pre.className = 'language-mermaid';
        pre.textContent = code;
        container.append(pre);
        document.querySelector('.vp-doc').prepend(container);
        window.scrollTo(0, 0);
      }, source);
      const extra = page.locator('#extra-diagram');
      await extra
        .locator('[role=status]')
        .filter({ hasText: 'Diagram loaded' })
        .waitFor({ state: 'attached', timeout: 7000 });
      await extra.locator('.mermaid > svg').waitFor({ timeout: 4000 });
      assert.equal(await extra.locator('.error-icon').count(), 0);
      await extra.evaluate((el) => el.remove());
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
  console.log('PASS', manager, scenario, mermaid, vitepress, vue, runtime);
} finally {
  if (server.listening) server.close();
  if (!process.env.KEEP_FIXTURE)
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
