import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient,InfiniteQueryObserver } from '@tanstack/react-query';
import { revokeGroupCache } from '../src/features/messaging/model/groupCache.ts';
import { activeGroupTypist } from '../src/features/messaging/realtime/groupTyping.ts';
import { conversationName } from '../src/entities/message/model/conversation.ts';

test('revocation removes private group caches and global search without removing other chats',async()=>{
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const key=['messaging','actor','history','group'];
  const observer=new InfiniteQueryObserver(client,{queryKey:key,queryFn:async()=>({items:[{text:'Private history'}]}),initialPageParam:null,getNextPageParam:()=>undefined});
  const stop=observer.subscribe(()=>{});
  try{
    await observer.refetch();
    client.setQueryData(['messaging','actor','link-preview','group','message'],{title:'Secret title'});
    client.setQueryData(['messaging','actor','search',null,'text'],{items:[{text:'Group result'}]});
    client.setQueryData(['messaging','actor','history','other'],{text:'Other chat'});
    await revokeGroupCache(client,'actor','group');
    assert.equal(client.getQueryData(key),undefined);
    assert.equal(client.getQueryData(['messaging','actor','link-preview','group','message']),undefined);
    assert.equal(client.getQueryData(['messaging','actor','search',null,'text']),undefined);
    assert.deepEqual(client.getQueryData(['messaging','actor','history','other']),{text:'Other chat'});
  }finally{stop();client.clear();}
});

test('one group participant stopping typing does not clear another active typist',()=>{
  const items=new Map([['A',{conversationId:'group',profileId:1,typing:true}],['B',{conversationId:'group',profileId:2,typing:true}]]);
  items.delete('A');
  assert.equal(activeGroupTypist(items.values(),'group').profileId,2);
  assert.equal(activeGroupTypist(items.values(),'other'),undefined);
  items.delete('B');assert.equal(activeGroupTypist(items.values(),'group'),undefined);
  assert.equal(conversationName({kind:'direct',peer:{userName:'Alice'}}),'Alice');
  assert.equal(conversationName({kind:'group',group:{title:'Friends'}}),'Friends');
});
