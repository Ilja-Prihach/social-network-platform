import { PublicHttpError } from '../../shared/public-http-error';
import { messageFields, messageText, messagingId } from './messaging.validation';

const invalid = () => new PublicHttpError(400,'VALIDATION_ERROR','Check the group parameters');
export function groupTitle(value: unknown): string {
  const title=messageText(value).trim();
  if (!title || Array.from(title).length>100) throw invalid();
  return title;
}
export function groupProfileId(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value)<1 || Number(value)>2147483647) throw invalid();
  return Number(value);
}
export function groupProfileIds(value: unknown): number[] {
  if (!Array.isArray(value) || !value.length || value.length>99) throw invalid();
  const ids=value.map(groupProfileId);
  if (new Set(ids).size!==ids.length) throw invalid();
  return ids.sort((a,b)=>a-b);
}
export function groupVersion(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value)<0 || Number(value)>2147483647) throw invalid();
  return Number(value);
}
export function createGroupBody(body: unknown) {
  const fields=messageFields(body,['clientGroupId','title','memberProfileIds']);
  return {clientGroupId:messagingId(fields.clientGroupId),title:groupTitle(fields.title),memberProfileIds:groupProfileIds(fields.memberProfileIds)};
}
