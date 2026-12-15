import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNavigationItemActive } from '../src/widgets/sidebar/model/navigation.ts';

for (const [pathname, href, locale, ownProfileId, expected] of [
  ['/feed', '/feed', 'en', undefined, true],
  ['/en/feed/', '/feed', 'en', undefined, true],
  ['/ru/feed', '/feed', 'ru', undefined, true],
  ['/he/messenger', '/messenger', 'he', undefined, true],
  ['/fr/messenger/thread', '/messenger', 'fr', undefined, true],
  ['/ru/messenger-other', '/messenger', 'ru', undefined, false],
  ['/english/feed', '/feed', 'en', undefined, false],
  ['/fr/feed', '/feed', 'ru', undefined, false],
  ['/', '/feed', 'en', undefined, true],
  ['/ru/', '/feed', 'ru', undefined, true],
  ['/ru/my-profile/settings/devices/', '/my-profile', 'ru', 40, true],
  ['/ru/profile/40', '/my-profile', 'ru', 40, true],
  ['/profile/40/followers', '/my-profile', 'en', 40, true],
  ['/profile/400', '/my-profile', 'en', 40, false],
  ['/profile/41', '/my-profile', 'en', 40, false],
  ['/profile/40', '/my-profile', 'en', undefined, false],
  [null, '/feed', 'en', undefined, false],
]) {
  test(`${locale}: ${pathname} selects ${href} = ${expected}`, () => {
    assert.equal(isNavigationItemActive(pathname, href, locale, ownProfileId), expected);
  });
}
