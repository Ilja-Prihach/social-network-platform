import type { Pool } from 'pg';
import type { PushActor } from './push-http-access';
export interface EligiblePush {
  id:string;subscriptionId:string;accountId:string;sessionId:string;endpoint:string;publicKey:string;authKey:string;
  locale:string;conversationId:string;sender:string;text:string|null;showPreview:boolean;ttl:number;
}
export async function eligiblePush(pool:Pick<Pool,'query'>, id:string, actor?:PushActor, leaseToken?:string, navigate=false):Promise<EligiblePush|null>{
  const {rows}=await pool.query<EligiblePush>(`SELECT d.id,p.id AS "subscriptionId",p.account_id AS "accountId",p.session_id AS "sessionId",
    p.endpoint,p.public_key AS "publicKey",p.auth_key AS "authKey",p.locale,m.conversation_id AS "conversationId",
    author.user_name AS sender,m.text,COALESCE(pref.show_preview,false) AS "showPreview",
    GREATEST(1,LEAST(300,ceil(extract(epoch FROM d.expires_at-clock_timestamp()))))::int AS ttl
    FROM push_deliveries d JOIN push_subscriptions p ON p.id=d.subscription_id
    JOIN sessions s ON s.id=p.session_id AND s.account_id=p.account_id
    JOIN accounts a ON a.id=p.account_id
    JOIN notifications n ON n.id=d.notice_id AND n.recipient_id=p.account_id AND n.kind='message'
    JOIN messages m ON m.id=n.message_id JOIN profiles author ON author.account_id=m.author_id
    JOIN conversations c ON c.id=m.conversation_id
    JOIN conversation_members cm ON cm.conversation_id=c.id AND cm.account_id=p.account_id AND cm.left_at IS NULL
    JOIN message_receipts r ON r.message_id=m.id AND r.recipient_id=p.account_id
    LEFT JOIN push_preferences pref ON pref.account_id=p.account_id
    WHERE d.id=$1 AND ($5::boolean OR (d.expires_at>clock_timestamp() AND d.status IN ('pending','leased','sent') AND r.read_at IS NULL))
    AND p.revoked_at IS NULL AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
    AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL AND m.deleted_at IS NULL AND c.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=p.account_id)
    AND NOT EXISTS(SELECT 1 FROM conversation_preferences cp WHERE cp.account_id=p.account_id AND cp.conversation_id=c.id
      AND (cp.hidden_at IS NOT NULL OR cp.muted_forever OR cp.mute_until>clock_timestamp()))
    AND ($2::uuid IS NULL OR (p.account_id=$2 AND p.session_id=$3))
    AND ($4::uuid IS NULL OR (d.status='leased' AND d.lease_token=$4 AND d.lease_until>clock_timestamp()))`,
    [id,actor?.accountId??null,actor?.sessionId??null,leaseToken??null,navigate]);
  return rows[0]??null;
}
