import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMessageJump } from '../src/widgets/messenger/ui/messageJump.ts';

function viewport() {
  const messages = new Map();
  const calls = [];
  return {
    messages,
    calls,
    scrollTop: 140,
    clientHeight: 400,
    getBoundingClientRect: () => ({ top: 100 }),
    querySelector: (selector) => messages.get(selector.match(/"([^"]+)"/)[1]) ?? null,
    scrollTo: (options) => calls.push(options),
  };
}
const row = { clientHeight: 40, getBoundingClientRect: () => ({ top: 380 }) };

test('a jump waits for its row and is consumed once, preserving subsequent page scroll', () => {
  const jump = createMessageJump();
  const node = viewport();
  jump.request('anchor');
  jump.flush(node);
  assert.equal(node.calls.length, 0);
  node.messages.set('anchor', row);
  jump.flush(node);
  assert.deepEqual(node.calls, [{ top: 240, behavior: 'smooth' }]);
  node.scrollTop = 850; // Position restored after loading an older/newer page.
  jump.flush(node);
  jump.flush(node); // Highlight timeout or query refresh must not re-center the anchor.
  assert.equal(node.calls.length, 1);
  assert.equal(node.scrollTop, 850);
});

test('explicit jumps, including the same row, remain independent of old anchors', () => {
  const jump = createMessageJump();
  const node = viewport();
  node.messages.set('anchor', row);
  node.messages.set('quote', row);
  for (const id of ['anchor', 'quote', 'quote']) {
    jump.request(id);
    jump.flush(node);
  }
  jump.flush(node);
  assert.equal(node.calls.length, 3);
});

test('a newer request replaces a waiting jump and returning to latest cancels it', () => {
  const jump = createMessageJump();
  const node = viewport();
  jump.request('old');
  jump.request('new');
  node.messages.set('old', row);
  jump.flush(node);
  assert.equal(node.calls.length, 0);
  jump.cancel();
  node.messages.set('new', row);
  jump.flush(node);
  assert.equal(node.calls.length, 0);
});

test('a URL anchor outside the loaded page waits for context and can be requested again', () => {
  const jump=createMessageJump();
  const node=viewport();
  jump.request('search-result');
  jump.flush(node);
  assert.equal(node.calls.length,0);
  node.messages.set('search-result',row);
  jump.flush(node);
  assert.equal(node.calls.length,1);
  node.scrollTop=900;
  jump.request('search-result');
  jump.flush(node);
  assert.equal(node.calls.length,2);
});
