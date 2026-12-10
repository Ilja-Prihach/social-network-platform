import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyDraft,editDraft,draftAttachments,beginSend,failSend,finishSend} from '../src/features/messaging/model/messageState.ts';
import {attachmentFilePolicy,moveQueuedAttachment} from '../src/features/messaging/model/attachmentQueueState.ts';
test('attachment-only attempts capture ordered uploads and retain them after an unknown result',()=>{
 let state=draftAttachments(emptyDraft(),['one','two']);state=beginSend(state,'attempt');assert.deepEqual(state.attempt.attachmentIds,['one','two']);
 state=failSend(state,'attempt');state=draftAttachments(editDraft(state,'Next caption'),['two','one','new']);
 const retried=beginSend(state,'another');assert.equal(retried.attempt.id,'attempt');assert.deepEqual(retried.attempt.attachmentIds,['one','two']);
 const done=finishSend(retried,'attempt');assert.equal(done.text,'Next caption');assert.deepEqual(done.attachmentIds,['new']);
 assert.equal(beginSend(emptyDraft(),'empty').attempt,null);
});
test('file limits and reorder preserve all queue identities',()=>{
 assert.equal(attachmentFilePolicy({name:'run.js',size:10}).issue,'format');assert.equal(attachmentFilePolicy({name:'video.mp4',size:100*1024*1024}).issue,null);
 assert.equal(attachmentFilePolicy({name:'image.png',size:20*1024*1024+1}).issue,'size');
 const items=[{id:'one'},{id:'two'},{id:'three'}];assert.deepEqual(moveQueuedAttachment(items,'two',-1).map(item=>item.id),['two','one','three']);assert.equal(moveQueuedAttachment(items,'one',-1),items);
});

test('media previews and URLs stay message scoped and use a viewer precondition instead of a public source URL',async()=>{
 const {messageMediaUrl,messagePreviewText}=await import('../src/entities/message/model/media.ts');
 const url=messageMediaUrl('viewer','target','copy','copy-attachment',true);
 assert.equal(url,'/api/v1/messaging/conversations/target/messages/copy/attachments/copy-attachment?viewer=viewer&download=1');
 assert.equal(messagePreviewText({text:'',attachments:[{filename:'note.txt'}]}),'note.txt');
 assert.equal(messagePreviewText({text:'Caption',attachments:[{filename:'note.txt'}]}),'Caption');
 assert.equal(messagePreviewText({text:null,attachments:[]}), '');
});
