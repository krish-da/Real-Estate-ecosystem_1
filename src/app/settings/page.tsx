"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Cpu, Database, Save, Shield, Sliders, XCircle } from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import UsageMeters from "@/components/ops/UsageMeters";
import { useStore } from "@/lib/store";
import { settingsForBroker, usageSummary } from "@/modules/ops/ops";
import { PLAN_PRESETS, type BrokerSettings, type PlanPreset } from "@/modules/ops/types";

interface OpsStatusResponse {
  firebase?: boolean;
  firebaseProjectId?: string | null;
  gemini?: boolean;
  geminiModels?: string | null;
  whatsapp?: boolean;
  whatsappWebhook?: boolean;
  cron?: boolean;
  note?: string;
}

const CAP_FIELDS: [keyof BrokerSettings["caps"], string][] = [
  ["agentRepliesDaily", "Agent replies / day"],
  ["agentRepliesMonthly", "Agent replies / month"],
  ["followupSendsDaily", "Follow-up sends / day"],
  ["followupSendsMonthly", "Follow-up sends / month"],
  ["llmCallsDaily", "LLM calls / day"],
  ["llmTokensMonthly", "LLM tokens / month"],
  ["llmCostMonthlyInr", "LLM cost cap ₹ / month"],
  ["whatsappDaily", "WhatsApp messages / day"],
  ["whatsappMonthly", "WhatsApp messages / month"],
];

function StatusRow({
  label,
  ok,
  detail,
}: {
  label: string;
  ok: boolean;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 text-sm">
      <div className="flex items-center gap-2.5">
        {ok ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F766E]" />
        ) : (
          <XCircle className="h-4 w-4 shrink-0 text-amber-600" />
        )}
        <span className="font-medium text-slate-900">{label}</span>
      </div>
      <span className="font-mono text-xs text-slate-600">{detail}</span>
    </div>
  );
}

export default function SettingsPage() {
  const { ready, broker, ops, inbox, followups, saveSettings, setPlanPreset } = useStore();
  const router = useRouter();
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyPreset, setBusyPreset] = useState<PlanPreset | null>(null);
  const [status, setStatus] = useState<OpsStatusResponse | null>(null);
  const [statusError, setStatusError] = useState("");

  const settings = useMemo(
    () =>
      broker
        ? settingsForBroker(ops, broker.id, {
            businessName: broker.businessName,
            ownerName: broker.ownerName,
            city: broker.city,
            phone: broker.phone,
          })
        : null,
    [ops, broker]
  );

  const [draft, setDraft] = useState<{ key: string; data: BrokerSettings } | null>(null);

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  useEffect(() => {
    fetch("/api/ops/status")
      .then(async (r) => {
        if (!r.ok) throw new Error(`Status check failed (${r.status})`);
        return (await r.json()) as OpsStatusResponse;
      })
      .then((j) => setStatus(j))
      .catch((e) => setStatusError(e instanceof Error ? e.message : "Could not verify environment status."));
  }, []);

  if (!ready || !broker || !settings) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading settings…</p>
      </div>
    );
  }

  const settingsKey = `${settings.brokerId}:${settings.updatedAt}`;
  const form = draft && draft.key === settingsKey ? draft.data : settings;
  const setForm = (next: BrokerSettings) => setDraft({ key: settingsKey, data: next });

  const usage = usageSummary({
    ops,
    inbox,
    followups,
    brokerId: broker.id,
    now: new Date(),
  });
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

  return (
    <DashboardShell>
      <div className="space-y-8">
        <header className="border-b border-slate-200 pb-6">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            Settings, Usage &amp; Integrations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            All brokerage configuration, rate caps, working hours, and escalation SLAs persist
            directly in Cloud Firestore under your workspace tenant.
          </p>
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
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Sliders className="h-4 w-4 text-[#0F766E]" />
            <h2 className="text-base font-semibold text-slate-900">
              Usage &amp; Spend Meters — {broker.businessName}
            </h2>
          </div>
          <UsageMeters settings={settings} usage={usage} />
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">Plan Preset</h2>
          <p className="mt-1 text-xs text-slate-500">
            Applying a preset updates the usage limits below. You can customize any cap individually
            afterwards.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(Object.keys(PLAN_PRESETS) as PlanPreset[]).map((p) => {
              const active = settings.plan === p;
              return (
                <button
                  key={p}
                  type="button"
                  disabled={busyPreset !== null}
                  onClick={async () => {
                    setBusyPreset(p);
                    setErr("");
                    try {
                      await setPlanPreset(p);
                      setNote(`${PLAN_PRESETS[p].label} caps applied.`);
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : "Could not apply plan preset.");
                    } finally {
                      setBusyPreset(null);
                    }
                  }}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                    active
                      ? "bg-[#0F766E] text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {busyPreset === p ? "Applying…" : PLAN_PRESETS[p].label}
                </button>
              );
            })}
          </div>
        </section>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setErr("");
            if (form.profile.businessName.trim().length < 2 || form.profile.ownerName.trim().length < 2) {
              setErr("Business name and owner name must each be at least 2 characters.");
              return;
            }
            setSaving(true);
            try {
              await saveSettings(form);
              setNote(
                "Workspace settings saved. Updated caps and IST hours take effect immediately."
              );
            } catch (error) {
              setErr(error instanceof Error ? error.message : "Could not save settings.");
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-6 rounded-xl border border-slate-200 bg-white p-6"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Brokerage Profile</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                <span>Business Name *</span>
                <input
                  required
                  minLength={2}
                  value={form.profile.businessName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      profile: { ...form.profile, businessName: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                <span>Owner / Principal Name *</span>
                <input
                  required
                  minLength={2}
                  value={form.profile.ownerName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      profile: { ...form.profile, ownerName: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                <span>Primary City</span>
                <input
                  value={form.profile.city}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      profile: { ...form.profile, city: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                <span>Business Phone</span>
                <input
                  value={form.profile.phone}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      profile: { ...form.profile, phone: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-normal text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6">
            <h2 className="text-base font-semibold text-slate-900">Working &amp; Quiet Hours (IST)</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                <span>Work Start</span>
                <input
                  type="time"
                  value={form.workingHours.start}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      workingHours: { ...form.workingHours, start: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-normal text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                <span>Work End</span>
                <input
                  type="time"
                  value={form.workingHours.end}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      workingHours: { ...form.workingHours, end: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-normal text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                <span>Quiet Start (no follow-ups)</span>
                <input
                  type="time"
                  value={form.workingHours.quietStart}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      workingHours: { ...form.workingHours, quietStart: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-normal text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                <span>Quiet End</span>
                <input
                  type="time"
                  value={form.workingHours.quietEnd}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      workingHours: { ...form.workingHours, quietEnd: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-normal text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6">
            <h2 className="text-base font-semibold text-slate-900">
              Usage Caps <span className="text-xs font-normal text-slate-500">(0 pauses channel)</span>
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CAP_FIELDS.map(([k, label]) => (
                <label key={k} className="block space-y-1.5 text-xs font-semibold text-slate-700">
                  <span>{label}</span>
                  <input
                    type="number"
                    min={0}
                    value={form.caps[k]}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        caps: { ...form.caps, [k]: num(e.target.value) },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-normal tabular-nums text-slate-900 focus:border-[#0F766E] focus:outline-none"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#0F766E]" />
              <h2 className="text-base font-semibold text-slate-900">
                Human Takeover &amp; Escalation SLA
              </h2>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-700">
              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={form.takeover.autoEscalate}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      takeover: { ...form.takeover, autoEscalate: e.target.checked },
                    })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <span>
                  Auto-escalate pricing negotiation, legal/RERA questions, loan advice, payment
                  disputes, or direct human requests
                </span>
              </label>

              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={form.takeover.visitRemindersDuringTakeover}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      takeover: {
                        ...form.takeover,
                        visitRemindersDuringTakeover: e.target.checked,
                      },
                    })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <span>Continue sending scheduled site-visit reminders during manual takeover</span>
              </label>

              <label className="block max-w-xs space-y-1.5 pt-2 text-xs font-semibold text-slate-700">
                <span>Escalation SLA (minutes)</span>
                <input
                  type="number"
                  min={5}
                  value={form.takeover.slaMinutes}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      takeover: {
                        ...form.takeover,
                        slaMinutes: Math.max(5, num(e.target.value)),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-normal tabular-nums text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-5">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? "Saving…" : "Save Settings"}</span>
            </button>
          </div>
        </form>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#0F766E]" />
              <h2 className="text-base font-semibold text-slate-900">
                Platform &amp; Environment Connections
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Cpu className="h-3.5 w-3.5" />
              <span>Presence check only</span>
            </span>
          </div>

          {statusError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {statusError}
            </div>
          ) : !status ? (
            <p className="py-4 text-sm text-slate-500">Checking server environment…</p>
          ) : (
            <div className="divide-y divide-slate-100">
              <StatusRow
                label="Google Firebase (Auth + Cloud Firestore)"
                ok={Boolean(status.firebase)}
                detail={
                  status.firebase
                    ? `Connected (${status.firebaseProjectId ?? "configured"})`
                    : "Not configured"
                }
              />
              <StatusRow
                label="Gemini AI + LangChain Embeddings (Server-side GEMINI_API_KEY)"
                ok={Boolean(status.gemini)}
                detail={
                  status.gemini
                    ? status.geminiModels ?? "Configured"
                    : "Missing GEMINI_API_KEY in server secrets"
                }
              />
              <StatusRow
                label="WhatsApp Cloud API"
                ok={Boolean(status.whatsapp)}
                detail={
                  status.whatsapp
                    ? "Live Meta delivery active"
                    : "Not configured (threads record locally in Firestore)"
                }
              />
              <StatusRow
                label="WhatsApp Webhook Verification"
                ok={Boolean(status.whatsappWebhook)}
                detail={status.whatsappWebhook ? "Configured" : "Not configured"}
              />
              <StatusRow
                label="Background Follow-Up Cron Secret"
                ok={Boolean(status.cron)}
                detail={status.cron ? "Configured" : "Not configured"}
              />
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
