import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchText, searchAnchor, visibleSearchItems } from '../src/features/messaging/model/searchState.ts';

test('search never exposes a previous mount, failed response or old query while debouncing', () => {
  const cached = { pages: [{ token: 'old', items: [{ text: 'private' }] }] };
  assert.deepEqual(visibleSearchItems(cached, 'new', true, false), []);
  assert.deepEqual(visibleSearchItems(cached, 'old', false, false), []);
  assert.deepEqual(visibleSearchItems(cached, 'old', true, true), []);
  assert.deepEqual(visibleSearchItems(cached, 'old', true, false), [{ text: 'private' }]);
  assert.equal(searchText(' x '), null);
  assert.equal(searchText('  two  '), 'two');
  assert.equal(searchText('😀'.repeat(200)), '😀'.repeat(200));
  assert.equal(searchText('a'.repeat(201)), null);
  assert.equal(searchAnchor('not-an-id'), null);
  assert.equal(searchAnchor('A0000000-0000-4000-8000-000000000001'), 'a0000000-0000-4000-8000-000000000001');
});
