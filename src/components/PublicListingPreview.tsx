import type { PublicListing } from "@/lib/types";
import { formatInr } from "@/lib/listings";

export default function PublicListingPreview({ listing }: { listing: PublicListing }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <span className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
        {listing.type === "buy" ? "For Sale" : "For Rent"}
      </span>
      <h3 className="mt-1 text-base font-semibold text-slate-900">{listing.title}</h3>
      <p className="mt-1 text-xs text-slate-500">
        {listing.bhk} BHK · {listing.area}
        {listing.city ? `, ${listing.city}` : ""}
      </p>
      <p className="mt-2 tabular-nums text-lg font-bold text-[#0F766E]">
        {formatInr(listing.priceInr)}
        {listing.type === "rent" ? "/ month" : ""}
      </p>
      <p className="mt-2 text-sm text-slate-600">{listing.description}</p>
    </div>
  );
}
