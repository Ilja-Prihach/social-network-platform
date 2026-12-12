import assert from 'node:assert/strict';
import { test } from 'node:test';
import { messageLinks } from '../src/entities/message/model/messageLinks.ts';

test('links preserve original text, punctuation and safe HTTP schemes without HTML interpretation', () => {
  const text='Look (https://example.com/path_(one)).\nhttps://example.org/שלום?x=1&y=2 <script>alert(1)</script> javascript:alert(2)';
  const parts=messageLinks(text);
  assert.equal(parts.map(part=>part.text).join(''),text);
  assert.equal(parts.filter(part=>part.href).length,2);
  assert.equal(parts.find(part=>part.href).href,'https://example.com/path_(one)');
  assert.equal(messageLinks('https://user:pass@example.com')[0].href,null);
  assert.deepEqual(messageLinks('no links'),[{text:'no links',href:null}]);
});
