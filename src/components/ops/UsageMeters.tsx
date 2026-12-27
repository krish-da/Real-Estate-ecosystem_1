"use client";
import type { BrokerSettings } from "@/modules/ops/types";
import type { UsageSummary } from "@/modules/ops/ops";

function Meter({
  label,
  used,
  cap,
  suffix = "",
}: {
  label: string;
  used: number;
  cap: number;
  suffix?: string;
}) {
  const pct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 100;
  const barColor =
    pct >= 100
      ? "bg-red-700"
      : pct >= 80
        ? "bg-amber-600"
        : "bg-[#0F766E]";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-slate-900">
          {suffix === "₹" ? `₹${used.toLocaleString("en-IN")}` : used.toLocaleString("en-IN")}
          {" / "}
          {cap === 0
            ? "Paused"
            : suffix === "₹"
              ? `₹${cap.toLocaleString("en-IN")}`
              : cap.toLocaleString("en-IN")}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded bg-slate-100">
        <div
          className={`h-full transition-all ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function UsageMeters({
  settings,
  usage,
}: {
  settings: BrokerSettings;
  usage: UsageSummary;
}) {
  const c = settings.caps;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <Meter
          label="Agent replies today (IST)"
          used={usage.agentRepliesToday}
          cap={c.agentRepliesDaily}
        />
        <Meter
          label="Agent replies this month"
          used={usage.agentRepliesMonth}
          cap={c.agentRepliesMonthly}
        />
        <Meter
          label="Follow-up sends today"
          used={usage.followupSendsToday}
          cap={c.followupSendsDaily}
        />
        <Meter
          label="Follow-up sends this month"
          used={usage.followupSendsMonth}
          cap={c.followupSendsMonthly}
        />
        <Meter
          label="WhatsApp messages today"
          used={usage.whatsappToday}
          cap={c.whatsappDaily}
        />
        <Meter
          label="WhatsApp messages this month"
          used={usage.whatsappMonth}
          cap={c.whatsappMonthly}
        />
        <Meter
          label="LLM calls today"
          used={usage.llmCallsToday}
          cap={c.llmCallsDaily}
        />
        <Meter
          label="LLM tokens this month"
          used={usage.llmTokensMonth}
          cap={c.llmTokensMonthly}
        />
        <Meter
          label="LLM cost this month (est.)"
          used={Math.round(usage.llmCostMonthInr)}
          cap={c.llmCostMonthlyInr}
          suffix="₹"
        />
      </div>

      <div className="rounded-lg border border-slate-200 bg-[#F8F9FA] px-4 py-3 text-xs leading-relaxed text-slate-600">
        Estimated spend this month:{" "}
        <span className="font-mono font-semibold tabular-nums text-slate-900">
          ₹{usage.totalCostMonthInrEst.toLocaleString("en-IN")}
        </span>{" "}
        (LLM ₹{usage.llmCostMonthInr.toLocaleString("en-IN")} + WhatsApp service est. ₹
        {usage.whatsappCostMonthInrEst.toLocaleString("en-IN")}). Estimates only — provider billing
        is authoritative. Caps reset at IST midnight and month start; at cap, LLM falls back to
        deterministic routing and follow-ups queue cleanly.
      </div>
    </div>
  );
}
