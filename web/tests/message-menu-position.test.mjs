import assert from 'node:assert/strict';
import { test } from 'node:test';
import { messageMenuPosition } from '../src/widgets/messenger/ui/messageMenuPosition.ts';
test('incoming message menu stays inside the viewport near the left edge', () => {
  const p = messageMenuPosition(
    { left: 0, right: 32, top: 40, bottom: 72 },
    { width: 190, height: 160 },
    { width: 360, height: 640 },
  );
  assert.ok(p.left >= 8);
  assert.ok(p.top >= 8);
  assert.ok(p.left + 190 <= 352);
});
test('menu opens above the trigger when the bottom edge has no space', () => {
  const p = messageMenuPosition(
    { left: 280, right: 312, top: 590, bottom: 622 },
    { width: 190, height: 160 },
    { width: 360, height: 640 },
  );
  assert.ok(p.top + 160 < 590);
  assert.ok(p.left + 190 <= 352);
});
test('RTL and keyboard viewport offsets are clamped', () => {
  const p = messageMenuPosition(
    { left: 300, right: 332, top: 300, bottom: 332 },
    { width: 190, height: 180 },
    { width: 340, height: 240, top: 100, left: 0 },
    true,
  );
  assert.ok(p.top >= 108);
  assert.ok(p.top + 180 <= 332);
  assert.ok(p.left >= 8);
});
