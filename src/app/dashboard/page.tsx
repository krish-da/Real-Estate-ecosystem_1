"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  Flame,
  MessageSquare,
  Plus,
  ShieldAlert,
  Users,
} from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import ListingCard from "@/components/ListingCard";
import ListingFilters from "@/components/ListingFilters";
import { useStore } from "@/lib/store";
import { filterListings, type ListingFilter } from "@/lib/listings";
import { leadsForBroker, currentRequirement, getClientForBroker } from "@/modules/crm/crm";
import { scoreLead } from "@/modules/crm/scoring";
import { calendarInsights } from "@/modules/calendar/calendar";
import { fmtIst, istDateKey } from "@/modules/calendar/time";
import { openEscalations } from "@/modules/ops/ops";

export default function DashboardPage() {
  const { ready, broker, listings, knowledgeDocs, appointments, crm, ops } = useStore();
  const router = useRouter();
  const [filter, setFilter] = useState<ListingFilter>({ type: "all" });

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  if (!ready || !broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading workspace…</p>
      </div>
    );
  }

  const myListings = listings.filter((l) => l.brokerId === broker.id);
  const visibleListings = filterListings(myListings, filter);
  const activeInventory = myListings.filter((l) => l.availability === "available").length;

  const leads = leadsForBroker(crm, broker.id);
  const hotLeads = leads.filter(
    (l) => scoreLead(l, currentRequirement(crm, broker.id, l.clientId)).label === "hot"
  ).length;

  const cal = calendarInsights(appointments, broker.id);
  const todayKey = istDateKey(new Date());
  const todaySchedule = appointments
    .filter((a) => a.brokerId === broker.id && a.status === "scheduled" && istDateKey(a.startsAt) === todayKey)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const esc = openEscalations(ops, broker.id);
  const myDocsCount = knowledgeDocs.filter((d) => d.brokerId === broker.id).length;

  return (
    <DashboardShell>
      <div className="space-y-8">
        {/* Header */}
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              {broker.businessName}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {broker.ownerName}
              {broker.city ? ` · ${broker.city}` : ""} · Cloud Firestore Live Workspace
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/knowledge"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <BookOpen className="h-4 w-4 text-[#0F766E]" />
              <span>Add Project Doc</span>
            </Link>
            <Link
              href="/crm/leads/new"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Users className="h-4 w-4 text-[#0F766E]" />
              <span>New Lead</span>
            </Link>
            <Link
              href="/listings/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Listing</span>
            </Link>
          </div>
        </header>

        {/* Escalations Banner */}
        {esc.length > 0 && (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <p className="text-sm font-semibold text-amber-950">
                  {esc.length} active customer escalation{esc.length > 1 ? "s" : ""} awaiting
                  broker takeover
                </p>
                <p className="text-xs text-amber-800">
                  {esc.filter((e) => e.slaBreached).length} SLA breached · First item:{" "}
                  {esc[0].reason}
                </p>
              </div>
            </div>
            <Link
              href="/takeover"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-950"
            >
              <span>Open Takeover Queue</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {/* Executive KPI Grid */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Active Inventory</span>
              <Building2 className="h-4 w-4 text-[#0F766E]" />
            </div>
            <p className="mt-3 tabular-nums text-3xl font-bold text-slate-900">
              {activeInventory}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {myListings.length} total listings
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Hot Pipeline Leads</span>
              <Flame className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-3 tabular-nums text-3xl font-bold text-slate-900">{hotLeads}</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">{leads.length} total leads</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Upcoming Visits</span>
              <Calendar className="h-4 w-4 text-[#0F766E]" />
            </div>
            <p className="mt-3 tabular-nums text-3xl font-bold text-slate-900">{cal.upcoming}</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {todaySchedule.length} scheduled today
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Knowledge Base</span>
              <BookOpen className="h-4 w-4 text-[#0F766E]" />
            </div>
            <p className="mt-3 tabular-nums text-3xl font-bold text-slate-900">{myDocsCount}</p>
            <p className="mt-1 text-xs text-slate-500">
              <Link href="/knowledge" className="font-medium text-[#0F766E] hover:underline">
                Manage RAG docs
              </Link>
            </p>
          </div>
        </section>

        {/* Two-Column Operations Strip: Today's Schedule + Recent Leads */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Today&apos;s IST Schedule</h2>
              <Link href="/calendar" className="text-xs font-semibold text-[#0F766E] hover:underline">
                Full calendar
              </Link>
            </div>
            {todaySchedule.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-[#F8F9FA] px-4 py-6 text-center text-xs text-slate-500">
                No visits or calls booked for today.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {todaySchedule.slice(0, 4).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{a.title}</p>
                      <p className="truncate text-xs text-slate-500">
                        {a.kind.replace("_", " ")} · {a.location || "Location TBD"}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-slate-600 tabular-nums">
                      {fmtIst(a.startsAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Active Leads Snapshot</h2>
              <Link href="/crm" className="text-xs font-semibold text-[#0F766E] hover:underline">
                Open CRM pipeline
              </Link>
            </div>
            {leads.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-[#F8F9FA] px-4 py-6 text-center">
                <p className="text-xs text-slate-500">No leads captured yet.</p>
                <Link
                  href="/inbox"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Open WhatsApp Copilot</span>
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {leads.slice(0, 4).map((l) => {
                  const client = getClientForBroker(crm, broker.id, l.clientId);
                  const sc = scoreLead(l, currentRequirement(crm, broker.id, l.clientId));
                  return (
                    <li key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <Link href={`/crm/leads/${l.id}`} className="min-w-0 flex-1 hover:text-[#0F766E]">
                        <p className="truncate font-medium text-slate-900">
                          {client?.name ?? "Lead"}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {l.stage.replace("_", " ")} · {client?.phone}
                        </p>
                      </Link>
                      <span className="shrink-0 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                        {sc.score}/100 ({sc.label.toUpperCase()})
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Property Inventory */}
        <section id="listings" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-semibold text-slate-900">
              Property Inventory ({visibleListings.length})
            </h2>
          </div>

          <ListingFilters value={filter} onChange={setFilter} />

          {visibleListings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <Building2 className="mx-auto h-9 w-9 text-slate-300" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                {myListings.length === 0
                  ? "Publish your first property listing"
                  : "No listings match the current filters"}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                {myListings.length === 0
                  ? "Listings added here are saved in Cloud Firestore and automatically indexed into your grounded AI Knowledge Base."
                  : "Adjust your search or status filters to see more inventory."}
              </p>
              {myListings.length === 0 && (
                <Link
                  href="/listings/new"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add First Listing</span>
                </Link>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {visibleListings.map((l) => (
                <ListingCard key={l.id} listing={l} />
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
