import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstMessageLink, previewMetadata } from '../src/modules/messaging/link-preview-metadata';

test('metadata treats markup as inert, supports quotes/entities and resolves only safe images', () => {
  assert.deepEqual(previewMetadata('<!-- <meta property="og:title" content="fake"> --><script>"<meta property="og:title" content="fake">"</script><title>Fallback</title><meta content="Tom &amp; Joe > others" property="og:title"><meta property=og:image content="/cover.png">', 'https://example.com/a'), { title:'Tom & Joe > others', imageUrl:'https://example.com/cover.png' });
  assert.deepEqual(previewMetadata('<title>Hello &#128512;</title><meta property="og:image" content="http://127.1/secret">', 'https://example.com'), { title:'Hello 😀', imageUrl:null });
  assert.equal(previewMetadata('<script>alert(1)</script>', 'https://example.com'), null);
  assert.equal(previewMetadata('a'.repeat(512*1024+1), 'https://example.com'), null);
  assert.equal(firstMessageLink('See (https://example.com/path_(one)). next'), 'https://example.com/path_(one)');
  assert.equal(firstMessageLink('https://127.1/secret'), null);
  assert.equal(firstMessageLink('no URL'), null);
});
