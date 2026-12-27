"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, Play, Repeat } from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import { useStore } from "@/lib/store";
import { followupsForBroker } from "@/modules/followups/followups";
import { FOLLOWUP_LABELS } from "@/modules/followups/types";
import { fmtIst } from "@/modules/calendar/time";

export default function FollowupsPage() {
  const s = useStore();
  const router = useRouter();
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (s.ready && !s.broker) router.replace("/login");
  }, [s.ready, s.broker, router]);

  if (!s.ready || !s.broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading follow-ups…</p>
      </div>
    );
  }

  const all = followupsForBroker(s.followups, s.broker.id);
  const shown = all.filter((f) => filter === "all" || f.status === filter);
  const name = (leadId: string) => {
    const l = s.crm.leads.find((x) => x.id === leadId);
    return s.crm.clients.find((c) => c.id === l?.clientId)?.name ?? leadId;
  };

  return (
    <DashboardShell>
      <div className="space-y-6">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Autonomous Follow-ups
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Day 1/3/7 nudges, visit reminders, post-visit &amp; reactivation jobs. Respects
              10pm–8am IST quiet hours, opt-outs, and human takeovers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErr("");
                try {
                  const n = await s.planFollowupsNow();
                  setNote(
                    n
                      ? `Scheduled ${n} new follow-up job(s) in Firestore.`
                      : "All eligible leads already have follow-ups scheduled."
                  );
                } catch (e) {
                  setErr(e instanceof Error ? e.message : "Could not schedule follow-ups.");
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <CalendarPlus className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Schedule for All Leads</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErr("");
                try {
                  const r = await s.runFollowupsNow();
                  setNote(
                    r.length
                      ? r.map((x) => `${x.action}: ${x.reason}`).join(" · ")
                      : "No follow-up jobs are currently due."
                  );
                } catch (e) {
                  setErr(e instanceof Error ? e.message : "Could not run due follow-ups.");
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run Due Follow-ups Now</span>
            </button>
          </div>
        </header>

        {err && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {err}
          </div>
        )}

        {note && (
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
            {note}
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 outline-none focus:border-[#0F766E]"
          >
            <option value="all">All statuses ({all.length})</option>
            <option value="scheduled">Scheduled</option>
            <option value="sent">Sent</option>
            <option value="cancelled">Cancelled</option>
            <option value="suppressed">Suppressed</option>
          </select>
        </div>

        {shown.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Repeat className="mx-auto h-9 w-9 text-slate-300" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">No follow-up jobs yet</h3>
            <p className="mt-1 text-sm text-slate-500">
              Add leads in CRM and click &ldquo;Schedule for All Leads&rdquo; to generate follow-up
              touchpoints.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {shown.map((f) => (
              <article
                key={f.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold uppercase tracking-wider text-[#0F766E]">
                      {FOLLOWUP_LABELS[f.kind]}
                    </span>
                    <span
                      className={`font-mono font-semibold uppercase ${
                        f.status === "sent"
                          ? "text-[#0F766E]"
                          : f.status === "scheduled"
                            ? "text-amber-700"
                            : "text-slate-500"
                      }`}
                    >
                      {f.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-500">
                    <Link
                      href={`/crm/leads/${f.leadId}`}
                      className="font-semibold text-slate-900 hover:text-[#0F766E]"
                    >
                      {name(f.leadId)}
                    </Link>{" "}
                    · due <span className="font-mono">{fmtIst(f.dueAt)}</span>
                    {f.sentAt ? ` · sent ${fmtIst(f.sentAt)}` : ""} · {f.language}
                  </p>

                  <p className="whitespace-pre-wrap rounded-lg border border-slate-100 bg-[#F8F9FA] p-3 text-sm text-slate-800">
                    {f.body}
                  </p>
                  <p className="text-xs text-slate-400">{f.reason}</p>
                </div>

                {f.status === "scheduled" && (
                  <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={async () => {
                        setBusyId(f.id);
                        setErr("");
                        try {
                          await s.rescheduleFollowupJob(
                            f.id,
                            new Date(Date.parse(f.dueAt) + 86400000).toISOString()
                          );
                          setNote("Follow-up rescheduled by +1 day.");
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : "Could not reschedule follow-up.");
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Reschedule +1 day
                    </button>
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={async () => {
                        setBusyId(f.id);
                        setErr("");
                        try {
                          await s.cancelFollowupJob(f.id);
                          setNote("Follow-up job cancelled.");
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : "Could not cancel follow-up.");
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
