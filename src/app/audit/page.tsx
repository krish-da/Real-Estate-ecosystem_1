"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, Download, FileText, Search, ShieldCheck } from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import { useStore } from "@/lib/store";
import {
  agentRunsToCsv,
  auditToCsv,
  filterAgentRuns,
  filterAudit,
  privateValuesOf,
} from "@/modules/ops/ops";
import { getClientForBroker, leadsForBroker } from "@/modules/crm/crm";
import { fmtIst } from "@/modules/calendar/time";

function downloadCsv(name: string, text: string) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8;" }));
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AuditPage() {
  const { ready, broker, ops, inbox, crm, listings } = useStore();
  const router = useRouter();
  const [agent, setAgent] = useState("");
  const [leadId, setLeadId] = useState("");
  const [action, setAction] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  const runs = useMemo(
    () =>
      broker
        ? filterAgentRuns(inbox, broker.id, {
            agent: agent || undefined,
            leadId: leadId || undefined,
          })
        : [],
    [inbox, broker, agent, leadId]
  );

  const events = useMemo(
    () =>
      broker
        ? filterAudit(ops, broker.id, {
            action: action || undefined,
            leadId: leadId || undefined,
            q: q || undefined,
          })
        : [],
    [ops, broker, action, leadId, q]
  );

  if (!ready || !broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading audit logs…</p>
      </div>
    );
  }

  const priv = privateValuesOf(listings, broker.id);
  const leads = leadsForBroker(crm, broker.id);
  const actions = [
    ...new Set(
      ops.auditEvents.filter((a) => a.brokerId === broker.id).map((a) => a.action)
    ),
  ];
  const leadName = (id: string | null) => {
    if (!id) return "Workspace";
    const l = leads.find((x) => x.id === id);
    return l ? getClientForBroker(crm, broker.id, l.clientId)?.name ?? id : id;
  };

  return (
    <DashboardShell>
      <div className="space-y-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Audit &amp; Agent Runs
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">
              Every autonomous AI execution, human takeover, cap alert, manual reply, and settings
              update recorded for your workspace. Private owner contact fields and secrets are
              automatically redacted before storage or CSV export.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600">
            <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
            <span>PII-Sanitized Compliance Trail</span>
          </div>
        </header>

        <section className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              AI Agent
            </label>
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
            >
              <option value="">All agents</option>
              {[
                "orchestrator",
                "responder",
                "qualifier",
                "matcher",
                "booking",
                "followup",
                "manager",
              ].map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Lead</label>
            <select
              value={leadId}
              onChange={(e) => setLeadId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
            >
              <option value="">All leads</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {leadName(l.id)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Audit Action
            </label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
            >
              <option value="">All audit actions</option>
              {actions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Search Summary
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filter audit summaries…"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#0F766E]" />
              <h2 className="text-base font-semibold text-slate-900">
                Agent Executions ({runs.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  "agent-runs.csv",
                  agentRunsToCsv(
                    inbox,
                    broker.id,
                    { agent: agent || undefined, leadId: leadId || undefined },
                    priv
                  )
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>

          {runs.length === 0 ? (
            <p className="text-sm text-slate-500">
              No agent runs match these filters yet. Send or test a message in Inbox or trigger
              follow-ups to log agent activity.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {runs.slice(0, 60).map((r) => {
                const totalTokens = (r.tokensIn ?? 0) + (r.tokensOut ?? 0);
                return (
                  <li key={r.id} className="space-y-1 py-3.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 tabular-nums">
                      <span>{fmtIst(r.createdAt)}</span>
                      <span>·</span>
                      <span className="rounded border border-slate-200 bg-[#F8F9FA] px-1.5 py-0.5 font-sans text-[11px] font-semibold uppercase text-slate-700">
                        {r.agent}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-sans text-[11px] font-semibold uppercase ${
                          r.status === "ok"
                            ? "border-teal-200 bg-teal-50 text-teal-800"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                        }`}
                      >
                        {r.status}
                      </span>
                      <span>{leadName(r.leadId)}</span>
                      {r.model && <span>· {r.model}</span>}
                      {totalTokens > 0 && (
                        <span>
                          · {totalTokens} tokens · ₹{r.costInr ?? 0} est.
                        </span>
                      )}
                      {r.latencyMs ? <span>· {r.latencyMs}ms</span> : null}
                    </div>

                    <p className="text-sm font-medium text-slate-900">{r.summary}</p>

                    {r.inputSummary && (
                      <p className="text-xs text-slate-600">Input: {r.inputSummary}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      {r.toolActions?.length ? (
                        <span className="font-mono">
                          Steps: {r.toolActions.join(" → ")}
                        </span>
                      ) : null}
                      {r.leadId && (
                        <Link
                          href={`/crm/leads/${r.leadId}`}
                          className="font-semibold text-[#0F766E] hover:underline"
                        >
                          View Lead →
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#0F766E]" />
              <h2 className="text-base font-semibold text-slate-900">
                Workspace Audit Log ({events.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => downloadCsv("audit-log.csv", auditToCsv(events, priv))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>

          {events.length === 0 ? (
            <p className="text-sm text-slate-500">
              No audit events match these filters yet. Settings changes, takeovers, and manual
              replies are automatically logged here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {events.slice(0, 80).map((a) => (
                <li key={a.id} className="space-y-1 py-3">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500">
                    <span>{fmtIst(a.createdAt)}</span>
                    <span>·</span>
                    <span className="font-sans font-semibold uppercase text-slate-700">
                      {a.actor}
                    </span>
                    <span>·</span>
                    <span className="rounded border border-slate-200 bg-[#F8F9FA] px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                      {a.action}
                    </span>
                    <span>·</span>
                    <span className="font-sans text-slate-600">{leadName(a.leadId)}</span>
                  </div>
                  <p className="text-sm text-slate-800">{a.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
