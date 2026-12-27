"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, FileBarChart2, Sparkles } from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import { useStore } from "@/lib/store";
import { reportsForBroker, type OwnerReport } from "@/modules/reports/report";
import { LEAD_STAGES } from "@/modules/crm/types";
import { formatPriceIndian } from "@/modules/conversation/cards";

export default function ReportsPage() {
  const s = useStore();
  const router = useRouter();
  const [current, setCurrent] = useState<OwnerReport | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [polishing, setPolishing] = useState(false);

  useEffect(() => {
    if (s.ready && !s.broker) router.replace("/login");
  }, [s.ready, s.broker, router]);

  if (!s.ready || !s.broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading reports…</p>
      </div>
    );
  }

  const history = reportsForBroker(s.reports, s.broker.id);
  const r = current ?? history[0];

  return (
    <DashboardShell>
      <div className="space-y-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Owner Reports</h1>
            <p className="mt-1 text-sm text-slate-600">
              Deterministic brokerage intelligence computed from live CRM, calendar, and follow-up
              records.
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
                  setCurrent(await s.generateReport("daily"));
                  setNote("Daily owner report generated and saved.");
                } catch (e) {
                  setErr(e instanceof Error ? e.message : "Could not generate daily report.");
                } finally {
                  setBusy(false);
                }
              }}
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              Generate Daily Report
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErr("");
                try {
                  setCurrent(await s.generateReport("weekly"));
                  setNote("Weekly summary generated and saved.");
                } catch (e) {
                  setErr(e instanceof Error ? e.message : "Could not generate weekly report.");
                } finally {
                  setBusy(false);
                }
              }}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Weekly Summary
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

        {!r ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <FileBarChart2 className="mx-auto h-9 w-9 text-slate-300" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">No reports generated yet</h3>
            <p className="mt-1 text-sm text-slate-500">
              Click &ldquo;Generate Daily Report&rdquo; to compile your pipeline and visit metrics.
            </p>
          </div>
        ) : (
          <>
            <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  New Leads ({r.kind})
                </p>
                <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900">
                  {r.newLeads}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Lead Temperature
                </p>
                <p className="mt-2 tabular-nums text-3xl font-bold text-red-700">{r.hot}</p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  Hot · Warm {r.warm} · Cold {r.cold}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Visits Today
                </p>
                <p className="mt-2 tabular-nums text-3xl font-bold text-[#0F766E]">
                  {r.visitsToday}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {r.visitsBookedUpcoming} upcoming
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Follow-ups Sent
                </p>
                <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900">
                  {r.followupsSent}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {r.followupsDue} due within 24h
                </p>
              </div>
            </section>

            <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
              <div className="border-b border-slate-100 pb-4 text-xs text-slate-600">
                <p className="font-semibold uppercase tracking-wide text-slate-500">
                  Pipeline Distribution
                </p>
                <p className="mt-1.5 font-mono tabular-nums">
                  {LEAD_STAGES.map((x) => `${x.label}: ${r.pipeline[x.id]}`).join(" · ")}
                </p>
                <p className="mt-1 font-semibold text-slate-900 tabular-nums">
                  Active Pipeline Value:{" "}
                  {r.pipelineValueInr ? formatPriceIndian(r.pipelineValueInr, "buy") : "—"} ·
                  Completed Visits: {r.visitsCompleted} · No-shows: {r.noShows}
                </p>
              </div>

              {r.topHot.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Priority Hot Leads Without Booked Visits
                  </h2>
                  <ul className="mt-2 divide-y divide-slate-100">
                    {r.topHot.map((t) => (
                      <li
                        key={t.leadId}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                      >
                        <div>
                          <Link
                            href={`/crm/leads/${t.leadId}`}
                            className="font-semibold text-[#0F766E] hover:underline"
                          >
                            {t.name}
                          </Link>{" "}
                          <span className="font-mono text-xs text-slate-500">{t.phone}</span>
                        </div>
                        <span className="text-xs text-slate-600">
                          Score {t.score} — {t.reason}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h2 className="mb-2 text-sm font-semibold text-slate-900">
                  WhatsApp Executive Digest
                </h2>
                <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-[#F8F9FA] p-4 font-mono text-xs leading-relaxed text-slate-800">
                  {r.whatsappText}
                </pre>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setErr("");
                      try {
                        await navigator.clipboard.writeText(r.whatsappText);
                        setNote("Copied digest to clipboard.");
                      } catch {
                        setErr("Clipboard permission denied. Select and copy the digest text directly.");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Digest</span>
                  </button>
                  <button
                    type="button"
                    disabled={polishing}
                    onClick={async () => {
                      setPolishing(true);
                      setErr("");
                      try {
                        const headers: Record<string, string> = { "Content-Type": "application/json" };
                        if (s.firebaseUser) {
                          headers.Authorization = `Bearer ${await s.firebaseUser.getIdToken()}`;
                        }
                        const res = await fetch("/api/reports/summary", {
                          method: "POST",
                          headers,
                          body: JSON.stringify({ whatsappText: r.whatsappText }),
                        });
                        const j = await res.json().catch(() => ({}));
                        if (!res.ok) {
                          throw new Error(j.error || `Request failed (${res.status})`);
                        }
                        if (j.text) {
                          setCurrent({ ...r, whatsappText: j.text, summarySource: j.source });
                        }
                        setNote(
                          j.source === "llm"
                            ? "Reworded cleanly by Gemini (numbers unchanged)."
                            : "Gemini key not set — deterministic report preserved."
                        );
                      } catch (e) {
                        setErr(e instanceof Error ? e.message : "Could not polish summary with Gemini.");
                      } finally {
                        setPolishing(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#0F766E]" />
                    <span>{polishing ? "Polishing…" : "Polish with Gemini"}</span>
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {history.length > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Saved Report History</h2>
            <div className="divide-y divide-slate-100">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <button
                    type="button"
                    onClick={() => setCurrent(h)}
                    className="font-semibold text-[#0F766E] hover:underline"
                  >
                    {h.kind.toUpperCase()} · {h.periodKey}
                  </button>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    new {h.newLeads} · hot {h.hot} · visits today {h.visitsToday}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </DashboardShell>
  );
}
