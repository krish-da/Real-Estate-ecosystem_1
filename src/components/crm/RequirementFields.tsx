"use client";
import React from "react";

export interface ReqFormState {
  type: "buy" | "rent";
  budgetMin: string;
  budgetMax: string;
  areas: string;
  bhk: string;
  furnishing: "any" | "unfurnished" | "semi" | "fully";
  timeline: string;
  loanStatus: string;
  notes: string;
}

export const emptyReq: ReqFormState = {
  type: "buy",
  budgetMin: "",
  budgetMax: "",
  areas: "",
  bhk: "",
  furnishing: "any",
  timeline: "1_month",
  loanStatus: "unknown",
  notes: "",
};

export function reqFromForm(f: ReqFormState) {
  return {
    type: f.type,
    budgetMin: Number(f.budgetMin) || 0,
    budgetMax: Number(f.budgetMax) || 0,
    areas: f.areas
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean),
    bhk: f.bhk ? Number(f.bhk) : null,
    furnishing: f.furnishing,
    timeline: f.timeline as never,
    loanStatus: f.loanStatus as never,
    notes: f.notes,
  };
}

export default function RequirementFields({
  value,
  onChange,
}: {
  value: ReqFormState;
  onChange: (v: ReqFormState) => void;
}) {
  const set =
    (k: keyof ReqFormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      onChange({ ...value, [k]: e.target.value });

  const inputCls =
    "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Buy or Rent
          </label>
          <select value={value.type} onChange={set("type")} className={inputCls}>
            <option value="buy">Buy / Purchase</option>
            <option value="rent">Rent / Lease</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Configuration (BHK)
          </label>
          <select value={value.bhk} onChange={set("bhk")} className={inputCls}>
            <option value="">Any BHK</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} BHK
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Budget Min (₹ INR)
          </label>
          <input
            type="number"
            min="0"
            value={value.budgetMin}
            onChange={set("budgetMin")}
            placeholder="8500000"
            className={`${inputCls} tabular-nums`}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Budget Max (₹ INR)
          </label>
          <input
            type="number"
            min="0"
            value={value.budgetMax}
            onChange={set("budgetMax")}
            placeholder="12500000"
            className={`${inputCls} tabular-nums`}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Preferred Areas (comma separated)
          </label>
          <input
            value={value.areas}
            onChange={set("areas")}
            placeholder="Hinjewadi, Baner, Wakad"
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Furnishing
          </label>
          <select value={value.furnishing} onChange={set("furnishing")} className={inputCls}>
            <option value="any">Any</option>
            <option value="unfurnished">Unfurnished</option>
            <option value="semi">Semi-furnished</option>
            <option value="fully">Fully furnished</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Move-in / Purchase Timeline
          </label>
          <select value={value.timeline} onChange={set("timeline")} className={inputCls}>
            <option value="immediate">Immediate</option>
            <option value="1_month">Within 1 month</option>
            <option value="3_months">Within 3 months</option>
            <option value="6_months">Within 6 months</option>
            <option value="just_exploring">Just exploring</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Loan Status
          </label>
          <select value={value.loanStatus} onChange={set("loanStatus")} className={inputCls}>
            <option value="pre_approved">Loan pre-approved</option>
            <option value="applied">Loan applied</option>
            <option value="not_started">Loan not started</option>
            <option value="cash_buyer">Cash buyer</option>
            <option value="unknown">Unknown / rent</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Custom Client Notes &amp; Preferences
        </label>
        <textarea
          value={value.notes}
          onChange={set("notes")}
          rows={2}
          placeholder="School proximity, Vastu preference, floor level, builder preference…"
          className={inputCls}
        />
      </div>
    </div>
  );
}
