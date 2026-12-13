import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { io,type Socket } from 'socket.io-client';
import { messagingFixture } from './messaging-context.fixture';

function next(socket:Socket,event:string):Promise<unknown>{
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{socket.off(event,done);reject(new Error('Missing group event: '+event));},3000);
    const done=(value:unknown)=>{clearTimeout(timer);resolve(value);};socket.once(event,done);
  });
}
const ack=(socket:Socket,event:string,body:unknown)=>new Promise<{ok:boolean;error?:{code:string}}>((resolve,reject)=>socket.timeout(3000).emit(event,body,(error:Error|null,value:{ok:boolean})=>error?reject(error):resolve(value)));

test('group typing fans out to members and an existing removed socket loses future access',async()=>messagingFixture(async({app,actors,request})=>{
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Live group',memberProfileIds:[actors[1].profileId,actors[2].profileId]})).json();
  const sockets:Socket[]=[];
  try{
    for(const actor of actors){
      const socket=io(await app.getUrl(),{path:'/api/v1/messaging/socket',addTrailingSlash:false,transports:['websocket'],autoConnect:false,reconnection:false,auth:{expectedViewer:actor.id},extraHeaders:{Cookie:actor.cookie,Origin:'http://localhost:3000'}});
      sockets.push(socket);const connected=next(socket,'connect');socket.connect();await connected;
    }
    const typing=next(sockets[2],'typing.changed');
    assert.equal((await ack(sockets[1],'typing.set',{conversationId:group.id,typing:true})).ok,true);
    assert.equal((await typing as {profileId:number}).profileId,actors[1].profileId);
    const control=next(sockets[1],'messaging.changed');
    await request(0,'DELETE',`/conversations/${group.id}/members/${actors[1].profileId}`);await control;
    assert.equal((await ack(sockets[1],'typing.set',{conversationId:group.id,typing:true})).ok,false);
    let leaked=0;sockets[1].on('messaging.changed',()=>{leaked++;});
    const remaining=next(sockets[2],'messaging.changed');
    await request(0,'POST',`/conversations/${group.id}/messages`,{clientMessageId:randomUUID(),text:'Members only'});await remaining;
    assert.equal(leaked,0);
  }finally{for(const socket of sockets)socket.disconnect();}
}));
