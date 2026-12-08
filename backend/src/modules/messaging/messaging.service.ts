import { Injectable } from '@nestjs/common';
import { and, eq, or } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { directConversations, messages, messageReceipts, notifications, profiles } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { MessagingEventsService } from './messaging-events.service';
import { messageText } from './messaging.validation';

@Injectable()
export class MessagingService {
  constructor(
    private readonly database: DatabaseService,
    private readonly notificationEvents: NotificationEventsService,
    private readonly events: MessagingEventsService,
  ) {}

  // Internal account IDs come from the authenticated HTTP boundary, never from request bodies.
  async getOrCreate(actorId: string, peerId: string) {
    if (actorId === peerId)
      throw new PublicHttpError(400, 'INVALID_RECIPIENT', 'Select another user');
    const [firstAccountId, secondAccountId] = [actorId, peerId].sort();
    return this.database.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(directConversations)
        .values({ firstAccountId, secondAccountId })
        .onConflictDoNothing({
          target: [directConversations.firstAccountId, directConversations.secondAccountId],
        })
        .returning();
      if (created) return created;
      const [existing] = await tx
        .select()
        .from(directConversations)
        .where(
          and(
            eq(directConversations.firstAccountId, firstAccountId),
            eq(directConversations.secondAccountId, secondAccountId),
          ),
        );
      if (!existing) throw new Error('Conversation conflict without a canonical row');
      return existing;
    });
  }

  async append(actorId: string, conversationId: string, clientMessageId: string, text: string) {
    messageText(text);
    const result = await this.database.db.transaction(async (tx) => {
      const [conversation] = await tx
        .select()
        .from(directConversations)
        .where(
          and(
            eq(directConversations.id, conversationId),
            or(
              eq(directConversations.firstAccountId, actorId),
              eq(directConversations.secondAccountId, actorId),
            ),
          ),
        );
      if (!conversation)
        throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
      const [created] = await tx
        .insert(messages)
        .values({ conversationId, authorId: actorId, clientMessageId, text })
        .onConflictDoNothing({ target: [messages.authorId, messages.clientMessageId] })
        .returning();
      if (created) {
        const recipientId = conversation.firstAccountId === actorId ? conversation.secondAccountId : conversation.firstAccountId;
        await tx.insert(messageReceipts).values({ messageId: created.id, recipientId });
        const [profile] = await tx.select({ userName: profiles.userName }).from(profiles).where(eq(profiles.accountId, actorId));
        if (!profile) throw new Error('Message author profile is missing');
        const [notice] = await tx.insert(notifications).values({
          kind: 'message', actorId, recipientId, actorName: profile.userName, messageId: created.id,
        }).returning({ id: notifications.id });
        return { message: created, noticeId: notice.id, recipientId };
      }
      const [previous] = await tx
        .select()
        .from(messages)
        .where(and(eq(messages.authorId, actorId), eq(messages.clientMessageId, clientMessageId)));
      if (!previous) throw new Error('Message conflict without a canonical row');
      if (previous.conversationId !== conversationId || previous.text !== text)
        throw new PublicHttpError(409, 'MESSAGE_ATTEMPT_CONFLICT', 'Retry the original message');
      return { message: previous, noticeId: null, recipientId: null };
    });
    if (result.recipientId && result.noticeId !== null) {
      this.notificationEvents.changed(result.recipientId, result.noticeId);
      this.events.changed([actorId, result.recipientId], conversationId);
    }
    return result.message;
  }
}
