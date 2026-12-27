"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, CheckCircle2, Lock, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useStore } from "@/lib/store";
import loginHeroImg from "@/assets/images/login_architecture_hero_1798286509059.jpg";

export default function LoginPage() {
  const {
    ready,
    firebaseUser,
    needsOnboarding,
    workspaceError,
    broker,
    loginWithGoogle,
    completeOnboarding,
    retryHydration,
    logout,
  } = useStore();
  const router = useRouter();

  const [authError, setAuthError] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const [businessName, setBusinessName] = useState("");
  const [ownerNameDraft, setOwnerNameDraft] = useState<string | null>(null);
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [savingWorkspace, setSavingWorkspace] = useState(false);

  const ownerName = ownerNameDraft ?? firebaseUser?.displayName ?? "";

  useEffect(() => {
    if (ready && broker) {
      router.replace("/dashboard");
    }
  }, [ready, broker, router]);

  async function handleGoogleLogin() {
    setAuthError("");
    setSigningIn(true);
    try {
      const err = await loginWithGoogle();
      if (err) setAuthError(err);
    } finally {
      setSigningIn(false);
    }
  }

  async function handleOnboardingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    if (businessName.trim().length < 2 || ownerName.trim().length < 2) {
      setAuthError("Please enter your brokerage name and full name.");
      return;
    }
    setSavingWorkspace(true);
    try {
      const err = await completeOnboarding({
        businessName: businessName.trim(),
        ownerName: ownerName.trim(),
        city: city.trim(),
        phone: phone.trim(),
      });
      if (err) setAuthError(err);
      else router.replace("/dashboard");
    } finally {
      setSavingWorkspace(false);
    }
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm font-medium text-slate-500">Connecting to workspace…</p>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen bg-[#F8F9FA] lg:grid-cols-2">
      {/* Left Architectural Panel */}
      <div className="relative hidden overflow-hidden bg-slate-900 lg:block">
        <Image
          src={loginHeroImg}
          alt="Luxury residential towers architectural view"
          fill
          sizes="(min-width: 1024px) 50vw, 100vw"
          referrerPolicy="no-referrer"
          className="object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/20" />
        <div className="relative z-10 flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <Building2 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-base font-semibold tracking-tight">Remix LeadAgent</p>
              <p className="text-xs text-slate-300">Brokerage Intelligence Platform</p>
            </div>
          </div>

          <div className="max-w-lg space-y-6">
            <h1 className="text-3xl font-bold leading-tight text-white xl:text-4xl">
              Real estate lead orchestration, strictly grounded in your project data.
            </h1>
            <p className="text-base leading-relaxed text-slate-300">
              Every response, property recommendation, and payment schedule explanation is powered by
              LangChain RAG + Gemini over your verified brochures, RERA filings, and live inventory.
            </p>
            <div className="grid grid-cols-1 gap-3 border-t border-white/15 pt-6 text-sm text-slate-200 sm:grid-cols-2">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                <span>Multi-tenant Firebase security isolation</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                <span>Zero-hallucination project RAG citations</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                <span>Owner contact details never exposed to leads</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                <span>IST site-visit booking &amp; follow-up engine</span>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Production Firebase Workspace · Google Auth Verified
          </p>
        </div>
      </div>

      {/* Right Authentication / Onboarding Panel */}
      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <motion.div
          initial={{ opacity: 0.92, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
        >
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <Building2 className="h-4 w-4" />
            </span>
            <span className="text-lg font-bold text-slate-900">LeadAgent</span>
          </div>

          {firebaseUser && !broker && !needsOnboarding && workspaceError ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Workspace Sync Interrupted</h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Signed in as <span className="font-medium text-slate-900">{firebaseUser.email}</span>.
                  Cloud Firestore returned an error while loading your brokerage workspace.
                </p>
              </div>

              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {workspaceError}
              </div>

              <button
                type="button"
                disabled={retrying}
                onClick={async () => {
                  setRetrying(true);
                  setAuthError("");
                  try {
                    await retryHydration();
                  } catch (e) {
                    setAuthError(e instanceof Error ? e.message : String(e));
                  } finally {
                    setRetrying(false);
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
              >
                <span>{retrying ? "Retrying Connection…" : "Retry Loading Workspace"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              {authError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={() => logout()}
                className="w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Sign Out
              </button>
            </div>
          ) : !firebaseUser || !needsOnboarding ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Sign in to your brokerage</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Access your private inventory, buyer CRM, WhatsApp AI copilot, and grounded project
                  knowledge base with your verified Google account.
                </p>
              </div>

              {authError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={signingIn}
                className="flex w-full items-center justify-center gap-3 rounded-lg bg-[#0F766E] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
              >
                <span>{signingIn ? "Signing in with Google…" : "Continue with Google"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <p className="border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
                Each Google account provisions an isolated brokerage workspace stored securely in
                Cloud Firestore with strict tenant access rules.
              </p>
            </div>
          ) : (
            <form onSubmit={handleOnboardingSubmit} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Create Brokerage Workspace</h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Signed in as <span className="font-medium text-slate-900">{firebaseUser.email}</span>.
                  Set up your brokerage profile to initialize your workspace.
                </p>
              </div>

              {authError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {authError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Brokerage / Agency Name *
                </label>
                <input
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Horizon Realty Advisors"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Principal Broker / Owner Name *
                </label>
                <input
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerNameDraft(e.target.value)}
                  placeholder="Your full name"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Primary City
                  </label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Pune"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Business Phone
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingWorkspace}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
              >
                <span>{savingWorkspace ? "Creating Workspace…" : "Launch Brokerage Workspace"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => logout()}
                className="w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Switch Google Account
              </button>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
}
