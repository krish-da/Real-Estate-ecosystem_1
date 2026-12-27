"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Calendar, CheckCircle2, MessageSquare, Play, ShieldAlert } from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import { ScoreText, requirementSummary } from "@/components/crm/LeadBits";
import RequirementFields, {
  emptyReq,
  reqFromForm,
  type ReqFormState,
} from "@/components/crm/RequirementFields";
import AppointmentForm, {
  AppointmentRow,
  defaultAppointmentInput,
} from "@/components/calendar/AppointmentForm";
import { useStore } from "@/lib/store";
import { formatInr } from "@/lib/listings";
import { LEAD_STAGES, type LeadStage } from "@/modules/crm/types";
import {
  activitiesForLead,
  currentRequirement,
  getClientForBroker,
  getLeadForBroker,
  requirementsForClient,
  tasksForBroker,
} from "@/modules/crm/crm";
import { scoreLead } from "@/modules/crm/scoring";
import { matchListings } from "@/modules/crm/matching";
import { appointmentsForLead } from "@/modules/calendar/calendar";
import type { AppointmentInput } from "@/modules/calendar/types";
import { followupsForLead } from "@/modules/followups/followups";
import { FOLLOWUP_LABELS } from "@/modules/followups/types";
import { fmtIst } from "@/modules/calendar/time";
import { handoverSummary } from "@/modules/ops/ops";

export default function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const {
    ready,
    broker,
    crm,
    listings,
    appointments,
    setLeadStage,
    addLeadNote,
    addClientRequirement,
    addLeadTask,
    toggleLeadTask,
    sendMatches,
    followups,
    cancelFollowupJob,
    inbox,
    takeover,
    handBack,
  } = useStore();

  const router = useRouter();
  const [sendNote, setSendNote] = useState("");
  const [note, setNote] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [due, setDue] = useState(new Date().toISOString().slice(0, 10));
  const [reqForm, setReqForm] = useState<ReqFormState>(emptyReq);
  const [showReq, setShowReq] = useState(false);
  const [bookForm, setBookForm] = useState<AppointmentInput | null>(null);
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const [takeoverReason, setTakeoverReason] = useState("Broker handling personally");
  const [actionError, setActionError] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function runAction(key: string, fn: () => Promise<unknown>): Promise<boolean> {
    setBusyKey(key);
    setActionError("");
    try {
      await fn();
      return true;
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Action failed. Please try again.");
      return false;
    } finally {
      setBusyKey(null);
    }
  }

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  if (!ready || !broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading lead profile…</p>
      </div>
    );
  }

  const lead = getLeadForBroker(crm, broker.id, id);
  if (!lead) {
    return (
      <DashboardShell>
        <div className="max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="text-base font-semibold text-amber-950">Lead not found</h2>
          <p className="mt-1 text-sm text-amber-800">
            This lead is not in your brokerage workspace.
          </p>
          <Link href="/crm" className="mt-3 inline-block text-sm font-semibold text-[#0F766E]">
            Return to CRM
          </Link>
        </div>
      </DashboardShell>
    );
  }

  const client = getClientForBroker(crm, broker.id, lead.clientId);
  const req = currentRequirement(crm, broker.id, lead.clientId);
  const history = requirementsForClient(crm, broker.id, lead.clientId);
  const score = scoreLead(lead, req);
  const matches = req ? matchListings(req, listings) : [];
  const activities = activitiesForLead(crm, broker.id, lead.id);
  const tasks = tasksForBroker(crm, broker.id).filter((t) => t.leadId === lead.id);
  const leadAppts = appointmentsForLead(appointments, broker.id, lead.id);
  const conv = inbox.conversations.find((c) => c.brokerId === broker.id && c.leadId === lead.id);
  const leadFollowups = followupsForLead(followups, broker.id, lead.id);

  const openBooking = (listingId: string | null, title: string, location: string) =>
    setBookForm(
      defaultAppointmentInput({
        leadId: lead.id,
        clientId: lead.clientId,
        listingId,
        title,
        location,
      })
    );

  return (
    <DashboardShell>
      <div className="space-y-6">
        <Link
          href="/crm"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to CRM Pipeline</span>
        </Link>

        {/* Lead Header */}
        <header className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{client?.name}</h1>
            <p className="mt-1 font-mono text-xs text-slate-500">
              {client?.phone}
              {client?.email ? ` · ${client.email}` : ""} · source {lead.source} · added{" "}
              {lead.createdAt.slice(0, 10)}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <ScoreText lead={lead} req={req} />
            <Link
              href="/inbox"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Open Inbox</span>
            </Link>
          </div>
        </header>

        {actionError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {actionError}
          </div>
        )}

        {/* Human Takeover & Handover Brief */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <ShieldAlert className="h-4 w-4 text-[#0F766E]" />
              <span>Human Takeover &amp; Handover Brief</span>
            </h2>
            {!conv ? (
              <span className="text-xs text-slate-500">No WhatsApp thread started yet</span>
            ) : conv.humanTakeover ? (
              <button
                type="button"
                disabled={busyKey === "handback"}
                onClick={() => runAction("handback", () => handBack(conv.id))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{busyKey === "handback" ? "Resuming…" : "Hand back to AI Agent"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTakeoverOpen((v) => !v)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Take over chat personally
              </button>
            )}
          </div>

          {takeoverOpen && conv && !conv.humanTakeover && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await runAction("takeover", () =>
                  takeover(conv.id, takeoverReason.trim() || "Broker handling personally")
                );
                if (ok) setTakeoverOpen(false);
              }}
              className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-[#F8F9FA] p-3 sm:flex-row"
            >
              <input
                value={takeoverReason}
                onChange={(e) => setTakeoverReason(e.target.value)}
                placeholder="Takeover reason (recorded in audit log)"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-[#0F766E]"
              />
              <button
                type="submit"
                disabled={busyKey === "takeover"}
                className="rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
              >
                {busyKey === "takeover" ? "Enabling…" : "Confirm Takeover"}
              </button>
              <button
                type="button"
                onClick={() => setTakeoverOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600"
              >
                Cancel
              </button>
            </form>
          )}

          <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-[#F8F9FA] p-4 font-mono text-xs leading-relaxed text-slate-700">
            {handoverSummary({
              crm,
              inbox,
              listings,
              appointments,
              brokerId: broker.id,
              leadId: lead.id,
            })}
          </pre>
        </section>

        {/* Pipeline Stage & Score Breakdown */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Pipeline Stage &amp; Intent</h2>
          <div className="flex flex-wrap gap-2">
            {LEAD_STAGES.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={busyKey === `stage:${s.id}`}
                onClick={() => runAction(`stage:${s.id}`, () => setLeadStage(lead.id, s.id as LeadStage))}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                  lead.stage === s.id
                    ? "bg-[#0F766E] text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Score Drivers ({score.score}/100 · {score.label.toUpperCase()})
            </p>
            <ul className="mt-2 space-y-1 text-sm text-slate-700">
              {score.reasons.map((r, i) => (
                <li key={i} className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Client Requirements */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Client Requirement</h2>
            <button
              type="button"
              onClick={() => setShowReq((v) => !v)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showReq ? "Cancel" : "Update Requirement"}
            </button>
          </div>
          <p className="text-sm text-slate-700">
            {requirementSummary(req)}
            {req?.notes ? ` — ${req.notes}` : ""}
          </p>
          {showReq && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await runAction("req", () =>
                  addClientRequirement({
                    clientId: lead.clientId,
                    leadId: lead.id,
                    ...reqFromForm(reqForm),
                  })
                );
                if (ok) setShowReq(false);
              }}
              className="space-y-4 rounded-xl border border-slate-200 bg-[#F8F9FA] p-4"
            >
              <RequirementFields value={reqForm} onChange={setReqForm} />
              <button
                type="submit"
                disabled={busyKey === "req"}
                className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
              >
                {busyKey === "req" ? "Saving…" : "Save New Requirement"}
              </button>
            </form>
          )}
          {history.length > 1 && (
            <div className="border-t border-slate-100 pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Requirement History
              </p>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {history.map((r) => (
                  <li key={r.id}>
                    <span className="font-mono">{r.createdAt.slice(0, 10)}</span> —{" "}
                    {requirementSummary(r)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Property Matches */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Matching Brokerage Listings ({matches.length})
              </h2>
              <p className="text-xs text-slate-500">
                Matched strictly against your live inventory. Owner contact info is never exposed.
              </p>
            </div>
            {matches.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendMatches(lead.id);
                    setSendNote(
                      "Property cards queued in WhatsApp Inbox. Reply 1/2/3 in chat to continue booking."
                    );
                  } catch (e) {
                    setSendNote(String((e as Error).message ?? e));
                  }
                }}
                className="rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
              >
                Send Matches on WhatsApp
              </button>
            )}
          </div>

          {sendNote && (
            <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
              {sendNote}
            </div>
          )}

          {matches.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 bg-[#F8F9FA] p-4 text-xs text-slate-500">
              No active listings match this client&apos;s current criteria yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {matches.map((m) => (
                <div
                  key={m.listing.id}
                  className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {m.listing.title} ·{" "}
                      <span className="tabular-nums text-[#0F766E]">
                        {formatInr(m.listing.priceInr)}
                        {m.listing.type === "rent" ? "/month" : ""}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">{m.reasons.join(" · ")}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums">
                      {m.score}% match
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        openBooking(
                          m.listing.id,
                          `Site visit — ${client?.name ?? "client"} · ${m.listing.title}`,
                          m.listing.area
                        )
                      }
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Book Visit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Appointments */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Calendar className="h-4 w-4 text-[#0F766E]" />
              <span>Site Visits &amp; Appointments</span>
            </h2>
            <button
              type="button"
              onClick={() => openBooking(null, `Site visit — ${client?.name ?? "client"}`, "")}
              className="rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
            >
              + Book Visit
            </button>
          </div>
          {bookForm && <AppointmentForm initial={bookForm} onDone={() => setBookForm(null)} />}
          {leadAppts.length === 0 ? (
            <p className="text-sm text-slate-500">No appointments booked for this lead yet.</p>
          ) : (
            <div className="space-y-2.5">
              {leadAppts.map((a) => (
                <AppointmentRow key={a.id} a={a} />
              ))}
            </div>
          )}
        </section>

        {/* Tasks & Agent Follow-ups */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Broker Tasks</h2>
            <ul className="divide-y divide-slate-100">
              {tasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      disabled={busyKey === `task:${t.id}`}
                      checked={t.status === "done"}
                      onChange={() => runAction(`task:${t.id}`, () => toggleLeadTask(t.id))}
                      className="h-4 w-4 rounded border-slate-300 text-[#0F766E] disabled:opacity-50"
                    />
                    <span className={t.status === "done" ? "text-slate-400 line-through" : ""}>
                      {t.title}
                    </span>
                  </label>
                  <span className="font-mono text-xs text-slate-500">{t.dueDate}</span>
                </li>
              ))}
            </ul>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!taskTitle.trim()) return;
                const ok = await runAction("add-task", () => addLeadTask(lead.id, taskTitle, due));
                if (ok) setTaskTitle("");
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                placeholder="New follow-up task…"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#0F766E]"
              />
              <input
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#0F766E]"
              />
              <button
                type="submit"
                disabled={busyKey === "add-task"}
                className="rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
              >
                {busyKey === "add-task" ? "Adding…" : "Add"}
              </button>
            </form>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Automated Follow-ups</h2>
            {leadFollowups.length === 0 ? (
              <p className="text-sm text-slate-500">
                No automated jobs scheduled yet. Visit{" "}
                <Link href="/followups" className="font-semibold text-[#0F766E] hover:underline">
                  Follow-ups
                </Link>{" "}
                to plan jobs.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {leadFollowups.map((f) => (
                  <li key={f.id} className="space-y-1 py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {FOLLOWUP_LABELS[f.kind]}
                      </span>
                      <span className="font-mono text-xs uppercase text-slate-500">
                        {f.status} · {fmtIst(f.dueAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{f.body}</p>
                    {f.status === "scheduled" && (
                      <button
                        type="button"
                        disabled={busyKey === `cancel-fu:${f.id}`}
                        onClick={() => runAction(`cancel-fu:${f.id}`, () => cancelFollowupJob(f.id))}
                        className="text-xs font-semibold text-red-700 hover:underline disabled:opacity-50"
                      >
                        {busyKey === `cancel-fu:${f.id}` ? "Cancelling…" : "Cancel job"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Notes & Activity Timeline */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Notes &amp; Activity Timeline</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!note.trim()) return;
              const ok = await runAction("note", () => addLeadNote(lead.id, note));
              if (ok) setNote("");
            }}
            className="flex gap-2"
          >
            <input
              placeholder="Add an internal call or meeting note…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-[#0F766E]"
            />
            <button
              type="submit"
              disabled={busyKey === "note"}
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              {busyKey === "note" ? "Saving…" : "Add Note"}
            </button>
          </form>
          <ul className="divide-y divide-slate-100">
            {activities.map((a) => (
              <li key={a.id} className="py-3 text-sm">
                <p className="font-mono text-xs text-slate-400">
                  {a.createdAt.slice(0, 16).replace("T", " ")} · {a.kind.replace("_", " ")}
                </p>
                <p className="mt-1 text-slate-800">{a.body}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </DashboardShell>
  );
}
