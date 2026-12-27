"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";

export default function HomePage() {
  const { ready, broker } = useStore();
  const router = useRouter();

  useEffect(() => {
    if (ready) {
      router.replace(broker ? "/dashboard" : "/login");
    }
  }, [ready, broker, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
      <p className="text-sm font-medium text-slate-500">Loading workspace…</p>
    </div>
  );
}
