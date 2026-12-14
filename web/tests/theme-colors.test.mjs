import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(
  new URL('../src/shared/styles/tokens/themes.scss', import.meta.url),
  'utf8',
);
function luminance(hex) {
  const value = hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex;
  const rgb = value
    .slice(1)
    .match(/../g)
    .map((part) => {
      const n = parseInt(part, 16) / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
for (const theme of ['dark', 'light']) {
  const block = source.split(`@mixin ${theme}-theme {`)[1].split('}')[0];
  const roles = Object.fromEntries(
    [...block.matchAll(/--web-([\w-]+):\s*(#[\da-f]+);/g)].map((m) => [m[1], m[2]]),
  );
  test(`${theme}: text and control pairs meet the approved contrast criteria`, () => {
    for (const bg of ['page-bg', 'surface', 'surface-raised', 'input-bg']) {
      for (const fg of ['text', 'text-secondary', 'accent-text', 'error-text', 'success-text']) {
        assert.ok(contrast(roles[fg], roles[bg]) >= 4.5, `${fg}/${bg}`);
      }
      assert.ok(contrast(roles['control-border'], roles[bg]) >= 3, `control/${bg}`);
    }
    for (const fg of ['text', 'text-secondary', 'accent-text']) {
      assert.ok(contrast(roles[fg], roles['accent-soft']) >= 4.5, `${fg}/accent-soft`);
    }
    for (const bg of ['accent-fill', 'accent-active']) {
      assert.ok(contrast(roles['on-accent'], roles[bg]) >= 4.5, `reaction text/${bg}`);
      assert.ok(contrast(roles['on-accent-muted'], roles[bg]) >= 3, `message indicator/${bg}`);
    }
    assert.notEqual(
      roles['on-accent'],
      roles['on-accent-muted'],
      'message indicators remain distinct',
    );
    assert.notEqual(
      roles['accent-fill'],
      roles['accent-active'],
      'reaction states remain distinct',
    );
    assert.ok(contrast(roles['on-accent'], roles['accent-fill']) >= 4.5);
    assert.ok(contrast(roles['on-inverse'], roles['inverse-bg']) >= 4.5);
    assert.equal(roles['media-bg'], '#000');
    assert.equal(roles['on-media'], '#fff');
  });
}
