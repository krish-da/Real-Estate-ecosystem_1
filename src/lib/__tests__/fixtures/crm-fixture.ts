import type { CrmData } from "@/modules/crm/types";

const t = "2026-12-22T09:00:00.000Z";
export const demoCrm: CrmData = {
  clients: [
    { id: "cli-a1", brokerId: "broker-a", name: "Rahul Mehta (Demo)", phone: "9811111111", email: "", notes: "Referred by past client.", createdAt: t },
    { id: "cli-a2", brokerId: "broker-a", name: "Priya Nair (Demo)", phone: "9822222222", email: "", notes: "", createdAt: t },
    { id: "cli-a3", brokerId: "broker-a", name: "Vikram Shah (Demo)", phone: "9833333333", email: "", notes: "Just exploring.", createdAt: t },
    { id: "cli-b1", brokerId: "broker-b", name: "Ananya Desai (Demo)", phone: "9844444444", email: "", notes: "Broker B client — Broker A must never see this.", createdAt: t },
  ],
  leads: [
    { id: "lead-a1", brokerId: "broker-a", clientId: "cli-a1", source: "whatsapp", stage: "qualified", notes: "", createdAt: t, updatedAt: t, lastContactedAt: "2026-12-22T08:00:00.000Z" },
    { id: "lead-a2", brokerId: "broker-a", clientId: "cli-a2", source: "portal", stage: "contacted", notes: "", createdAt: t, updatedAt: t, lastContactedAt: "2026-12-21T08:00:00.000Z" },
    { id: "lead-a3", brokerId: "broker-a", clientId: "cli-a3", source: "manual", stage: "new", notes: "Walk-in enquiry.", createdAt: t, updatedAt: t, lastContactedAt: null },
    { id: "lead-b1", brokerId: "broker-b", clientId: "cli-b1", source: "ads", stage: "visit_booked", notes: "", createdAt: t, updatedAt: t, lastContactedAt: "2026-12-22T08:00:00.000Z" },
  ],
  requirements: [
    { id: "req-a1-old", brokerId: "broker-a", clientId: "cli-a1", leadId: "lead-a1", type: "buy", budgetMin: 7000000, budgetMax: 8500000, areas: ["Wakad"], bhk: 2, furnishing: "any", timeline: "3_months", loanStatus: "applied", notes: "Earlier requirement (history).", createdAt: "2026-12-15T09:00:00.000Z" },
    { id: "req-a1", brokerId: "broker-a", clientId: "cli-a1", leadId: "lead-a1", type: "buy", budgetMin: 8500000, budgetMax: 9800000, areas: ["Hinjewadi", "Wakad"], bhk: 3, furnishing: "semi", timeline: "immediate", loanStatus: "pre_approved", notes: "Needs possession before March.", createdAt: t },
    { id: "req-a2", brokerId: "broker-a", clientId: "cli-a2", leadId: "lead-a2", type: "rent", budgetMin: 24000, budgetMax: 30000, areas: ["Wakad"], bhk: 2, furnishing: "fully", timeline: "1_month", loanStatus: "unknown", notes: "Family, immediate possession preferred.", createdAt: t },
    { id: "req-a3", brokerId: "broker-a", clientId: "cli-a3", leadId: "lead-a3", type: "buy", budgetMin: 0, budgetMax: 0, areas: [], bhk: null, furnishing: "any", timeline: "just_exploring", loanStatus: "unknown", notes: "", createdAt: t },
    { id: "req-b1", brokerId: "broker-b", clientId: "cli-b1", leadId: "lead-b1", type: "buy", budgetMin: 17000000, budgetMax: 19000000, areas: ["Baner"], bhk: 4, furnishing: "fully", timeline: "immediate", loanStatus: "cash_buyer", notes: "", createdAt: t },
  ],
  activities: [
    { id: "act-a1", brokerId: "broker-a", leadId: "lead-a1", kind: "message", body: "Lead enquired on WhatsApp.", createdAt: t },
    { id: "act-a2", brokerId: "broker-a", leadId: "lead-a2", kind: "call", body: "Called — wants fully furnished 2 BHK in Wakad.", createdAt: t },
    { id: "act-b1", brokerId: "broker-b", leadId: "lead-b1", kind: "system", body: "Site visit booked.", createdAt: t },
  ],
  tasks: [
    { id: "task-a1", brokerId: "broker-a", leadId: "lead-a1", title: "Send Hinjewadi 3 BHK details + book Sunday visit", dueDate: "2026-12-23", status: "open", createdAt: t },
    { id: "task-a2", brokerId: "broker-a", leadId: "lead-a2", title: "Follow up on Wakad rental", dueDate: "2026-12-24", status: "open", createdAt: t },
    { id: "task-b1", brokerId: "broker-b", leadId: "lead-b1", title: "Confirm Baner visit", dueDate: "2026-12-23", status: "open", createdAt: t },
  ],
};
