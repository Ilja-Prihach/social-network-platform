import { PublicHttpError } from '../../shared/public-http-error';
import { messageFields } from './messaging.validation';
export type PreferencePatch = {
  hidden?: boolean;
  mute?: null | 'forever' | { seconds: 3600 | 86400 } | { until: string };
  pinned?: boolean;
};
const invalid = () => new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the chat settings');
export function preferencePatch(body: unknown, now = Date.now()): PreferencePatch {
  const fields = messageFields(body, [], ['hidden', 'mute', 'pinned']);
  if (!Object.keys(fields).length) throw invalid();
  if ('pinned' in fields && typeof fields.pinned !== 'boolean') throw invalid();
  if ('hidden' in fields && typeof fields.hidden !== 'boolean') throw invalid();
  if ('mute' in fields && fields.mute !== null && fields.mute !== 'forever') {
    const mute = messageFields(fields.mute, [], ['seconds', 'until']);
    if (Object.keys(mute).length !== 1) throw invalid();
    if ('seconds' in mute) {
      if (mute.seconds !== 3600 && mute.seconds !== 86400) throw invalid();
    } else if (
      typeof mute.until !== 'string' ||
      mute.until.length > 40 ||
      !/^\d{4}-\d{2}-\d{2}T.*Z$/.test(mute.until) ||
      !Number.isFinite(Date.parse(mute.until)) ||
      Date.parse(mute.until) <= now
    )
      throw invalid();
  }
  return fields as PreferencePatch;
}
