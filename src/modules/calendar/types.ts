export type AppointmentKind = "site_visit"| "call"| "meeting"| "follow_up";
export type AppointmentStatus = "scheduled"| "completed"| "cancelled"| "no_show";
export const APPOINTMENT_KINDS: { id: AppointmentKind; label: string; icon: string }[] = [
  { id: "site_visit", label: "Site visit", icon: ""},
  { id: "call", label: "Call", icon: ""},
  { id: "meeting", label: "Meeting", icon: ""},
  { id: "follow_up", label: "Follow-up", icon: ""},
];
export interface Appointment {
  id: string; brokerId: string; kind: AppointmentKind; status: AppointmentStatus;
  title: string; leadId: string | null; clientId: string | null; listingId: string | null;
  /** ISO instants (UTC). Display/entry is always Asia/Kolkata — see time.ts. */
  startsAt: string; endsAt: string; location: string; notes: string;
  /** Minutes before start to remind. Stored only in Phase 4 — sending arrives Phase 5/7. */
  reminderMinutes: number | null;
  createdAt: string; updatedAt: string;
}
export type AppointmentInput = Omit<Appointment, "id"| "brokerId"| "createdAt"| "updatedAt">;
export interface CalendarInsights {
  visitsThisWeek: number; appointmentsThisWeek: number; upcoming: number;
  completed: number; noShows: number; completionRate: number | null; noShowRate: number | null;
  hotLeadsWithoutVisit: number; busiestDay: string | null; busiestDayCount: number;
}
