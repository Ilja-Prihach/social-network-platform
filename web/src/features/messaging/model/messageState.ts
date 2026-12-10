export type ReplySelection = { id: string; text: string; authorProfileId: number };
type Attempt = {
  id: string;
  text: string;
  revision: number;
  replyToId?: string;
  attachmentIds?: string[];
};
export interface DraftState {
  text: string;
  attachmentIds: string[];
  replyTo: ReplySelection | null;
  revision: number;
  attempt: Attempt | null;
  pending: boolean;
  failed: boolean;
}
export const emptyDraft = (): DraftState => ({
  text: '',
  attachmentIds: [],
  replyTo: null,
  revision: 0,
  attempt: null,
  pending: false,
  failed: false,
});
export const editDraft = (state: DraftState, text: string): DraftState => ({
  ...state,
  text,
  revision: state.revision + 1,
});
export function beginSend(state: DraftState, id: string): DraftState {
  if (
    state.pending ||
    (!state.attempt &&
      ((!state.text.trim() && !state.attachmentIds.length) ||
        Array.from(state.text).length > 10_000))
  )
    return state;
  return {
    ...state,
    pending: true,
    failed: false,
    attempt: state.attempt ?? {
      id,
      text: state.text,
      revision: state.revision,
      ...(state.attachmentIds.length ? { attachmentIds: [...state.attachmentIds] } : {}),
      ...(state.replyTo ? { replyToId: state.replyTo.id } : {}),
    },
  };
}
export function finishSend(state: DraftState, id: string): DraftState {
  if (state.attempt?.id !== id) return state;
  return {
    ...state,
    text: state.revision === state.attempt.revision ? '' : state.text,
    replyTo: state.revision === state.attempt.revision ? null : state.replyTo,
    attachmentIds: state.attachmentIds.filter((id) => !state.attempt?.attachmentIds?.includes(id)),
    attempt: null,
    pending: false,
    failed: false,
  };
}
export function failSend(state: DraftState, id: string, terminal = false): DraftState {
  return state.attempt?.id === id
    ? { ...state, pending: false, failed: true, attempt: terminal ? null : state.attempt }
    : state;
}
export function mergeMessages<T extends { id: string; createdAt: string }>(pages: T[][]): T[] {
  const unique = new Map(pages.flat().map((item) => [item.id, item]));
  return [...unique.values()].sort((a, b) =>
    a.createdAt === b.createdAt
      ? a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0
      : a.createdAt < b.createdAt
        ? -1
        : 1,
  );
}

export async function forActor<T>(
  actor: string,
  current: () => string | undefined,
  request: () => Promise<T>,
  invalidate: () => void,
): Promise<T> {
  const assertCurrent = () => {
    if (current() !== actor) throw new Error('Account changed');
  };
  assertCurrent();
  try {
    const result = await request();
    assertCurrent();
    return result;
  } catch (error) {
    if (current() === actor && error && typeof error === 'object' && 'status' in error) {
      const code =
        'data' in error &&
        error.data &&
        typeof error.data === 'object' &&
        'error' in error.data &&
        error.data.error &&
        typeof error.data.error === 'object' &&
        'code' in error.data.error
          ? error.data.error.code
          : null;
      if (error.status === 401 || (error.status === 409 && code === 'VIEWER_MISMATCH'))
        invalidate();
    }
    throw error;
  }
}

export function selectReply(state: DraftState, replyTo: ReplySelection | null): DraftState {
  return { ...state, replyTo, revision: state.revision + 1 };
}

export function draftAttachments(state: DraftState, ids: string[]): DraftState {
  return { ...state, attachmentIds: [...ids] };
}
