/** Phase 5 messaging types. A conversation is one WhatsApp-style thread
 * between one broker and one lead/client. Tenant isolation: brokerId on
 * every row, enforced in modules/messaging and by RLS in Postgres. */
import type { BookingState } from "@/modules/conversation/types";
export type { BookingState };
export type MessageDirection = "inbound" | "outbound";
export type MessageSender = "customer" | "agent" | "human" | "system";
export type MessageStatus = "received" | "simulated" | "queued" | "sent" | "failed";
export interface Conversation {
  id: string; brokerId: string; leadId: string; clientId: string;
  channel: "whatsapp"; customerPhone: string;
  /** true = broker took over; the agent must stay silent */
  humanTakeover: boolean;
  /** Phase 8 takeover metadata */
  takeoverReason?: string; takeoverAt?: string; takeoverBy?: string;
  /** true = customer opted out (STOP etc.); agent + marketing must stop */
  optedOut: boolean;
  /** Phase 6 conversational booking state (offered listings/slots, booking). */
  bookingState?: BookingState | null;
  lastMessageAt: string; createdAt: string;
}
export interface Message {
  id: string; brokerId: string; conversationId: string; leadId: string;
  direction: MessageDirection; sender: MessageSender; body: string;
  status: MessageStatus; externalId: string; createdAt: string;
  /** Phase 8 usage attribution */
  origin?: "responder" | "followup" | "manual" | "system" | "template_ack";
}
export interface AgentRun {
  id: string; brokerId: string; conversationId: string; leadId: string;
  agent: "responder" | "qualifier" | "orchestrator" | "followup" | "manager" | "booking" | "matcher";
  status: "ok" | "paused_takeover" | "opted_out" | "handoff" | "capped" | "error";
  summary: string; createdAt: string;
  /** Phase 8 audit metrics (estimated where noted in UI) */
  model?: string; tokensIn?: number; tokensOut?: number; costInr?: number;
  latencyMs?: number; inputSummary?: string; outputSummary?: string; toolActions?: string[];
}
export interface InboxData { conversations: Conversation[]; messages: Message[]; agentRuns: AgentRun[]; }
export const emptyInbox: InboxData = { conversations: [], messages: [], agentRuns: [] };
