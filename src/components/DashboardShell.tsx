"use client";
import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BookOpen,
  Building2,
  Calendar,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Repeat,
  Settings,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/knowledge", label: "Knowledge Base", icon: BookOpen },
  { href: "/inbox", label: "WhatsApp Inbox", icon: MessageSquare },
  { href: "/crm", label: "Leads & CRM", icon: Users },
  { href: "/calendar", label: "Calendar", icon: Calendar },
  { href: "/followups", label: "Follow-ups", icon: Repeat },
  { href: "/reports", label: "Owner Reports", icon: FileBarChart2 },
  { href: "/takeover", label: "Escalations", icon: ShieldAlert },
  { href: "/audit", label: "Audit & Runs", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const { broker, logout } = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  function isActive(href: string) {
    return pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
  }

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 px-5 py-5">
        <Link
          href="/dashboard"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 text-slate-900"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white">
            <Building2 className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold tracking-tight text-slate-900">
              LeadAgent
            </span>
            <span className="block truncate text-xs text-slate-500">
              {broker?.businessName ?? "Brokerage Console"}
            </span>
          </span>
        </Link>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
                active
                  ? "bg-[#0F766E]/10 text-[#0F766E]"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#0F766E]" : "text-slate-400"}`} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4">
        <div className="mb-3 min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">
            {broker?.ownerName || "Broker"}
          </p>
          <p className="truncate text-xs text-slate-500">
            {broker?.email}
          </p>
          {broker?.city && (
            <p className="mt-0.5 truncate text-xs text-slate-400">{broker.city}</p>
          )}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#0F172A] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-slate-200 lg:bg-white">
        {navContent}
      </aside>

      {/* Mobile Top Bar (< 15% height) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F766E] text-white">
            <Building2 className="h-4 w-4" />
          </span>
          <span className="font-semibold text-slate-900">
            {broker?.businessName ?? "LeadAgent"}
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[82vw] bg-white shadow-xl">
            {navContent}
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </div>
      </main>
    </div>
  );
}
