import { Injectable } from '@nestjs/common';
import type { FileHandle } from 'node:fs/promises';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { AttachmentStorage } from './attachment-storage';
import { MessagingAccessService } from './messaging-access.service';
interface MediaRow {
  id: string;
  filename: string;
  kind: 'image' | 'video' | 'file' | 'voice';
  mime_type: string;
  file_size: number;
}
export interface PrivateMedia {
  file: FileHandle;
  filename: string;
  kind: MediaRow['kind'];
  mimeType: string;
  size: number;
}
const missing = () => new PublicHttpError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');
@Injectable()
export class MessagingMediaService {
  constructor(
    private readonly database: DatabaseService,
    private readonly storage: AttachmentStorage,
    private readonly access: MessagingAccessService,
  ) {}
  async read(
    actor: string,
    input: { upload: string } | { conversation: string; message: string; attachment: string },
  ): Promise<PrivateMedia> {
    const client = await this.database.pool.connect();
    let file: FileHandle | undefined;
    try {
      await client.query('BEGIN');
      let conversation:string;
      if('conversation' in input)conversation=input.conversation;
      else{
        const source=await client.query<{conversation_id:string}>('SELECT conversation_id FROM message_uploads WHERE id=$1 AND owner_id=$2',[input.upload,actor]);
        if(!source.rows[0])throw missing();
        conversation=source.rows[0].conversation_id;
      }
      // Membership changes lock the same root exclusively. Acquire its shared
      // lock before file/message locks, then recheck access after async open.
      await this.access.require(actor,conversation,client,'write');
      let row: MediaRow | undefined;
      if ('upload' in input) {
        const result = await client.query<MediaRow>(
          `SELECT u.* FROM message_uploads u JOIN conversations c ON c.id=u.conversation_id WHERE u.id=$1 AND u.owner_id=$2 AND u.ready AND u.claimed_at IS NULL AND u.expires_at>clock_timestamp() AND c.deleted_at IS NULL AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.account_id=$2 AND cm.left_at IS NULL) FOR SHARE OF u`,
          [input.upload, actor],
        );
        row = result.rows[0];
      } else {
        const result = await client.query<MediaRow>(
          `SELECT u.* FROM message_attachments a JOIN message_uploads u ON u.id=a.upload_id JOIN messages m ON m.id=a.message_id JOIN conversations c ON c.id=m.conversation_id
     WHERE a.id=$1 AND m.id=$2 AND m.conversation_id=$3 AND c.deleted_at IS NULL AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.account_id=$4 AND cm.left_at IS NULL) AND u.ready AND m.deleted_at IS NULL
     AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$4) FOR SHARE OF m,u`,
          [input.attachment, input.message, input.conversation, actor],
        );
        row = result.rows[0];
        if (
          row &&
          (
            await client.query(
              'SELECT 1 FROM message_hides WHERE message_id=$1 AND account_id=$2',
              [input.message, actor],
            )
          ).rows.length
        )
          throw missing();
      }
      if (!row) throw missing();
      try {
        file = await this.storage.open(row.id);
      } catch {
        throw missing();
      }
      await this.access.require(actor,conversation,client,'write');
      await client.query('COMMIT');
      return {
        file,
        filename: row.filename,
        kind: row.kind,
        mimeType: row.mime_type,
        size: row.file_size,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      await file?.close();
      if(error instanceof PublicHttpError&&error.getStatus()===404)throw missing();
      throw error;
    } finally {
      client.release();
    }
  }
}
