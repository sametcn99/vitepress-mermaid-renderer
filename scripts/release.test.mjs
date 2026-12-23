import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseNotes, checkTag, checkRegistry } from './release-policy.mjs';

test('extract only the requested notes', () => {
  assert.equal(releaseNotes('## 1.3.0\n\nNew\n## 1.2.3\nOld', '1.3.0'), 'New');
});
test('reject missing and empty notes', () => {
  for (const changelog of ['## 1.2.3', '## 1.3.0\n\n## 1.2.3\nOld'])
    assert.throws(() => releaseNotes(changelog, '1.3.0'));
});
test('allow the first publication', async () => {
  checkTag('', 'head');
  await checkRegistry(new Response(null, { status: 404 }), 'digest');
});
test('resume after publication before tagging', async () => {
  checkTag('', 'head');
  await checkRegistry(
    Response.json({ dist: { integrity: 'digest' } }),
    'digest',
  );
});
test('resume after lightweight or annotated tagging', () => {
  checkTag('head\trefs/tags/v1', 'head');
  checkTag('tag\trefs/tags/v1\nhead\trefs/tags/v1^{}', 'head');
});
test('stop on a conflicting tag', () =>
  assert.throws(() => checkTag('old\trefs/tags/v1', 'head')));
test('stop on a different package or an unavailable registry', async () => {
  await assert.rejects(
    checkRegistry(Response.json({ dist: { integrity: 'other' } }), 'digest'),
  );
  await assert.rejects(
    checkRegistry(new Response(null, { status: 503 }), 'digest'),
  );
});
