import type { InboxData } from "@/modules/messaging/types";

const t = "2026-12-22T08:00:00.000Z";
export const demoInbox: InboxData = {
  conversations: [
    { id: "conv-a1", brokerId: "broker-a", leadId: "lead-a1", clientId: "cli-a1", channel: "whatsapp",
      customerPhone: "9811111111", humanTakeover: false, optedOut: false, lastMessageAt: t, createdAt: t },
    { id: "conv-a2", brokerId: "broker-a", leadId: "lead-a2", clientId: "cli-a2", channel: "whatsapp",
      customerPhone: "9822222222", humanTakeover: false, optedOut: false, lastMessageAt: t, createdAt: t },
    { id: "conv-b1", brokerId: "broker-b", leadId: "lead-b1", clientId: "cli-b1", channel: "whatsapp",
      customerPhone: "9844444444", humanTakeover: false, optedOut: false, lastMessageAt: t, createdAt: t },
  ],
  messages: [
    { id: "msg-a1-1", brokerId: "broker-a", conversationId: "conv-a1", leadId: "lead-a1", direction: "inbound",
      sender: "customer", body: "Hi, looking for a 3 BHK in Hinjewadi, budget up to 98 lakh. Loan pre-approved, need immediately.",
      status: "received", externalId: "", createdAt: t },
    { id: "msg-a1-2", brokerId: "broker-a", conversationId: "conv-a1", leadId: "lead-a1", direction: "outbound",
      sender: "agent", body: "Hi Rahul, thanks for messaging Sharma Properties.\nNoted your requirement: buy 3 BHK in Hinjewadi up to ₹98,00,000.",
      status: "simulated", externalId: "", createdAt: t },
    { id: "msg-a2-1", brokerId: "broker-a", conversationId: "conv-a2", leadId: "lead-a2", direction: "inbound",
      sender: "customer", body: "Namaste, Wakad mein 2 BHK rent par chahiye, fully furnished, budget 30k tak.",
      status: "received", externalId: "", createdAt: t },
    { id: "msg-b1-1", brokerId: "broker-b", conversationId: "conv-b1", leadId: "lead-b1", direction: "inbound",
      sender: "customer", body: "Hello, interested in the 4 BHK in Baner. Cash buyer.",
      status: "received", externalId: "", createdAt: t },
  ],
  agentRuns: [
    { id: "run-a1", brokerId: "broker-a", conversationId: "conv-a1", leadId: "lead-a1", agent: "orchestrator",
      status: "ok", summary: "Qualified requirement, suggested 1 matched listing.", createdAt: t },
  ],
};
