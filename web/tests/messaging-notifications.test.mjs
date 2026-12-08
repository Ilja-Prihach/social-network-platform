import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getLocalizedUrl } from 'intlayer';
import { notificationTargetHref } from '../src/entities/notification/lib/notificationTargetHref.ts';
import { formatNotificationMessage } from '../src/entities/notification/lib/formatNotificationMessage.ts';
const id = '11111111-1111-4111-8111-111111111111';
test('message notices open only the dialog and never carry old feed query fields', () => {
  const href = notificationTargetHref(
    { kind: 'message', target: { conversationId: id } },
    'ru',
    '/ru/feed',
    'postId=44&commentId=55',
  );
  assert.equal(href, `${getLocalizedUrl('/messenger', 'ru')}?conversationId=${id}`);
  assert.equal(
    notificationTargetHref(
      { kind: 'message', target: { conversationId: 'javascript:alert(1)' } },
      'ru',
      null,
      '',
    ),
    null,
  );
  assert.equal(
    notificationTargetHref({ kind: 'post-like', target: { conversationId: id } }, 'ru', null, ''),
    null,
  );
});
test('legacy post/comment links retain their prior target shape', () => {
  const feed = getLocalizedUrl('/feed', 'ru');
  assert.equal(
    notificationTargetHref(
      { kind: 'comment-reply', target: { postId: 4, commentId: 5 } },
      'ru',
      feed,
      '',
    ),
    `${feed}?postId=4&commentId=5`,
  );
});
test('message formatting preserves plain text and legacy fallback', () => {
  assert.equal(
    formatNotificationMessage(
      { kind: 'message', actorName: 'A$&<b>', message: 'fallback' },
      { message: '{name} sent a message' },
    ),
    'A$&<b> sent a message',
  );
  assert.equal(formatNotificationMessage({ message: 'Old notice' }, {}), 'Old notice');
});
