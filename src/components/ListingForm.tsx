"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Sparkles } from "lucide-react";
import type { Listing, ListingInput } from "@/lib/types";
import { useStore } from "@/lib/store";

const blank: ListingInput = {
  title: "",
  type: "buy",
  area: "",
  city: "",
  bhk: 3,
  priceInr: 0,
  furnishing: "semi",
  availability: "available",
  description: "",
  photoUrl: "",
  publicLocation: "",
  locationIsPublic: false,
  ownerName: "",
  ownerPhone: "",
};

export default function ListingForm({ existing }: { existing?: Listing }) {
  const { addListing, editListing } = useStore();
  const router = useRouter();
  const [f, setF] = useState<ListingInput>(
    existing
      ? {
          title: existing.title,
          type: existing.type,
          area: existing.area,
          city: existing.city,
          bhk: existing.bhk,
          priceInr: existing.priceInr,
          furnishing: existing.furnishing,
          availability: existing.availability,
          description: existing.description,
          photoUrl: existing.photoUrl,
          publicLocation: existing.publicLocation ?? "",
          locationIsPublic: Boolean(existing.locationIsPublic),
          ownerName: existing.ownerName,
          ownerPhone: existing.ownerPhone,
        }
      : blank
  );
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof ListingInput>(k: K, v: ListingInput[K]) =>
    setF((prev) => ({ ...prev, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (f.priceInr <= 0) {
      setErr("Enter a valid price in INR.");
      return;
    }
    setBusy(true);
    try {
      if (existing) await editListing(existing.id, f);
      else await addListing(f);
      router.push("/dashboard");
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="max-w-3xl space-y-6 rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
    >
      <div className="border-b border-slate-100 pb-4">
        <h1 className="text-2xl font-bold text-slate-900">
          {existing ? "Edit Property Listing" : "Add Property Listing"}
        </h1>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
          <Sparkles className="h-4 w-4 text-[#0F766E]" />
          <span>
            Public property details are automatically indexed into your brokerage RAG engine.
          </span>
        </p>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Property Title *
        </label>
        <input
          required
          value={f.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder="e.g. Lodha Belmondo 3 BHK Sky Villa"
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Listing Type
          </label>
          <select
            value={f.type}
            onChange={(e) => set("type", e.target.value as ListingInput["type"])}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
          >
            <option value="buy">Buy / Sale</option>
            <option value="rent">Rent</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Configuration (BHK)
          </label>
          <select
            value={f.bhk}
            onChange={(e) => set("bhk", Number(e.target.value))}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} BHK
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Micro-Market / Locality *
          </label>
          <input
            required
            value={f.area}
            onChange={(e) => set("area", e.target.value)}
            placeholder="e.g. Baner, Koregaon Park"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            City *
          </label>
          <input
            required
            value={f.city}
            onChange={(e) => set("city", e.target.value)}
            placeholder="e.g. Pune, Mumbai"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            {f.type === "rent" ? "Monthly Rent (₹ INR) *" : "Asking Price (₹ INR) *"}
          </label>
          <input
            required
            type="number"
            min={1}
            value={f.priceInr || ""}
            onChange={(e) => set("priceInr", Number(e.target.value))}
            placeholder={f.type === "rent" ? "35000" : "12500000"}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums text-slate-900 outline-none focus:border-[#0F766E]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Furnishing
          </label>
          <select
            value={f.furnishing}
            onChange={(e) => set("furnishing", e.target.value as ListingInput["furnishing"])}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
          >
            <option value="unfurnished">Unfurnished</option>
            <option value="semi">Semi-furnished</option>
            <option value="fully">Fully furnished</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Availability
          </label>
          <select
            value={f.availability}
            onChange={(e) => set("availability", e.target.value as ListingInput["availability"])}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
          >
            <option value="available">Available</option>
            <option value="on_hold">On hold</option>
            <option value="sold">Sold</option>
            <option value="rented">Rented</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Property Image URL (HTTPS)
          </label>
          <input
            value={f.photoUrl}
            onChange={(e) => set("photoUrl", e.target.value)}
            placeholder="https://images.example.com/tower.jpg"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Public Visit Meeting Point / Pin
          </label>
          <input
            value={f.publicLocation ?? ""}
            onChange={(e) => set("publicLocation", e.target.value)}
            placeholder="e.g. Sales Lounge Gate 2"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
          />
        </div>
        <label className="flex items-center gap-2.5 pt-6 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={Boolean(f.locationIsPublic)}
            onChange={(e) => set("locationIsPublic", e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
          />
          <span>Share exact meeting point automatically in booking confirmations</span>
        </label>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Public Specifications &amp; Highlights
        </label>
        <textarea
          rows={4}
          value={f.description}
          onChange={(e) => set("description", e.target.value)}
          placeholder="Carpet area, tower/floor, facing, RERA status, parking, possession date, amenities…"
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
        />
      </div>

      <fieldset className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
        <legend className="flex items-center gap-1.5 px-2 text-xs font-semibold uppercase tracking-wide text-amber-800">
          <Lock className="h-3.5 w-3.5" />
          <span>Private Owner Details (Never shared with clients or indexed by AI)</span>
        </legend>
        <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">Owner / Seller Name</label>
            <input
              value={f.ownerName}
              onChange={(e) => set("ownerName", e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Owner Phone</label>
            <input
              value={f.ownerPhone}
              onChange={(e) => set("ownerPhone", e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
            />
          </div>
        </div>
      </fieldset>

      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {err}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
        >
          {busy ? "Saving & Indexing…" : existing ? "Save Changes" : "Publish Listing"}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
