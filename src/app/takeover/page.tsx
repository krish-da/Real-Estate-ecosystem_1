"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Inbox,
  Play,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import { useStore } from "@/lib/store";
import { handoverSummary, openEscalations } from "@/modules/ops/ops";
import { getClientForBroker } from "@/modules/crm/crm";
import { fmtIst } from "@/modules/calendar/time";

export default function TakeoverQueuePage() {
  const {
    ready,
    broker,
    ops,
    inbox,
    crm,
    listings,
    appointments,
    takeover,
    handBack,
    resolveEscalation,
  } = useStore();
  const router = useRouter();
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  if (!ready || !broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading takeover queue…</p>
      </div>
    );
  }

  const now = new Date();
  const queue = openEscalations(ops, broker.id, now);
  const taken = inbox.conversations.filter(
    (c) => c.brokerId === broker.id && c.humanTakeover
  );
  const clientName = (clientId: string) =>
    getClientForBroker(crm, broker.id, clientId)?.name ?? "Client";

  return (
    <DashboardShell>
      <div className="space-y-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Human Takeover Queue
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">
              Conversations flagged for personal attention — negotiation, legal/RERA questions,
              payment terms, complaints, or direct broker requests. Taking over pauses AI replies
              and automated follow-ups on that thread.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 tabular-nums">
              Open Escalations:{" "}
              <strong className="text-slate-900">{queue.length}</strong>
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 tabular-nums">
              Active Takeovers:{" "}
              <strong className="text-slate-900">{taken.length}</strong>
            </span>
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

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Escalations Needing Review ({queue.length})
              </h2>
            </div>
          </div>

          {queue.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-[#F8F9FA] p-8 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#0F766E]" />
              <p className="mt-2 text-sm font-medium text-slate-900">
                Escalation queue is clear
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Messages mentioning final pricing, legal disputes, refunds, or broker requests will
                appear here automatically with an SLA timer.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {queue.map((e) => {
                const conv = inbox.conversations.find(
                  (c) => c.brokerId === broker.id && c.leadId === e.leadId
                );
                return (
                  <div
                    key={e.id}
                    className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-4"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {conv ? clientName(conv.clientId) : e.leadId}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                              e.priority === "urgent"
                                ? "border-red-200 bg-red-50 text-red-700"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                            }`}
                          >
                            {e.trigger.replace(/_/g, " ")}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                              e.slaBreached
                                ? "border-red-200 bg-red-50 text-red-700"
                                : "border-slate-200 bg-white text-slate-600"
                            }`}
                          >
                            <Clock className="h-3 w-3" />
                            {e.ageMinutes}m waiting · SLA {e.slaMinutes}m
                            {e.slaBreached ? " breached" : ""}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600">
                          {e.reason} · Raised {fmtIst(e.createdAt)} · Status:{" "}
                          <span className="font-medium capitalize text-slate-800">
                            {e.status}
                          </span>
                        </p>

                        <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-700">
                          {handoverSummary({
                            crm,
                            inbox,
                            listings,
                            appointments,
                            brokerId: broker.id,
                            leadId: e.leadId,
                            now,
                          })}
                        </pre>
                      </div>

                      <div className="flex shrink-0 flex-row flex-wrap gap-2 lg:w-44 lg:flex-col">
                        {conv && !conv.humanTakeover && (
                          <button
                            type="button"
                            disabled={busyId === e.id}
                            onClick={async () => {
                              setBusyId(e.id);
                              setErr("");
                              try {
                                await takeover(conv.id, `Escalation: ${e.trigger}`);
                                setNote("Taken over — AI agent paused on this chat.");
                              } catch (error) {
                                setErr(error instanceof Error ? error.message : "Could not enable takeover.");
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Take Over Chat</span>
                          </button>
                        )}
                        <Link
                          href="/inbox"
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Inbox className="h-3.5 w-3.5" />
                          <span>Open Inbox</span>
                        </Link>
                        <Link
                          href={`/crm/leads/${e.leadId}`}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <span>Open Lead</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                        <button
                          type="button"
                          disabled={busyId === e.id}
                          onClick={async () => {
                            setBusyId(e.id);
                            setErr("");
                            try {
                              await resolveEscalation(e.id);
                              setNote("Escalation marked as resolved.");
                            } catch (error) {
                              setErr(error instanceof Error ? error.message : "Could not resolve escalation.");
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#0F766E]" />
                          <span>Resolve</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <UserCheck className="h-4 w-4 text-[#0F766E]" />
            <h2 className="text-base font-semibold text-slate-900">
              Currently Under Your Control ({taken.length})
            </h2>
          </div>

          {taken.length === 0 ? (
            <p className="text-sm text-slate-500">
              No chats are currently paused. Autonomous AI agents are handling all active threads.
            </p>
          ) : (
            <div className="space-y-4">
              {taken.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-4"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {clientName(c.clientId)}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {c.customerPhone}
                        </span>
                        <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                          Agent Paused
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        Since {c.takeoverAt ? fmtIst(c.takeoverAt) : "—"} ·{" "}
                        {c.takeoverReason ?? "Broker manual takeover"}
                      </p>
                      <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-700">
                        {handoverSummary({
                          crm,
                          inbox,
                          listings,
                          appointments,
                          brokerId: broker.id,
                          leadId: c.leadId,
                          now,
                        })}
                      </pre>
                    </div>

                    <div className="flex shrink-0 flex-row flex-wrap gap-2 lg:w-44 lg:flex-col">
                      <Link
                        href="/inbox"
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Inbox className="h-3.5 w-3.5" />
                        <span>Reply in Inbox</span>
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={async () => {
                          setBusyId(c.id);
                          setErr("");
                          try {
                            await handBack(c.id);
                            setNote("Handed back — AI agent resumed on this chat.");
                          } catch (error) {
                            setErr(error instanceof Error ? error.message : "Could not hand back to AI.");
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Hand Back to Agent</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
