"use client";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Lock, MapPin, Pencil, Trash2 } from "lucide-react";
import type { Listing } from "@/lib/types";
import { formatInr } from "@/lib/listings";
import { useStore } from "@/lib/store";
import propertyFallbackImg from "@/assets/images/property_fallback_showcase_1798286511869.jpg";

export default function ListingCard({ listing }: { listing: Listing }) {
  const { removeListing } = useStore();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const isRemoteUrl =
    listing.photoUrl.startsWith("https://") || listing.photoUrl.startsWith("http://");

  async function handleDelete() {
    setDeleting(true);
    setDeleteError("");
    try {
      await removeListing(listing.id);
      setConfirming(false);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Could not delete listing.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-shadow hover:shadow-md">
      <div className="relative h-48 w-full bg-slate-100">
        <Image
          src={isRemoteUrl ? listing.photoUrl : propertyFallbackImg}
          alt={listing.title}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
          referrerPolicy="no-referrer"
          className="object-cover"
        />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
          <span className="text-[#0F766E]">
            {listing.type === "buy" ? "For Sale" : "For Rent"}
          </span>
          <span>{listing.availability.replace("_", " ")}</span>
        </div>

        <div>
          <h3 className="text-base font-semibold leading-snug text-slate-900">
            {listing.title}
          </h3>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">
              {listing.bhk} BHK · {listing.area}
              {listing.city ? `, ${listing.city}` : ""} · {listing.furnishing}
            </span>
          </p>
        </div>

        <p className="tabular-nums text-xl font-bold text-[#0F766E]">
          {formatInr(listing.priceInr)}
          {listing.type === "rent" ? (
            <span className="text-xs font-normal text-slate-500"> / month</span>
          ) : null}
        </p>

        {listing.description && (
          <p className="line-clamp-2 text-sm leading-relaxed text-slate-600">
            {listing.description}
          </p>
        )}

        <div className="mt-auto space-y-3 pt-2">
          <div className="flex items-center gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span className="truncate">
              Private: {listing.ownerName || "Owner TBD"} · {listing.ownerPhone || "No phone"}
            </span>
          </div>

          {deleteError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {deleteError}
            </div>
          )}

          <div className="flex items-center gap-2">
            <Link
              href={`/listings/${listing.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </Link>

            {confirming ? (
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {deleting ? "Deleting…" : "Confirm delete"}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    setConfirming(false);
                    setDeleteError("");
                  }}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDeleteError("");
                  setConfirming(true);
                }}
                className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
