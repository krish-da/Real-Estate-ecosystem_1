"use client";
import { useMemo, useState } from "react";
import { CalendarClock, MapPin } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  APPOINTMENT_KINDS,
  type Appointment,
  type AppointmentInput,
  type AppointmentStatus,
} from "@/modules/calendar/types";
import { findConflicts } from "@/modules/calendar/calendar";
import {
  addDaysKey,
  fmtIst,
  isoToIstInput,
  istInputToIso,
  istToIso,
  todayIstKey,
} from "@/modules/calendar/time";
import { clientsForBroker, leadsForBroker } from "@/modules/crm/crm";

export function defaultAppointmentInput(
  patch: Partial<AppointmentInput> = {}
): AppointmentInput {
  const startsAt = istToIso(addDaysKey(todayIstKey(), 1), "11:00");
  return {
    kind: "site_visit",
    status: "scheduled",
    title: "",
    leadId: null,
    clientId: null,
    listingId: null,
    startsAt,
    endsAt: new Date(Date.parse(startsAt) + 3600000).toISOString(),
    location: "",
    notes: "",
    reminderMinutes: 60,
    ...patch,
  };
}

export default function AppointmentForm({
  initial,
  editingId,
  onDone,
}: {
  initial: AppointmentInput;
  editingId?: string;
  onDone: () => void;
}) {
  const { broker, crm, listings, appointments, addAppointment, editAppointment } = useStore();
  const [f, setF] = useState<AppointmentInput>(initial);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  const leads = broker ? leadsForBroker(crm, broker.id) : [];
  const clients = broker ? clientsForBroker(crm, broker.id) : [];
  const conflicts = useMemo(
    () =>
      broker && f.status === "scheduled"
        ? findConflicts(appointments, broker.id, f.startsAt, f.endsAt, editingId)
        : [],
    [appointments, broker, f, editingId]
  );

  const set = (patch: Partial<AppointmentInput>) => setF({ ...f, ...patch });
  const inputCls =
    "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15";

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setErr("");
        if (!f.title.trim()) {
          setErr("Enter an appointment title.");
          return;
        }
        if (Date.parse(f.endsAt) <= Date.parse(f.startsAt)) {
          setErr("End time must be after start time.");
          return;
        }
        setSaving(true);
        try {
          if (editingId) await editAppointment(editingId, f);
          else await addAppointment(f);
          onDone();
        } catch (x) {
          setErr(x instanceof Error ? x.message : "Could not save appointment");
          setSaving(false);
        }
      }}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 className="text-base font-semibold text-slate-900">
          {editingId ? "Edit Appointment" : "Schedule Appointment"}{" "}
          <span className="text-xs font-normal text-slate-500">(IST / Asia/Kolkata)</span>
        </h3>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Appointment Type
          </label>
          <select
            value={f.kind}
            onChange={(e) => set({ kind: e.target.value as AppointmentInput["kind"] })}
            className={inputCls}
          >
            {APPOINTMENT_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Title *
          </label>
          <input
            required
            value={f.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="Site visit — Client Name"
            className={inputCls}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Starts (IST) *
          </label>
          <input
            type="datetime-local"
            required
            value={isoToIstInput(f.startsAt)}
            onChange={(e) => {
              const s = istInputToIso(e.target.value);
              set({
                startsAt: s,
                endsAt: new Date(
                  Math.max(Date.parse(f.endsAt), Date.parse(s) + 3600000)
                ).toISOString(),
              });
            }}
            className={inputCls}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Ends (IST) *
          </label>
          <input
            type="datetime-local"
            required
            value={isoToIstInput(f.endsAt)}
            onChange={(e) => set({ endsAt: istInputToIso(e.target.value) })}
            className={inputCls}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Lead / Client
          </label>
          <select
            value={f.leadId ?? ""}
            onChange={(e) => {
              const lead = leads.find((l) => l.id === e.target.value);
              set({ leadId: lead?.id ?? null, clientId: lead?.clientId ?? null });
            }}
            className={inputCls}
          >
            <option value="">None linked</option>
            {leads.map((l) => (
              <option key={l.id} value={l.id}>
                {clients.find((c) => c.id === l.clientId)?.name ?? l.id}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Property Listing
          </label>
          <select
            value={f.listingId ?? ""}
            onChange={(e) => set({ listingId: e.target.value || null })}
            className={inputCls}
          >
            <option value="">None linked</option>
            {listings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Location / Venue
          </label>
          <input
            value={f.location}
            onChange={(e) => set({ location: e.target.value })}
            placeholder="Project site gate, office, or phone"
            className={inputCls}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Reminder Lead Time
          </label>
          <select
            value={f.reminderMinutes ?? ""}
            onChange={(e) =>
              set({ reminderMinutes: e.target.value === "" ? null : Number(e.target.value) })
            }
            className={inputCls}
          >
            <option value="">No reminder</option>
            <option value={15}>15 minutes before</option>
            <option value={60}>1 hour before</option>
            <option value={1440}>1 day before</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Notes
        </label>
        <textarea
          rows={2}
          value={f.notes}
          onChange={(e) => set({ notes: e.target.value })}
          className={inputCls}
        />
      </div>

      {conflicts.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <strong>Calendar conflict:</strong> overlaps with{" "}
          {conflicts.map((c) => `“${c.title}” (${fmtIst(c.startsAt)})`).join(", ")}.
        </div>
      )}

      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {err}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
        >
          {saving ? "Saving…" : editingId ? "Save Changes" : "Book Appointment"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function AppointmentRow({
  a,
  onEdit,
}: {
  a: Appointment;
  onEdit?: (a: Appointment) => void;
}) {
  const { setAppointmentStatus } = useStore();
  const [busy, setBusy] = useState<AppointmentStatus | null>(null);
  const [err, setErr] = useState("");
  const kind = APPOINTMENT_KINDS.find((k) => k.id === a.kind);

  const statusTone =
    a.status === "completed"
      ? "text-[#0F766E]"
      : a.status === "no_show" || a.status === "cancelled"
        ? "text-red-700"
        : "text-slate-600";

  async function updateStatus(next: AppointmentStatus) {
    setBusy(next);
    setErr("");
    try {
      await setAppointmentStatus(a.id, next);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update appointment.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wider text-[#0F766E]">
              {kind?.label ?? a.kind}
            </span>
            <span className={`font-mono font-semibold uppercase ${statusTone}`}>
              · {a.status.replace("_", " ")}
            </span>
          </div>
          <p className="text-sm font-semibold text-slate-900">{a.title}</p>
          <p className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
              {fmtIst(a.startsAt)} → {fmtIst(a.endsAt)}
            </span>
            {a.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                {a.location}
              </span>
            )}
          </p>
          {a.notes && <p className="text-xs text-slate-600">{a.notes}</p>}
        </div>

        {a.status === "scheduled" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => updateStatus("completed")}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {busy === "completed" ? "Saving…" : "Done"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => updateStatus("no_show")}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {busy === "no_show" ? "Saving…" : "No-show"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => updateStatus("cancelled")}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {busy === "cancelled" ? "Saving…" : "Cancel"}
            </button>
            {onEdit && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => onEdit(a)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Edit
              </button>
            )}
          </div>
        )}
      </div>
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
          {err}
        </div>
      )}
    </div>
  );
}
