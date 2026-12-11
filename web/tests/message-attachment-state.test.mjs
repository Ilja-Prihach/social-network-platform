import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  emptyDraft,
  editDraft,
  draftAttachments,
  beginSend,
  failSend,
  finishSend,
} from '../src/features/messaging/model/messageState.ts';
import {
  attachmentFilePolicy,
  moveQueuedAttachment,
} from '../src/features/messaging/model/attachmentQueueState.ts';
test('attachment-only attempts capture ordered uploads and retain them after an unknown result', () => {
  let state = draftAttachments(emptyDraft(), ['one', 'two']);
  state = beginSend(state, 'attempt');
  assert.deepEqual(state.attempt.attachmentIds, ['one', 'two']);
  state = failSend(state, 'attempt');
  state = draftAttachments(editDraft(state, 'Next caption'), ['two', 'one', 'new']);
  const retried = beginSend(state, 'another');
  assert.equal(retried.attempt.id, 'attempt');
  assert.deepEqual(retried.attempt.attachmentIds, ['one', 'two']);
  const done = finishSend(retried, 'attempt');
  assert.equal(done.text, 'Next caption');
  assert.deepEqual(done.attachmentIds, ['new']);
  assert.equal(beginSend(emptyDraft(), 'empty').attempt, null);
});
test('file limits and reorder preserve all queue identities', () => {
  assert.equal(attachmentFilePolicy({ name: 'run.js', size: 10 }).issue, 'format');
  assert.equal(attachmentFilePolicy({ name: 'video.mp4', size: 100 * 1024 * 1024 }).issue, null);
  assert.equal(
    attachmentFilePolicy({ name: 'image.png', size: 20 * 1024 * 1024 + 1 }).issue,
    'size',
  );
  const items = [{ id: 'one' }, { id: 'two' }, { id: 'three' }];
  assert.deepEqual(
    moveQueuedAttachment(items, 'two', -1).map((item) => item.id),
    ['two', 'one', 'three'],
  );
  assert.equal(moveQueuedAttachment(items, 'one', -1), items);
});

test('media previews and URLs stay message scoped and use a viewer precondition instead of a public source URL', async () => {
  const { messageMediaUrl, messagePreviewText } =
    await import('../src/entities/message/model/media.ts');
  const url = messageMediaUrl('viewer', 'target', 'copy', 'copy-attachment', true);
  assert.equal(
    url,
    '/api/v1/messaging/conversations/target/messages/copy/attachments/copy-attachment?viewer=viewer&download=1',
  );
  assert.equal(
    messagePreviewText({ text: '', attachments: [{ filename: 'note.txt' }] }),
    'note.txt',
  );
  assert.equal(
    messagePreviewText({ text: 'Caption', attachments: [{ filename: 'note.txt' }] }),
    'Caption',
  );
  assert.equal(messagePreviewText({ text: null, attachments: [] }), '');
});

test('mixed attachment runs preserve document/image/video order and group only adjacent images', async () => {
  const { attachmentRuns } = await import('../src/entities/message/model/media.ts');
  const files = [
    { id: 'doc', kind: 'file' },
    { id: 'photo1', kind: 'image' },
    { id: 'photo2', kind: 'image' },
    { id: 'video', kind: 'video' },
    { id: 'photo3', kind: 'image' },
  ];
  const runs = attachmentRuns(files);
  assert.deepEqual(
    runs.map((run) => run.map((file) => file.id)),
    [['doc'], ['photo1', 'photo2'], ['video'], ['photo3']],
  );
  assert.deepEqual(runs.flat(), files);
  assert.equal(runs[0][0], files[0]);
});

test('voice files share the stable upload queue with a 20 MiB boundary', () => {
  assert.equal(attachmentFilePolicy({ name: 'voice.weba', size: 1024 }).kind, 'voice');
  assert.equal(attachmentFilePolicy({ name: 'voice.m4a', size: 20 * 1024 * 1024 }).issue, null);
  assert.equal(attachmentFilePolicy({ name: 'voice.m4a', size: 20 * 1024 * 1024 + 1 }).issue, 'size');
});

test('voice summaries are localized while captions take precedence', async () => {
  const { messagePreviewText } = await import('../src/entities/message/model/media.ts');
  assert.equal(messagePreviewText({ text: '', attachments: [{kind:'voice',filename:'voice.weba'}] }, 'Голосовое'), 'Голосовое');
  assert.equal(messagePreviewText({ text: 'Caption', attachments: [{kind:'voice'}] }, 'Голосовое'), 'Caption');
});

test('starting any voice audio pauses all other previews and received recordings', async () => {
  const { pauseOtherVoice } = await import('../src/entities/message/model/media.ts');
  const paused = [];
  const active = { pause: () => assert.fail('active voice must keep playing') };
  const preview = { pause: () => paused.push('preview') };
  const message = { pause: () => paused.push('message') };
  active.ownerDocument = {querySelectorAll: (selector) => {
    assert.equal(selector, 'audio[data-messaging-voice]'); return [active,preview,message];
  }};
  pauseOtherVoice(active);
  assert.deepEqual(paused,['preview','message']);
});
