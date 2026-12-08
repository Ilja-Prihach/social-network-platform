import type {PoolClient} from 'pg';
import {DatabaseService} from '../../infrastructure/database/database.service';
import type {MessageReactions} from './messaging.types';

export async function messageReactionSummaries(database:DatabaseService,ids:string[],actor:string,client?:PoolClient):Promise<Map<string,MessageReactions>>{
  const result=new Map<string,MessageReactions>(ids.map(id=>[id,{reactions:[],myReaction:null}]));if(!ids.length)return result;
  const {rows}=await (client??database.pool).query<{messageId:string;emoji:string;count:number;mine:boolean}>(`SELECT r.message_id AS "messageId",r.emoji,count(*)::int AS count,bool_or(r.account_id=$2) AS mine
   FROM message_reactions r JOIN messages m ON m.id=r.message_id JOIN accounts a ON a.id=r.account_id
   WHERE r.message_id=ANY($1::uuid[]) AND m.deleted_at IS NULL AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL
   GROUP BY r.message_id,r.emoji ORDER BY r.message_id,r.emoji`,[ids,actor]);
  for(const row of rows){const summary=result.get(row.messageId)!;summary.reactions.push({emoji:row.emoji,count:row.count});if(row.mine)summary.myReaction=row.emoji;}
  return result;
}

