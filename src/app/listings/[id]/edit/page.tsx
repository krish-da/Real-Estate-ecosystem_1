"use client";
import { use, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import ListingForm from "@/components/ListingForm";
import { useStore } from "@/lib/store";

export default function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { ready, broker, listings } = useStore();
  const router = useRouter();

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  if (!ready || !broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading workspace…</p>
      </div>
    );
  }

  const listing = listings.find((l) => l.id === id && l.brokerId === broker.id);

  return (
    <DashboardShell>
      {listing ? (
        <ListingForm existing={listing} />
      ) : (
        <div className="max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="text-base font-semibold text-amber-950">Listing not found</h2>
          <p className="mt-1 text-sm text-amber-800">
            This listing does not exist in your brokerage workspace or belongs to another tenant.
          </p>
          <Link
            href="/dashboard"
            className="mt-4 inline-block text-sm font-semibold text-[#0F766E] hover:underline"
          >
            Return to overview
          </Link>
        </div>
      )}
    </DashboardShell>
  );
}
