"use client";
import { Search } from "lucide-react";
import type { ListingFilter } from "@/lib/listings";

export default function ListingFilters({
  value,
  onChange,
}: {
  value: ListingFilter;
  onChange: (f: ListingFilter) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="relative sm:col-span-2 lg:col-span-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          placeholder="Search area, project, title…"
          value={value.q ?? ""}
          onChange={(e) => onChange({ ...value, q: e.target.value })}
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
        />
      </div>

      <select
        value={value.type ?? "all"}
        onChange={(e) => onChange({ ...value, type: e.target.value as ListingFilter["type"] })}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-[#0F766E]"
      >
        <option value="all">Buy &amp; Rent</option>
        <option value="buy">Buy / Sale</option>
        <option value="rent">Rent</option>
      </select>

      <select
        value={value.bhk ?? 0}
        onChange={(e) => onChange({ ...value, bhk: Number(e.target.value) || undefined })}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-[#0F766E]"
      >
        <option value={0}>Any BHK</option>
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>
            {n} BHK
          </option>
        ))}
      </select>

      <select
        value={value.availability ?? "all"}
        onChange={(e) => onChange({ ...value, availability: e.target.value })}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-[#0F766E]"
      >
        <option value="all">Any status</option>
        <option value="available">Available</option>
        <option value="on_hold">On hold</option>
        <option value="sold">Sold</option>
        <option value="rented">Rented</option>
      </select>
    </div>
  );
}
