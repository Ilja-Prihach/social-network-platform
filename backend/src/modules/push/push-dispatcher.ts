import { Inject, Injectable, type OnModuleInit, type BeforeApplicationShutdown } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import type { PushConfig } from '../../config/push-config';
import { PUSH_CONFIG } from './push-http-access';
import { PushTransport } from './push-transport';
import { eligiblePush } from './push-eligibility';
@Injectable()
export class PushDispatcher implements OnModuleInit,BeforeApplicationShutdown {
  readonly transport:PushTransport;
  private timer?:ReturnType<typeof setInterval>;
  private running:Promise<void>|null=null;
  private stopping=false;
  constructor(private readonly database:DatabaseService,@Inject(PUSH_CONFIG) private readonly config:PushConfig|null){this.transport=new PushTransport(config??undefined);}
  onModuleInit(){this.timer=setInterval(()=>{void this.drain().catch(()=>undefined);},this.config?1000:60000);this.timer.unref();}
  async beforeApplicationShutdown(){this.stopping=true;clearInterval(this.timer);await this.running?.catch(()=>undefined);}
  async drain(){
    if(this.stopping)return;
    if(this.running)return this.running;
    this.running=this.batch();
    try{await this.running;}finally{this.running=null;}
  }
  private async batch(){
    const pool=this.database.pool;
    await pool.query(`UPDATE push_deliveries SET status='failed',lease_token=NULL,lease_until=NULL
      WHERE id IN(SELECT id FROM push_deliveries WHERE status IN ('pending','leased') AND (expires_at<=clock_timestamp() OR (attempts>=3 AND COALESCE(lease_until,'-infinity')<=clock_timestamp())) FOR UPDATE SKIP LOCKED LIMIT 20)`);
    await pool.query(`DELETE FROM push_deliveries WHERE id IN(SELECT id FROM push_deliveries WHERE status IN('sent','failed','cancelled') AND created_at<clock_timestamp()-interval '1 day' LIMIT 20)`);
    if(!this.config)return;
    const {rows}=await pool.query<{id:string;leaseToken:string;attempts:number}>(`UPDATE push_deliveries d SET status='leased',attempts=d.attempts+1,
      lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds'
      WHERE d.id IN(SELECT id FROM push_deliveries WHERE expires_at>clock_timestamp() AND attempts<3
        AND ((status='pending' AND next_attempt_at<=clock_timestamp()) OR (status='leased' AND lease_until<=clock_timestamp()))
        ORDER BY next_attempt_at,id FOR UPDATE SKIP LOCKED LIMIT 20)
      RETURNING d.id,d.lease_token AS "leaseToken",d.attempts`);
    for(let offset=0;offset<rows.length;offset+=4){
      await Promise.allSettled(rows.slice(offset,offset+4).map(async job=>{
        const candidate=await eligiblePush(pool,job.id,undefined,job.leaseToken);
        if(!candidate){await this.finish(job,'cancelled');return;}
        const result=await this.transport.send({endpoint:candidate.endpoint,keys:{p256dh:candidate.publicKey,auth:candidate.authKey}},job.id,candidate.ttl);
        if(result.kind==='gone')await pool.query('UPDATE push_subscriptions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=$1',[candidate.subscriptionId]);
        if(result.kind==='retry'&&job.attempts<3){
          await pool.query(`UPDATE push_deliveries SET status='pending',next_attempt_at=clock_timestamp()+($3::int*interval '1 second'),lease_token=NULL,lease_until=NULL
            WHERE id=$1 AND lease_token=$2 AND status='leased'`,[job.id,job.leaseToken,Math.min(300,Math.max(result.afterSeconds,30*2**(job.attempts-1)))]);
        }else await this.finish(job,result.kind==='sent'?'sent':result.kind==='disabled'?'cancelled':'failed');
      }));
    }
  }
  private async finish(job:{id:string;leaseToken:string},status:string){await this.database.pool.query("UPDATE push_deliveries SET status=$3,lease_until=NULL,lease_token=NULL WHERE id=$1 AND lease_token=$2 AND status='leased'",[job.id,job.leaseToken,status]);}
}
