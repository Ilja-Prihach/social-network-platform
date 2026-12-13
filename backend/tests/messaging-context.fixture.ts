import type { PushConfig } from '../src/config/push-config';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {createApp} from '../src/app/create-app';
import {MessagingService} from '../src/modules/messaging/messaging.service';

export async function messagingFixture(work:(fixture:{pool:Pool;app:Awaited<ReturnType<typeof createApp>>;actors:{id:string;profileId:number;cookie:string}[];conversationId:string;messages:MessagingService;request:(actor:number,method:string,path:string,body?:unknown,headers?:Record<string,string>)=>Promise<Response>})=>Promise<void>,push?:PushConfig){
 assert.ok(process.env.TEST_DATABASE_URL,'Use disposable PostgreSQL only');
 const admin=new Pool({connectionString:process.env.TEST_DATABASE_URL,max:1});
 const name=`message_context_${randomUUID().replaceAll('-','')}`,url=new URL(process.env.TEST_DATABASE_URL);url.pathname=`/${name}`;
 const directory=await mkdtemp(join(tmpdir(),'message-context-'));let created=false;let pool:Pool|undefined;let app:Awaited<ReturnType<typeof createApp>>|undefined;
 try{
  await admin.query(`CREATE DATABASE "${name}"`);created=true;pool=new Pool({connectionString:url.toString()});
  await migrate(drizzle({client:pool}),{migrationsFolder:resolve(process.cwd(),'migrations')});
  const actors:{id:string;profileId:number;cookie:string}[]=[];
  for(let i=0;i<3;i++){
   const {rows:[account]}=await pool.query('INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',[`Context${i}@example.test`]);
   const {rows:[profile]}=await pool.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2) RETURNING public_id',[account.id,`Context${i}`]);
   const secret=randomBytes(32).toString('base64url');await pool.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)',[account.id,createHash('sha256').update(secret).digest('hex')]);
   actors.push({id:account.id,profileId:profile.public_id,cookie:`session=${secret}`});
  }
  app=await createApp({push,databaseUrl:url.toString(),webOrigin:'http://localhost:3000',postImagesDirectory:directory,port:0,host:'127.0.0.1'});await app.listen(0,'127.0.0.1');const host=await app.getUrl();
  const messages=app.get(MessagingService),conversation=await messages.getOrCreate(actors[0].id,actors[1].id);
  const request=(actor:number,method:string,path:string,body?:unknown,headers:Record<string,string>={})=>fetch(`${host}/api/v1/messaging${path}`,{method,headers:{Cookie:actors[actor].cookie,Origin:'http://localhost:3000','X-CSRF-Protection':'1','X-Expected-Viewer':actors[actor].id,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
  await work({pool,app,actors,conversationId:conversation.id,messages,request});
 }finally{await app?.close();await pool?.end();if(created)await admin.query(`DROP DATABASE "${name}"`);await admin.end();await rm(directory,{recursive:true,force:true});}
}
