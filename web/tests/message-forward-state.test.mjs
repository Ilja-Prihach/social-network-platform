import { availableForwardTarget } from '../src/features/messaging/model/forwardState.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forwardAttempt } from '../src/features/messaging/model/forwardState.ts';
test('unknown forward outcomes retain exact source target and attempt identity', () => {
  const first = forwardAttempt(null, 'source', 'target', () => 'attempt');
  assert.equal(
    forwardAttempt(first, 'source', 'target', () =>
      assert.fail('retry must not allocate another id'),
    ),
    first,
  );
  assert.throws(() => forwardAttempt(first, 'source', 'another', () => 'other'), /original/);
  assert.throws(() => forwardAttempt(first, 'another', 'target', () => 'other'), /original/);
});

test('forward confirmation rejects a target absent from the current folder or filtered choices', () => {
  assert.equal(availableForwardTarget('main-a', [{ id: 'hidden-b' }]), null);
  assert.equal(availableForwardTarget('main-a', []), null);
  assert.equal(availableForwardTarget(null, [{ id: 'main-a' }]), null);
  assert.equal(availableForwardTarget('main-a', [{ id: 'main-a' }]), 'main-a');
});
