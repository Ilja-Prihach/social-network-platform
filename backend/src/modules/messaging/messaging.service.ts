import { Injectable } from '@nestjs/common';
import { and, eq, or } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { directConversations, messages } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';

@Injectable()
export class MessagingService {
  constructor(private readonly database: DatabaseService) {}

  // Internal account IDs are resolved by the authenticated HTTP boundary in the next step.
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
    if (!text.trim() || Array.from(text).length > 10_000 || text.includes('\0'))
      throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Enter at most 10000 characters');
    return this.database.db.transaction(async (tx) => {
      const [conversation] = await tx
        .select({ id: directConversations.id })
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
      if (created) return created;
      const [previous] = await tx
        .select()
        .from(messages)
        .where(and(eq(messages.authorId, actorId), eq(messages.clientMessageId, clientMessageId)));
      if (!previous) throw new Error('Message conflict without a canonical row');
      if (previous.conversationId !== conversationId || previous.text !== text)
        throw new PublicHttpError(409, 'MESSAGE_ATTEMPT_CONFLICT', 'Retry the original message');
      return previous;
    });
  }
}
