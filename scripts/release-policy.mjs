import assert from 'node:assert/strict';

/** Only extract the exact version being released. */
export function releaseNotes(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const index = lines.indexOf('## ' + version);
  assert.ok(index >= 0, 'Missing changelog section');
  const body = lines
    .slice(index + 1)
    .join('\n')
    .split(/^## /m)[0]
    .trim();
  assert.ok(body, 'Empty release notes');

  return body;
}

/** Accept lightweight and annotated tags only when they resolve to HEAD. */
export function checkTag(remote, head) {
  if (!remote) return;
  const lines = remote.trim().split('\n');
  const ref = lines.find((line) => line.endsWith('^{}')) ?? lines[0];
  assert.equal(ref.split('\t')[0], head, 'Tag belongs to another commit');
}

/** On retry, require the registry to contain the exact CI artifact. */
export async function checkRegistry(response, digest) {
  assert.ok(response.status === 404 || response.ok, 'Registry lookup failed');
  if (response.ok)
    assert.equal(
      (await response.json()).dist.integrity,
      digest,
      'Published tarball differs from the tested archive',
    );
}
