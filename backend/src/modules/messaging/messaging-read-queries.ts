export const conversationPosition = "CASE WHEN c.kind='group' THEN GREATEST(COALESCE(last.created_at,c.created_at),self.joined_at) ELSE COALESCE(last.created_at,c.created_at) END";
// Every message read uses actor=$1 and the same membership predicate. Receipt
// rows are recipient-scoped; a group cannot multiply a message into N rows.
export const messageSelect = `SELECT m.id,m.conversation_id AS "conversationId",p.public_id AS "authorProfileId",
 p.user_name AS "authorName",p.avatar_upload_id AS "authorAvatarId",m.client_message_id AS "clientMessageId",m.text,m.version,
 to_char(m.edited_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "editedAt",
 to_char(m.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "deletedAt",
 to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
 CASE WHEN c.kind='direct' THEN to_char(r.delivered_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ELSE NULL END AS "deliveredAt",
 CASE WHEN c.kind='direct' THEN to_char(r.read_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ELSE NULL END AS "readAt",
 CASE WHEN m.author_id<>$1 THEN to_char(r.read_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ELSE NULL END AS "myReadAt",
 (SELECT count(*)::int FROM message_receipts rr JOIN accounts ra ON ra.id=rr.recipient_id JOIN profiles rp ON rp.account_id=rr.recipient_id
  WHERE rr.message_id=m.id AND rr.recipient_id<>m.author_id AND rr.read_at IS NOT NULL AND ra.blocked_at IS NULL AND ra.email_verified_at IS NOT NULL) AS "readCount"
 FROM messages m JOIN conversations c ON c.id=m.conversation_id
 JOIN conversation_members viewer ON viewer.conversation_id=c.id AND viewer.account_id=$1 AND viewer.left_at IS NULL
 JOIN profiles p ON p.account_id=m.author_id LEFT JOIN direct_conversations dc ON dc.id=c.id
 LEFT JOIN message_receipts r ON r.message_id=m.id AND r.recipient_id=CASE WHEN c.kind='direct' AND m.author_id=$1 THEN CASE WHEN dc.first_account_id=$1 THEN dc.second_account_id ELSE dc.first_account_id END ELSE $1 END
 WHERE c.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)`;

export const conversationSelect = `SELECT c.id,c.kind,c.title,c.version,
 pref.hidden_at AS "hiddenAt",pref.mute_until AS "muteUntil",COALESCE(pref.muted_forever,false) AS "mutedForever",pref.pinned_at AS "pinnedAt",
 p.public_id AS "profileId",p.user_name AS "userName",p.avatar_upload_id AS "avatarId",
 owner.public_id AS "ownerProfileId",c.avatar_upload_id AS "groupAvatarId",c.owner_account_id=$1 AS "isOwner",
 (SELECT count(*)::int FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.left_at IS NULL) AS "memberCount",
 to_char(c.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
 to_char(${conversationPosition} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS position,
 (SELECT count(*)::int FROM message_receipts r JOIN messages um ON um.id=r.message_id WHERE um.conversation_id=c.id AND r.recipient_id=$1 AND r.read_at IS NULL
  AND um.deleted_at IS NULL AND (c.kind='direct' OR um.created_at>=self.joined_at) AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=um.id AND h.account_id=$1)) AS "unreadCount",
 to_char(last.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "lastDeletedAt",
 CASE WHEN last.text ~ '[^[:space:]]' THEN NULL ELSE (SELECT u.kind FROM message_attachments la JOIN message_uploads u ON u.id=la.upload_id WHERE la.message_id=last.id ORDER BY la.position LIMIT 1) END AS "lastKind",
 last.id AS "lastId",CASE WHEN last.text ~ '[^[:space:]]' THEN last.text ELSE (SELECT u.filename FROM message_attachments la JOIN message_uploads u ON u.id=la.upload_id WHERE la.message_id=last.id ORDER BY la.position LIMIT 1) END AS "lastText",last.author_id=$1 AS "lastOwn",
 to_char(last.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "lastCreatedAt"
 FROM conversations c JOIN conversation_members self ON self.conversation_id=c.id AND self.account_id=$1 AND self.left_at IS NULL
 LEFT JOIN conversation_preferences pref ON pref.conversation_id=c.id AND pref.account_id=$1
 LEFT JOIN direct_conversations dc ON dc.id=c.id
 LEFT JOIN profiles p ON p.account_id=CASE WHEN dc.first_account_id=$1 THEN dc.second_account_id ELSE dc.first_account_id END
 LEFT JOIN profiles owner ON owner.account_id=c.owner_account_id
 LEFT JOIN LATERAL (SELECT id,text,author_id,created_at,deleted_at FROM messages lm
  WHERE conversation_id=c.id AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=lm.id AND h.account_id=$1) ORDER BY created_at DESC,id DESC LIMIT 1) last ON true
 WHERE c.deleted_at IS NULL`;
