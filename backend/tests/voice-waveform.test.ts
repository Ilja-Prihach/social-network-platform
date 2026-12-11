import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { reserveAttachment } from '../src/modules/messaging/attachment-validation';
test('waveform is bounded display metadata allowed only for voice reservations', () => {
  const body = {id:randomUUID(), name:'voice.weba',size:10};
  const waveform = Array<number>(64).fill(100);
  assert.deepEqual(reserveAttachment({...body,waveform}).waveform,waveform);
  assert.equal(reserveAttachment(body).waveform,null);
  for (const value of [[],[1],Array(65).fill(0),[...waveform.slice(1),-1],
    [...waveform.slice(1),1001],[...waveform.slice(1),null],
    [...waveform.slice(1),0.5], 'invalid', [waveform]]) {
    assert.throws(() => reserveAttachment({...body,waveform:value}));
  }
  assert.throws(() => reserveAttachment({...body,name:'image.png',waveform}));
});
