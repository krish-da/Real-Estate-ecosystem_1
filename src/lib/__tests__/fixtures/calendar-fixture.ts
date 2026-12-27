import type { Appointment } from "@/modules/calendar/types";
import { addDaysKey, istDateKey, istToIso } from "@/modules/calendar/time";

export function demoAppointments(now = new Date()): Appointment[] {
  const t = istDateKey(now); const created = now.toISOString();
  const mk = (id: string, brokerId: string, dayOffset: number, time: string, durMin: number,
    kind: Appointment["kind"], status: Appointment["status"], title: string,
    leadId: string | null, clientId: string | null, listingId: string | null, location: string): Appointment => {
    const startsAt = istToIso(addDaysKey(t, dayOffset), time);
    return { id, brokerId, kind, status, title, leadId, clientId, listingId, startsAt,
      endsAt: new Date(Date.parse(startsAt) + durMin * 60000).toISOString(),
      location, notes: "Test appointment fixture.", reminderMinutes: 60, createdAt: created, updatedAt: created };
  };
  return [
    mk("appt-a1", "broker-a", -3, "11:00", 60, "site_visit", "completed", "Site visit — Rahul Mehta", "lead-a1", "cli-a1", "lst-a1", "Hinjewadi Phase 2"),
    mk("appt-a2", "broker-a", -1, "17:00", 30, "call", "no_show", "Call — Priya Nair", "lead-a2", "cli-a2", null, "Phone"),
    mk("appt-a3", "broker-a", 0, "12:00", 30, "follow_up", "scheduled", "Follow-up — Vikram Shah", "lead-a3", "cli-a3", null, "WhatsApp / phone"),
    mk("appt-a4", "broker-a", 1, "11:00", 60, "site_visit", "scheduled", "Site visit — Rahul Mehta", "lead-a1", "cli-a1", "lst-a1", "Hinjewadi Phase 2"),
    mk("appt-a5", "broker-a", 2, "16:00", 45, "site_visit", "scheduled", "Rental visit — Priya Nair", "lead-a2", "cli-a2", "lst-a2", "Wakad"),
    mk("appt-a6", "broker-a", 4, "10:30", 45, "meeting", "scheduled", "Owner meeting — Hinjewadi listing", null, null, "lst-a1", "Office"),
    mk("appt-b1", "broker-b", 1, "11:00", 60, "site_visit", "scheduled", "Site visit — Ananya Desai", "lead-b1", "cli-b1", "lst-b1", "Baner"),
    mk("appt-b2", "broker-b", -2, "15:00", 60, "site_visit", "completed", "Site visit — Ananya Desai", "lead-b1", "cli-b1", "lst-b1", "Baner"),
  ];
}
