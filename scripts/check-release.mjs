/** Prepare release metadata and refuse to overwrite unrelated releases. */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { releaseNotes, checkTag, checkRegistry } from './release-policy.mjs';

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
assert.equal(name, 'vitepress-mermaid-renderer');
assert.match(version, /^\d+\.\d+\.\d+$/);
const archive = name + '-' + version + '.tgz';
const tag = 'v' + version;
const body = releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), version);
const digest =
  'sha512-' +
  createHash('sha512').update(readFileSync(archive)).digest('base64');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const remote = git(
  'ls-remote',
  '--tags',
  'origin',
  'refs/tags/' + tag,
  'refs/tags/' + tag + '^{}',
);
const tagged = Boolean(remote);
checkTag(remote, git('rev-parse', 'HEAD'));
const response = await fetch(
  'https://registry.npmjs.org/' + name + '/' + version,
);
await checkRegistry(response, digest);
writeFileSync('RELEASE_NOTES.md', body + '\n');
console.log(
  [
    'archive=' + archive,
    'tag=' + tag,
    'tagged=' + tagged,
    'published=' + response.ok,
  ].join('\n'),
);
