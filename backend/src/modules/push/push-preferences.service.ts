import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { messageFields } from '../messaging/messaging.validation';
@Injectable()
export class PushPreferencesService {
  constructor(private readonly database: DatabaseService) {}
  async get(accountId: string): Promise<{showPreview:boolean;version:number}> {
    const { rows } = await this.database.pool.query('SELECT show_preview AS "showPreview",version FROM push_preferences WHERE account_id=$1',[accountId]);
    return rows[0] ?? {showPreview:false,version:0};
  }
  async save(accountId:string,body:unknown) {
    const input=messageFields(body,['showPreview','expectedVersion']);
    if (typeof input.showPreview!=='boolean'||!Number.isSafeInteger(input.expectedVersion)||Number(input.expectedVersion)<0)
      throw new PublicHttpError(400,'VALIDATION_ERROR','Check notification settings');
    const client=await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO push_preferences(account_id) VALUES($1) ON CONFLICT DO NOTHING',[accountId]);
      const {rows}=await client.query(`UPDATE push_preferences SET show_preview=$2,version=version+1 WHERE account_id=$1 AND version=$3 RETURNING show_preview AS "showPreview",version`,[accountId,input.showPreview,input.expectedVersion]);
      if(!rows[0])throw new PublicHttpError(409,'PUSH_PREFERENCES_CONFLICT','Reload notification settings');
      await client.query('COMMIT');return rows[0] as {showPreview:boolean;version:number};
    } catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }
}
