"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckSquare, Columns3, LayoutList, Plus, Search, Users } from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import { LeadCard } from "@/components/crm/LeadBits";
import { useStore } from "@/lib/store";
import { LEAD_STAGES, type LeadStage } from "@/modules/crm/types";
import { clientsForBroker, currentRequirement, leadsForBroker, tasksForBroker } from "@/modules/crm/crm";
import { scoreLead } from "@/modules/crm/scoring";

export default function CrmPage() {
  const { ready, broker, crm, toggleLeadTask } = useStore();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<"all" | LeadStage>("all");
  const [source, setSource] = useState("all");
  const [label, setLabel] = useState("all");
  const [view, setView] = useState<"pipeline" | "list">("pipeline");
  const [taskErr, setTaskErr] = useState("");
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  const leads = useMemo(() => (broker ? leadsForBroker(crm, broker.id) : []), [crm, broker]);
  const clients = useMemo(() => (broker ? clientsForBroker(crm, broker.id) : []), [crm, broker]);
  const clientOf = (id: string) => clients.find((c) => c.id === id);
  const reqOf = (clientId: string) =>
    broker ? currentRequirement(crm, broker.id, clientId) : undefined;

  const shown = leads.filter((l) => {
    const c = clientOf(l.clientId);
    const r = reqOf(l.clientId);
    return (
      (!q ||
        `${c?.name} ${c?.phone} ${r?.areas.join(" ")}`
          .toLowerCase()
          .includes(q.toLowerCase())) &&
      (stage === "all" || l.stage === stage) &&
      (source === "all" || l.source === source) &&
      (label === "all" || scoreLead(l, r).label === label)
    );
  });

  if (!ready || !broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading CRM pipeline…</p>
      </div>
    );
  }

  const tasks = tasksForBroker(crm, broker.id);
  const openTasks = tasks.filter((t) => t.status === "open");
  const hot = leads.filter((l) => scoreLead(l, reqOf(l.clientId)).label === "hot").length;

  return (
    <DashboardShell>
      <div className="space-y-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Leads &amp; CRM</h1>
            <p className="mt-1 text-sm text-slate-600">
              Multi-tenant buyer pipeline with predictive lead scoring and property matching.
            </p>
          </div>
          <Link
            href="/crm/leads/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Lead</span>
          </Link>
        </header>

        {/* KPIs */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Total Leads
            </p>
            <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900">{leads.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Hot Intent
            </p>
            <p className="mt-2 tabular-nums text-3xl font-bold text-red-700">{hot}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Clients</p>
            <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900">{clients.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Open Tasks
            </p>
            <p className="mt-2 tabular-nums text-3xl font-bold text-[#0F766E]">
              {openTasks.length}
            </p>
          </div>
        </section>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              placeholder="Search client name, phone, area…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
            />
          </div>

          <select
            value={stage}
            onChange={(e) => setStage(e.target.value as "all" | LeadStage)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-[#0F766E]"
          >
            <option value="all">All stages</option>
            {LEAD_STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="w-1/2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-700 outline-none focus:border-[#0F766E]"
            >
              <option value="all">All sources</option>
              {["whatsapp", "ads", "portal", "website", "manual"].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-1/2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-700 outline-none focus:border-[#0F766E]"
            >
              <option value="all">All intent</option>
              <option value="hot">Hot</option>
              <option value="warm">Warm</option>
              <option value="cold">Cold</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setView(view === "pipeline" ? "list" : "pipeline")}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {view === "pipeline" ? (
              <>
                <LayoutList className="h-4 w-4" />
                <span>List View</span>
              </>
            ) : (
              <>
                <Columns3 className="h-4 w-4" />
                <span>Pipeline View</span>
              </>
            )}
          </button>
        </div>

        {/* Pipeline / List */}
        {shown.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Users className="mx-auto h-9 w-9 text-slate-300" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              {leads.length === 0 ? "No leads yet" : "No leads match these filters"}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Add a buyer or tenant manually, or capture inbound conversations in the WhatsApp Inbox.
            </p>
            {leads.length === 0 && (
              <Link
                href="/crm/leads/new"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59]"
              >
                <Plus className="h-4 w-4" />
                <span>Add First Lead</span>
              </Link>
            )}
          </div>
        ) : view === "pipeline" ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {LEAD_STAGES.map((s) => {
              const colLeads = shown.filter((l) => l.stage === s.id);
              return (
                <section
                  key={s.id}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-3.5"
                >
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      {s.label}
                    </h3>
                    <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                      {colLeads.length}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {colLeads.map((l) => (
                      <LeadCard
                        key={l.id}
                        lead={l}
                        client={clientOf(l.clientId)}
                        req={reqOf(l.clientId)}
                      />
                    ))}
                    {colLeads.length === 0 && (
                      <p className="rounded-lg border border-dashed border-slate-300/80 py-6 text-center text-xs text-slate-400">
                        Empty
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((l) => (
              <LeadCard
                key={l.id}
                lead={l}
                client={clientOf(l.clientId)}
                req={reqOf(l.clientId)}
              />
            ))}
          </div>
        )}

        {/* Follow-up Tasks */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <CheckSquare className="h-4 w-4 text-[#0F766E]" />
              <span>Broker Follow-up Tasks</span>
            </h2>
            <Link href="/calendar" className="text-xs font-semibold text-[#0F766E] hover:underline">
              Open Calendar
            </Link>
          </div>
          {taskErr && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
              {taskErr}
            </div>
          )}
          {tasks.length === 0 ? (
            <p className="text-sm text-slate-500">
              No tasks yet. Open any lead profile to schedule a call or action item.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {tasks.map((t) => {
                const l = leads.find((x) => x.id === t.leadId);
                const c = l ? clientOf(l.clientId) : undefined;
                return (
                  <li key={t.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <label className="flex cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        disabled={busyTaskId === t.id}
                        checked={t.status === "done"}
                        onChange={async () => {
                          setBusyTaskId(t.id);
                          setTaskErr("");
                          try {
                            await toggleLeadTask(t.id);
                          } catch (e) {
                            setTaskErr(e instanceof Error ? e.message : "Could not update task.");
                          } finally {
                            setBusyTaskId(null);
                          }
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E] disabled:opacity-50"
                      />
                      <span
                        className={
                          t.status === "done" ? "text-slate-400 line-through" : "text-slate-900"
                        }
                      >
                        {t.title}
                      </span>
                    </label>
                    <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                      due {t.dueDate}
                      {c ? ` · ${c.name}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
