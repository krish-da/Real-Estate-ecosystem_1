"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import AppointmentForm, {
  AppointmentRow,
  defaultAppointmentInput,
} from "@/components/calendar/AppointmentForm";
import { useStore } from "@/lib/store";
import type { Appointment, AppointmentInput } from "@/modules/calendar/types";
import { calendarInsights } from "@/modules/calendar/calendar";
import {
  addDaysKey,
  fmtDayKey,
  istDateKey,
  istParts,
  todayIstKey,
  weekStartKey,
} from "@/modules/calendar/time";
import { currentRequirement, leadsForBroker } from "@/modules/crm/crm";
import { scoreLead } from "@/modules/crm/scoring";

type View = "day" | "week" | "month" | "year";

export default function CalendarPage() {
  const { ready, broker, appointments, crm } = useStore();
  const router = useRouter();
  const [view, setView] = useState<View>("week");
  const [cursor, setCursor] = useState(todayIstKey());
  const [form, setForm] = useState<{ initial: AppointmentInput; editingId?: string } | null>(null);

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  const hotIds = useMemo(
    () =>
      broker
        ? leadsForBroker(crm, broker.id)
            .filter((l) => scoreLead(l, currentRequirement(crm, broker.id, l.clientId)).label === "hot")
            .map((l) => l.id)
        : [],
    [crm, broker]
  );

  const insights = useMemo(
    () => (broker ? calendarInsights(appointments, broker.id, hotIds) : null),
    [appointments, broker, hotIds]
  );

  if (!ready || !broker || !insights) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading calendar…</p>
      </div>
    );
  }

  const byDay = (k: string) => appointments.filter((a) => istDateKey(a.startsAt) === k);

  const move = (dir: number) => {
    if (view === "day") setCursor(addDaysKey(cursor, dir));
    else if (view === "week") setCursor(addDaysKey(cursor, dir * 7));
    else {
      const [y, m, d] = cursor.split("-").map(Number);
      const dt = new Date(
        Date.UTC(y, m - 1 + (view === "month" ? dir : dir * 12), Math.min(d, 28))
      );
      setCursor(dt.toISOString().slice(0, 10));
    }
  };

  const edit = (a: Appointment) => setForm({ editingId: a.id, initial: { ...a } });

  const [cy, cm] = cursor.split("-").map(Number);
  const monthStart = `${cy}-${String(cm).padStart(2, "0")}-01`;
  const monthDays = Array.from({ length: 42 }, (_, i) =>
    addDaysKey(weekStartKey(monthStart), i)
  );
  const yearMonths = Array.from({ length: 12 }, (_, m) => {
    const inMonth = appointments.filter((a) => {
      const p = istParts(a.startsAt);
      return p.y === cy && p.m === m && a.status !== "cancelled";
    });
    return {
      m,
      total: inMonth.length,
      visits: inMonth.filter((a) => a.kind === "site_visit").length,
      done: inMonth.filter((a) => a.status === "completed").length,
    };
  });
  const maxMonth = Math.max(1, ...yearMonths.map((x) => x.total));

  return (
    <DashboardShell>
      <div className="space-y-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Site Visit Calendar</h1>
            <p className="mt-1 text-sm text-slate-600">
              All scheduled property visits and calls in IST (Asia/Kolkata).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setForm({ initial: defaultAppointmentInput() })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59]"
          >
            <Plus className="h-4 w-4" />
            <span>New Appointment</span>
          </button>
        </header>

        {/* KPIs */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Visits This Week
            </p>
            <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900">
              {insights.visitsThisWeek}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Upcoming
            </p>
            <p className="mt-2 tabular-nums text-3xl font-bold text-[#0F766E]">
              {insights.upcoming}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              No-Show Rate
            </p>
            <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900">
              {insights.noShowRate == null ? "—" : `${insights.noShowRate}%`}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {insights.completed} done · {insights.noShows} no-show
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Hot Leads Unbooked
            </p>
            <p className="mt-2 tabular-nums text-3xl font-bold text-amber-700">
              {insights.hotLeadsWithoutVisit}
            </p>
          </div>
        </section>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex items-center gap-1.5">
            {(["day", "week", "month", "year"] as View[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                  view === v
                    ? "bg-[#0F766E] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => move(-1)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCursor(todayIstKey())}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="ml-2 text-sm font-semibold text-slate-900">
              {view === "year"
                ? cy
                : view === "month"
                  ? new Intl.DateTimeFormat("en-IN", {
                      month: "long",
                      year: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(`${monthStart}T00:00:00Z`))
                  : fmtDayKey(view === "week" ? weekStartKey(cursor) : cursor)}
            </span>
          </div>
        </div>

        {form && (
          <AppointmentForm
            key={form.editingId ?? "new"}
            initial={form.initial}
            editingId={form.editingId}
            onDone={() => setForm(null)}
          />
        )}

        {view === "day" && (
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">{fmtDayKey(cursor)}</h2>
            {byDay(cursor).length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                No appointments scheduled on {fmtDayKey(cursor)}.
              </div>
            ) : (
              byDay(cursor).map((a) => <AppointmentRow key={a.id} a={a} onEdit={edit} />)
            )}
          </div>
        )}

        {view === "week" && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-7">
            {Array.from({ length: 7 }, (_, i) => {
              const k = addDaysKey(weekStartKey(cursor), i);
              const isToday = k === todayIstKey();
              const dayList = byDay(k);
              return (
                <section
                  key={k}
                  className={`flex flex-col gap-2.5 rounded-xl border p-3.5 ${
                    isToday
                      ? "border-[#0F766E] bg-[#0F766E]/5"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-bold text-slate-900">{fmtDayKey(k)}</span>
                    {isToday && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                        Today
                      </span>
                    )}
                  </div>
                  {dayList.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">Free</p>
                  ) : (
                    dayList.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => edit(a)}
                        className="rounded-lg border border-slate-200 bg-[#F8F9FA] p-2.5 text-left text-xs transition-colors hover:border-[#0F766E]"
                      >
                        <p className="font-semibold text-slate-900 line-clamp-2">{a.title}</p>
                        <p className="mt-1 font-mono text-[11px] text-slate-500">
                          {a.status.replace("_", " ")}
                        </p>
                      </button>
                    ))
                  )}
                </section>
              );
            })}
          </div>
        )}

        {view === "month" && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid min-w-[640px] grid-cols-7 gap-2">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div
                  key={d}
                  className="pb-2 text-center text-xs font-semibold uppercase text-slate-500"
                >
                  {d}
                </div>
              ))}
              {monthDays.map((k) => {
                const inMonth = k.slice(0, 7) === monthStart.slice(0, 7);
                const isToday = k === todayIstKey();
                const items = byDay(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setCursor(k);
                      setView("day");
                    }}
                    className={`min-h-[92px] rounded-lg border p-2 text-left transition-colors ${
                      isToday
                        ? "border-[#0F766E] bg-[#0F766E]/5"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    } ${!inMonth ? "opacity-45" : ""}`}
                  >
                    <span className="font-mono text-xs font-semibold text-slate-700">
                      {Number(k.slice(8))}
                    </span>
                    <div className="mt-1.5 space-y-1">
                      {items.slice(0, 2).map((a) => (
                        <p
                          key={a.id}
                          className="truncate rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-[#0F766E]"
                        >
                          {a.title}
                        </p>
                      ))}
                      {items.length > 2 && (
                        <p className="text-[10px] font-medium text-slate-400">
                          +{items.length - 2} more
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {view === "year" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {yearMonths.map(({ m, total, visits, done }) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setCursor(`${cy}-${String(m + 1).padStart(2, "0")}-01`);
                  setView("month");
                }}
                className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-[#0F766E]"
              >
                <p className="font-semibold text-slate-900">
                  {new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "UTC" }).format(
                    new Date(Date.UTC(cy, m, 1))
                  )}
                </p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-[#0F766E]"
                    style={{ width: `${(total / maxMonth) * 100}%` }}
                  />
                </div>
                <p className="mt-2 font-mono text-xs text-slate-500 tabular-nums">
                  {total} total · {visits} site visits · {done} completed
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
