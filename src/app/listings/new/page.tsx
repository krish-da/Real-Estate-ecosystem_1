"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import ListingForm from "@/components/ListingForm";
import { useStore } from "@/lib/store";

export default function NewListingPage() {
  const { ready, broker } = useStore();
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

  return (
    <DashboardShell>
      <ListingForm />
    </DashboardShell>
  );
}
