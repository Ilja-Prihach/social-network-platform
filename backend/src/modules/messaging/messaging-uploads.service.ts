import type { PoolClient } from 'pg';
import { Injectable } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { AttachmentStorage } from './attachment-storage';
import { reserveAttachment, validateAttachment } from './attachment-validation';
interface UploadRow {
  id: string;
  owner_id: string;
  conversation_id: string;
  filename: string;
  expected_size: number;
  ready: boolean;
  kind: 'image' | 'video' | 'file' | 'voice' | null;
  duration_ms: number | null;
  waveform: number[] | null;
  mime_type: string | null;
  file_size: number | null;
  width: number | null;
  height: number | null;
  claimed_at: Date | null;
  expires_at: Date;
}
const missing = () => new PublicHttpError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');
function dto(row: UploadRow) {
  return {
    id: row.id,
    filename: row.filename,
    size: row.file_size ?? row.expected_size,
    ready: row.ready,
    kind: row.kind,
    mimeType: row.mime_type,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    waveform: row.waveform,
  };
}
@Injectable()
export class MessagingUploadsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly storage: AttachmentStorage,
  ) {}
  private async member(actor: string, id: string, client?: PoolClient) {
    const result = await (client ?? this.database.pool).query(
      'SELECT 1 FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE c.id=$1 AND cm.account_id=$2 AND cm.left_at IS NULL AND c.deleted_at IS NULL',
      [id, actor],
    );
    if (!result.rows.length) throw missing();
  }
  async reserve(actor: string, conversation: string, body: unknown) {
    const input = reserveAttachment(body);
    await this.member(actor, conversation);
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const {
        rows: [known],
      } = await client.query<UploadRow>('SELECT * FROM message_uploads WHERE id=$1', [input.id]);
      if (!known) {
        await client.query('SELECT id FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [actor]);
        const {
          rows: [count],
        } = await client.query<{ count: number }>(
          'SELECT count(*)::int AS count FROM message_uploads WHERE owner_id=$1 AND claimed_at IS NULL AND expires_at>clock_timestamp()',
          [actor],
        );
        if (count.count >= 20)
          throw new PublicHttpError(
            409,
            'ATTACHMENT_UPLOAD_LIMIT',
            'Remove unused uploads before uploading more',
          );
        await client.query(
          'INSERT INTO message_uploads(id,owner_id,conversation_id,filename,expected_size,waveform) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING',
          [input.id, actor, conversation, input.name, input.size, input.waveform],
        );
      }
      const {
        rows: [row],
      } = await client.query<UploadRow>('SELECT * FROM message_uploads WHERE id=$1', [input.id]);
      if (!row || row.owner_id !== actor) throw missing();
      if (
        row.conversation_id !== conversation ||
        row.filename !== input.name ||
        row.expected_size !== input.size ||
        JSON.stringify(row.waveform) !== JSON.stringify(input.waveform)
      )
        throw new PublicHttpError(409, 'ATTACHMENT_UPLOAD_CONFLICT', 'Retry the original upload');
      await this.member(actor,row.conversation_id,client);
      await client.query('COMMIT');
      return dto(row);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  async status(actor: string, id: string) {
    const {
      rows: [row],
    } = await this.database.pool.query<UploadRow>(
      'SELECT * FROM message_uploads WHERE id=$1 AND owner_id=$2',
      [id, actor],
    );
    if (!row) throw missing();
    await this.member(actor, row.conversation_id);
    return dto(row);
  }
  async receive(actor: string, id: string, request: IncomingMessage) {
    if (request.headers['content-type']?.split(';')[0] !== 'application/octet-stream')
      throw new PublicHttpError(
        415,
        'INVALID_ATTACHMENT_BODY',
        'Binary attachment data is required',
      );
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const {
        rows: [row],
      } = await client.query<UploadRow>(
        'SELECT * FROM message_uploads WHERE id=$1 AND owner_id=$2 FOR UPDATE',
        [id, actor],
      );
      if (!row) throw missing();
      await this.member(actor, row.conversation_id, client);
      if (row.ready) {
        request.resume();
        await client.query('COMMIT');
        return dto(row);
      }
      if (row.claimed_at || row.expires_at.getTime() <= Date.now()) throw missing();
      const length = request.headers['content-length'];
      if (length !== undefined && Number(length) !== row.expected_size)
        throw new PublicHttpError(
          400,
          'ATTACHMENT_INCOMPLETE',
          'The declared attachment size does not match',
        );
      const metadata = await this.storage.receive(id, request, row.expected_size, (input, output) =>
        validateAttachment(row.filename, input, output),
      );
      const {
        rows: [ready],
      } = await client.query<UploadRow>(
        'UPDATE message_uploads SET ready=true,kind=$2,mime_type=$3,file_size=$4,width=$5,height=$6,duration_ms=$7 WHERE id=$1 RETURNING *',
        [id, metadata.kind, metadata.mimeType, metadata.fileSize, metadata.width, metadata.height, metadata.durationMs ?? null],
      );
      await this.member(actor,row.conversation_id,client);
      await client.query('COMMIT');
      return dto(ready);
    } catch (error) {
      await client.query('ROLLBACK');
      // A COMMIT failure can mean its acknowledgement was lost. Keep the immutable file:
      // a successful ready row still needs it; otherwise expiry cleanup or a retry reclaims it.
      throw error;
    } finally {
      client.release();
    }
  }
  async remove(actor: string, id: string) {
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const {
        rows: [row],
      } = await client.query<UploadRow>(
        'SELECT * FROM message_uploads WHERE id=$1 AND owner_id=$2 FOR UPDATE',
        [id, actor],
      );
      if (!row) {
        await client.query('COMMIT');
        return { ok: true };
      }
      await this.member(actor, row.conversation_id, client);
      if (row.claimed_at)
        throw new PublicHttpError(
          409,
          'ATTACHMENT_ALREADY_SENT',
          'The attachment is already part of a message',
        );
      await this.storage.remove(id);
      await client.query('DELETE FROM message_uploads WHERE id=$1', [id]);
      await client.query('COMMIT');
      return { ok: true };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
