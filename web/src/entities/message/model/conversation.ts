import type {ConversationSummary} from './types';
export const conversationName=(value:ConversationSummary)=>value.kind==='direct'?value.peer.userName:value.group.title;
