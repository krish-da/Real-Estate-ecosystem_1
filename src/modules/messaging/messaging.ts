import { TenantIsolationError } from "@/lib/listings";
import type { Conversation, InboxData, Message } from "./types";
/** Tenant isolation for inbox: every read/write scoped by brokerId. */
export const conversationsForBroker = (d: InboxData, b: string) =>
  d.conversations.filter(c => c.brokerId === b).sort((x, y) => y.lastMessageAt.localeCompare(x.lastMessageAt));
export const messagesForConversation = (d: InboxData, b: string, conversationId: string) =>
  d.messages.filter(m => m.brokerId === b && m.conversationId === conversationId)
    .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
export const getConversationForBroker = (d: InboxData, b: string, id: string) =>
  d.conversations.find(c => c.id === id && c.brokerId === b);
function assertOwn(d: InboxData, b: string, id: string): Conversation {
  const c = d.conversations.find(x => x.id === id);
  if (!c) throw new TenantIsolationError("conversation not found");
  if (c.brokerId !== b) throw new TenantIsolationError("Broker cannot access another broker's conversation");
  return c;
}
export function setHumanTakeover(d: InboxData, b: string, id: string, on: boolean): InboxData {
  assertOwn(d, b, id);
  return { ...d, conversations: d.conversations.map(c => c.id === id ? { ...c, humanTakeover: on } : c) };
}
export function setOptedOut(d: InboxData, b: string, id: string, on: boolean): InboxData {
  assertOwn(d, b, id);
  return { ...d, conversations: d.conversations.map(c => c.id === id ? { ...c, optedOut: on } : c) };
}
export function appendMessage(d: InboxData, b: string, msg: Message): InboxData {
  assertOwn(d, b, msg.conversationId);
  return { ...d, messages: [...d.messages, { ...msg, brokerId: b }],
    conversations: d.conversations.map(c => c.id === msg.conversationId ? { ...c, lastMessageAt: msg.createdAt } : c) };
}
/** Agent reply cap: protects cost + customers from loops. */
export const MAX_AGENT_REPLIES_PER_DAY = 20;
export function agentRepliesToday(d: InboxData, conversationId: string, now: Date): number {
  const day = now.toISOString().slice(0, 10);
  return d.messages.filter(m => m.conversationId === conversationId && m.sender === "agent"
    && m.createdAt.slice(0, 10) === day).length;
}
