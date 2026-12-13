import { sql } from 'drizzle-orm';

// Both Drizzle append and native-client forward execute this inside their existing transaction.
const start = `INSERT INTO push_deliveries(notice_id,subscription_id,created_at,expires_at)
  SELECT n.id,p.id,clock_timestamp(),clock_timestamp()+interval '5 minutes'
  FROM notifications n JOIN push_subscriptions p ON p.account_id=n.recipient_id
  JOIN sessions s ON s.id=p.session_id AND s.account_id=p.account_id
  JOIN accounts a ON a.id=p.account_id
  WHERE n.kind='message' AND p.revoked_at IS NULL AND s.revoked_at IS NULL
  AND s.expires_at>clock_timestamp() AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL AND n.id=`;
const end = ' ON CONFLICT(notice_id,subscription_id) DO NOTHING';
export const pushEnqueueSql = (noticeId: number) => sql`${sql.raw(start)}${noticeId}${sql.raw(end)}`;
export const pushEnqueueQuery = (noticeId: number) => ({ text: start+'$1'+end, values: [noticeId] });
