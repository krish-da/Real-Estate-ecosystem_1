import Link from "next/link";
import { ArrowLeft, Building2 } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8F9FA] px-4 text-center">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-[#0F766E]/10 text-[#0F766E]">
          <Building2 className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The workspace page you requested could not be found or has moved.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Return to Workspace</span>
        </Link>
      </div>
    </div>
  );
}
