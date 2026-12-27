"use client";
import Link from "next/link";
import type { Client, ClientRequirement, Lead } from "@/modules/crm/types";
import { scoreLead } from "@/modules/crm/scoring";
import { formatInr } from "@/lib/listings";

export function ScoreText({ lead, req }: { lead: Lead; req?: ClientRequirement }) {
  const s = scoreLead(lead, req);
  const tone =
    s.label === "hot"
      ? "text-red-700"
      : s.label === "warm"
        ? "text-amber-700"
        : "text-slate-500";
  return (
    <span
      className={`font-mono text-xs font-semibold tabular-nums ${tone}`}
      title={s.reasons.join("\n")}
    >
      {s.label.toUpperCase()} · {s.score}
    </span>
  );
}

export function requirementSummary(r?: ClientRequirement): string {
  if (!r) return "No requirement saved";
  const budget = r.budgetMax
    ? `${formatInr(r.budgetMin)}–${formatInr(r.budgetMax)}`
    : "Budget open";
  return `${r.type === "buy" ? "Buy" : "Rent"} · ${r.bhk ? `${r.bhk} BHK · ` : ""}${
    r.areas.join(", ") || "Area open"
  } · ${budget} · ${r.timeline.replace(/_/g, " ")}`;
}

export function LeadCard({
  lead,
  client,
  req,
}: {
  lead: Lead;
  client?: Client;
  req?: ClientRequirement;
}) {
  return (
    <Link
      href={`/crm/leads/${lead.id}`}
      className="block rounded-xl border border-slate-200 bg-white p-3.5 transition-all hover:border-[#0F766E]/40 hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="truncate text-sm font-semibold text-slate-900">
          {client?.name ?? "Unknown client"}
        </span>
        <ScoreText lead={lead} req={req} />
      </div>
      <p className="mt-1 font-mono text-xs text-slate-500">
        {client?.phone || "No phone"} · {lead.source}
      </p>
      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
        {requirementSummary(req)}
      </p>
    </Link>
  );
}
