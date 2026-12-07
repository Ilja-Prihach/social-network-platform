import { REACTION_EMOJIS, type ReactionEmoji } from '../../shared/reaction-emoji';
import { PublicHttpError } from '../../shared/public-http-error';

export function reactionEmoji(body: unknown): ReactionEmoji {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => key !== 'emoji') ||
    !REACTION_EMOJIS.some((emoji) => emoji === input.emoji)
  )
    throw invalid();
  return input.emoji as ReactionEmoji;
}

const invalid = () => new PublicHttpError(400, 'VALIDATION_ERROR', 'Choose an available reaction');
