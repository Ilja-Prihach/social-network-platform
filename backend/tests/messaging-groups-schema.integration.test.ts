import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

test('group migration preserves direct identities, history and references on upgrade', async () => {
  assert.ok(process.env.TEST_DATABASE_URL,'Use disposable PostgreSQL only');
  const admin=new Pool({connectionString:process.env.TEST_DATABASE_URL,max:1});
  const name=`groups_schema_${randomUUID().replaceAll('-','')}`,url=new URL(process.env.TEST_DATABASE_URL);url.pathname=`/${name}`;
  const folder=await mkdtemp(join(tmpdir(),'groups-schema-migrations-'));
  let pool:Pool|undefined,created=false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);created=true;
    pool=new Pool({connectionString:url.toString()});
    const journal=JSON.parse(await readFile(resolve('migrations/meta/_journal.json'),'utf8'));
    const previous={...journal,entries:journal.entries.filter((entry:{idx:number})=>entry.idx<25)};
    await mkdir(join(folder,'meta'));
    await writeFile(join(folder,'meta/_journal.json'),JSON.stringify(previous));
    for(const entry of previous.entries)await copyFile(resolve('migrations',entry.tag+'.sql'),join(folder,entry.tag+'.sql'));
    await migrate(drizzle({client:pool}),{migrationsFolder:folder});
    const accounts=(await pool.query("INSERT INTO accounts(email) VALUES('group1@example.test'),('group2@example.test') RETURNING id")).rows.map(row=>row.id).sort();
    const {rows:[conversation]}=await pool.query('INSERT INTO direct_conversations(first_account_id,second_account_id) VALUES($1,$2) RETURNING id,created_at',accounts);
    const {rows:[message]}=await pool.query("INSERT INTO messages(conversation_id,author_id,client_message_id,text) VALUES($1,$2,$3,'Preserved history') RETURNING id",[conversation.id,accounts[0],randomUUID()]);
    await pool.query('INSERT INTO message_receipts(message_id,recipient_id) VALUES($1,$2)',[message.id,accounts[1]]);
    await pool.query('INSERT INTO conversation_preferences(account_id,conversation_id,muted_forever) VALUES($1,$2,true)',[accounts[0],conversation.id]);
    const uploadId=randomUUID();
    await pool.query("INSERT INTO message_uploads(id,owner_id,conversation_id,filename,expected_size) VALUES($1,$2,$3,'history.png',3)",[uploadId,accounts[0],conversation.id]);
    await pool.query('INSERT INTO message_attachments(message_id,upload_id,position) VALUES($1,$2,0)',[message.id,uploadId]);
    await pool.query('INSERT INTO conversation_message_pins(message_id,conversation_id,pinned_by) VALUES($1,$2,$3)',[message.id,conversation.id,accounts[0]]);
    const {rows:[reply]}=await pool.query("INSERT INTO messages(conversation_id,author_id,client_message_id,text,reply_to_id,forward_source_id) VALUES($1,$2,$3,'Reference', $4,$4) RETURNING id",[conversation.id,accounts[1],randomUUID(),message.id]);
    await migrate(drizzle({client:pool}),{migrationsFolder:resolve('migrations')});
    assert.ok((await pool.query("SELECT to_regclass('conversations') AS table_name")).rows[0].table_name,'common conversation root exists');
    assert.deepEqual((await pool.query('SELECT id,kind,created_at FROM conversations WHERE id=$1',[conversation.id])).rows,[{...conversation,kind:'direct'}]);
    assert.deepEqual((await pool.query('SELECT account_id FROM conversation_members WHERE conversation_id=$1 AND left_at IS NULL ORDER BY account_id',[conversation.id])).rows.map(row=>row.account_id),accounts);
    assert.equal((await pool.query('SELECT text FROM messages WHERE id=$1',[message.id])).rows[0].text,'Preserved history');
    assert.equal((await pool.query('SELECT muted_forever FROM conversation_preferences WHERE account_id=$1 AND conversation_id=$2',[accounts[0],conversation.id])).rows[0].muted_forever,true);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM message_receipts WHERE message_id=$1',[message.id])).rows[0].n,1);
    assert.equal((await pool.query('SELECT reply_to_id,forward_source_id FROM messages WHERE id=$1',[reply.id])).rows[0].forward_source_id,message.id);
    assert.equal((await pool.query('SELECT upload_id FROM message_attachments WHERE message_id=$1',[message.id])).rows[0].upload_id,uploadId);
    assert.equal((await pool.query('SELECT conversation_id FROM conversation_message_pins WHERE message_id=$1',[message.id])).rows[0].conversation_id,conversation.id);
    const foreignKeys=(await pool.query(`SELECT conrelid::regclass::text AS name FROM pg_constraint WHERE contype='f' AND confrelid='conversations'::regclass ORDER BY name`)).rows.map(row=>row.name);
    for(const expected of ['messages','message_uploads','conversation_preferences','conversation_message_pins','direct_conversations','conversation_members'])assert.ok(foreignKeys.includes(expected),expected);
    await assert.rejects(pool.query("INSERT INTO conversations(kind,title) VALUES('group','No owner')"),{code:'23514'});
  } finally {
    await pool?.end();if(created)await admin.query(`DROP DATABASE "${name}"`);await admin.end();await rm(folder,{recursive:true,force:true});
  }
});
