"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  MessageSquare,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  UserPlus,
} from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import { useStore } from "@/lib/store";
import { conversationsForBroker, messagesForConversation } from "@/modules/messaging/messaging";
import { getClientForBroker, leadsForBroker } from "@/modules/crm/crm";
import type { PipelineResult } from "@/agents/orchestrator";
import type { RagAnswer } from "@/lib/types";
import { handoverSummary } from "@/modules/ops/ops";

const PROMPT_TEMPLATES = [
  "Hi, looking for a 3 BHK, budget up to 1 Cr, pre-approved loan, need immediately",
  "What is the RERA number, carpet area, and payment plan for your project?",
  "1",
  "Sunday 11 baje",
  "reschedule",
  "cancel visit",
  "Please call me, I want to talk to a human broker",
  "Final price batao, discount chahiye",
  "STOP",
];

export default function InboxPage() {
  const {
    ready,
    broker,
    crm,
    inbox,
    listings,
    knowledgeChunks,
    simulateIncoming,
    simulateNewLead,
    sendManualReply,
    setConversationOptOut,
    sendMatches,
    takeover,
    handBack,
    appointments,
  } = useStore();
  const router = useRouter();

  const [selected, setSelected] = useState<string>("");
  const [manual, setManual] = useState("");
  const [note, setNote] = useState("");
  const [simLead, setSimLead] = useState("");
  const [simText, setSimText] = useState(PROMPT_TEMPLATES[0]);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [useRag, setUseRag] = useState(true);
  const [result, setResult] = useState<(PipelineResult & { ragAnswer?: RagAnswer }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const [takeoverReason, setTakeoverReason] = useState("Broker handling personally");

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  const convs = useMemo(
    () => (broker ? conversationsForBroker(inbox, broker.id) : []),
    [inbox, broker]
  );
  const leads = useMemo(() => (broker ? leadsForBroker(crm, broker.id) : []), [crm, broker]);
  const activeSelected = selected || convs[0]?.id || "";
  const activeSimLead = simLead || leads[0]?.id || "__new__";

  if (!ready || !broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading inbox…</p>
      </div>
    );
  }

  const conv = convs.find((c) => c.id === activeSelected);
  const msgs = conv ? messagesForConversation(inbox, broker.id, conv.id) : [];
  const clientOf = (clientId: string) => getClientForBroker(crm, broker.id, clientId);

  async function runIncomingPipeline() {
    if (!simText.trim()) return;
    if (activeSimLead === "__new__" && newPhone.trim().length < 4) {
      setNote("Enter a valid customer phone number (at least 4 characters) to create a new WhatsApp lead.");
      return;
    }
    setBusy(true);
    setNote("");
    try {
      const r =
        activeSimLead === "__new__"
          ? await simulateNewLead(newName, newPhone, simText, { useRag })
          : await simulateIncoming(activeSimLead, simText, undefined, { useRag });
      setResult(r);
      const lastConv = r.inbox.conversations[r.inbox.conversations.length - 1];
      const matchedConv =
        activeSimLead === "__new__"
          ? lastConv
          : r.inbox.conversations.find((x) => x.leadId === activeSimLead);
      if (matchedConv) setSelected(matchedConv.id);
    } catch (e) {
      setNote(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <header className="flex flex-col gap-3 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              WhatsApp Lead Copilot
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Live Cloud Firestore threads. Grounded RAG answers pull directly from your{" "}
              <span className="font-semibold text-slate-900">
                {knowledgeChunks.length} indexed chunks
              </span>
              .
            </p>
          </div>
          <Link
            href="/knowledge"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#0F766E]" />
            <span>Manage RAG Docs</span>
          </Link>
        </header>

        {note && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {note}
          </div>
        )}

        {/* Split-Pane Inbox */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Thread List */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Conversations ({convs.length})
            </h2>
            {convs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-[#F8F9FA] p-6 text-center text-xs text-slate-500">
                No WhatsApp threads yet. Route an incoming customer message below to create one.
              </div>
            ) : (
              <div className="space-y-2">
                {convs.map((c) => {
                  const cl = clientOf(c.clientId);
                  const last = messagesForConversation(inbox, broker.id, c.id).slice(-1)[0];
                  const active = c.id === activeSelected;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelected(c.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        active
                          ? "border-[#0F766E] bg-[#0F766E]/5"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {cl?.name ?? c.customerPhone}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {c.lastMessageAt.slice(11, 16)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        {last?.body ?? "No messages yet"}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-semibold">
                        {c.humanTakeover && <span className="text-amber-700">HUMAN TAKEOVER</span>}
                        {c.optedOut && <span className="text-red-700">OPTED OUT</span>}
                        {c.bookingState && c.bookingState.stage !== "idle" && (
                          <span className="text-[#0F766E]">
                            {c.bookingState.stage.replace(/_/g, " ").toUpperCase()}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right Conversation Window */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8">
            {!conv ? (
              <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                <MessageSquare className="h-9 w-9 text-slate-300" />
                <p className="mt-3 text-sm font-semibold text-slate-700">Select a conversation</p>
                <p className="mt-1 text-xs text-slate-500">
                  Or start a live customer conversation in the pipeline runner below.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {clientOf(conv.clientId)?.name ?? "Lead"}{" "}
                      <span className="font-mono text-xs font-normal text-slate-500">
                        · {conv.customerPhone}
                      </span>
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/crm/leads/${conv.leadId}`}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      CRM Profile
                    </Link>

                    {conv.humanTakeover ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={async () => {
                          setActionBusy(true);
                          try {
                            await handBack(conv.id);
                            setNote("Handed back — AI agent resumed.");
                          } catch (e) {
                            setNote(e instanceof Error ? e.message : String(e));
                          } finally {
                            setActionBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
                      >
                        <Play className="h-3 w-3" />
                        <span>Resume AI Agent</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setTakeoverOpen((v) => !v)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        Take Over
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          await setConversationOptOut(conv.id, !conv.optedOut);
                        } catch (e) {
                          setNote(e instanceof Error ? e.message : String(e));
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {conv.optedOut ? "Mark Opted In" : "Opt Out"}
                    </button>

                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          const r = await sendMatches(conv.leadId);
                          setResult(r);
                          setNote("Matching property cards sent into thread.");
                        } catch (e) {
                          setNote(e instanceof Error ? e.message : String(e));
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-teal-50 disabled:opacity-60"
                    >
                      Send Matches
                    </button>
                  </div>
                </div>

                {takeoverOpen && !conv.humanTakeover && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setActionBusy(true);
                      try {
                        await takeover(conv.id, takeoverReason.trim() || "Broker handling personally");
                        setTakeoverOpen(false);
                        setNote("Human takeover enabled — AI replies paused.");
                      } catch (err) {
                        setNote(err instanceof Error ? err.message : String(err));
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="mt-3 flex flex-col gap-2 rounded-lg border border-slate-200 bg-[#F8F9FA] p-3 sm:flex-row"
                  >
                    <input
                      value={takeoverReason}
                      onChange={(e) => setTakeoverReason(e.target.value)}
                      placeholder="Takeover reason (recorded in audit)"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      Confirm Takeover
                    </button>
                  </form>
                )}

                {conv.humanTakeover && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <ShieldAlert className="h-4 w-4 text-amber-700" />
                      <span>
                        Human takeover active
                        {conv.takeoverReason ? ` — ${conv.takeoverReason}` : ""}
                      </span>
                    </p>
                    <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-amber-900">
                      {handoverSummary({
                        crm,
                        inbox,
                        listings,
                        appointments,
                        brokerId: broker.id,
                        leadId: conv.leadId,
                      })}
                    </pre>
                  </div>
                )}

                {/* Chat Transcript */}
                <div className="my-4 flex max-h-[440px] flex-1 flex-col gap-3 overflow-y-auto rounded-xl border border-slate-200 bg-[#F8F9FA] p-4">
                  {msgs.map((m) => {
                    const isOutbound = m.direction === "outbound";
                    const isHuman = m.sender === "human";
                    return (
                      <div
                        key={m.id}
                        className={`max-w-[82%] rounded-xl px-4 py-2.5 text-sm ${
                          isOutbound
                            ? isHuman
                              ? "self-end border border-blue-200 bg-blue-50 text-slate-900"
                              : "self-end border border-teal-200 bg-teal-50 text-slate-900"
                            : "self-start border border-slate-200 bg-white text-slate-900"
                        }`}
                      >
                        <p className="font-mono text-[11px] font-semibold text-slate-500">
                          {m.sender === "customer"
                            ? "Customer"
                            : m.sender === "agent"
                              ? "AI Agent"
                              : "Broker"}{" "}
                          · {m.createdAt.slice(11, 16)} · {m.status}
                        </p>
                        <p className="mt-1 whitespace-pre-wrap leading-relaxed">{m.body}</p>
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!manual.trim()) return;
                    try {
                      setNote(await sendManualReply(conv.id, manual));
                      setManual("");
                    } catch (err) {
                      setNote(String((err as Error).message ?? err));
                    }
                  }}
                  className="flex gap-2"
                >
                  <input
                    placeholder="Write a manual WhatsApp reply as broker…"
                    value={manual}
                    onChange={(e) => setManual(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59]"
                  >
                    <Send className="h-4 w-4" />
                    <span>Send</span>
                  </button>
                </form>
              </>
            )}
          </section>
        </div>

        {/* Inbound Pipeline & Grounded RAG Runner */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Inbound Message Pipeline &amp; RAG Grounding Console
              </h2>
              <p className="text-xs text-slate-500">
                Process an inbound buyer message through qualification, property matching,
                conversational IST slot booking, and LangChain + Gemini Knowledge Base RAG.
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-[#F8F9FA] px-3 py-1.5 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={useRag}
                onChange={(e) => setUseRag(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#0F766E]"
              />
              <span>Answer strictly from Knowledge Base (AI Showcase)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              value={activeSimLead}
              onChange={(e) => setSimLead(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-[#0F766E]"
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {clientOf(l.clientId)?.name ?? "Lead"} ({l.stage})
                </option>
              ))}
              <option value="__new__">+ Create new WhatsApp lead…</option>
            </select>

            {activeSimLead === "__new__" && (
              <>
                <input
                  placeholder="Buyer name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#0F766E]"
                />
                <input
                  placeholder="Phone (required, e.g. 98XXXXXXXX)"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#0F766E]"
                />
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {PROMPT_TEMPLATES.map((x, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSimText(x)}
                className="rounded-lg border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Sample {i + 1}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={simText}
            onChange={(e) => setSimText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
          />

          <button
            type="button"
            disabled={busy || !simText.trim()}
            onClick={runIncomingPipeline}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
          >
            {activeSimLead === "__new__" ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{busy ? "Processing Pipeline…" : "Run Inbound Agent Pipeline"}</span>
          </button>

          {result && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8F9FA] p-4">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-900">
                  Pipeline Outcome: {result.status.toUpperCase()}
                </span>
                {result.ragAnswer && (
                  <span
                    className={`inline-flex items-center gap-1 ${
                      result.ragAnswer.grounded ? "text-[#0F766E]" : "text-amber-700"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {result.ragAnswer.grounded
                        ? `KB Grounded (${result.ragAnswer.citations.length} sources · ${result.ragAnswer.latencyMs}ms)`
                        : `Not in KB — honest reply sent (${result.ragAnswer.latencyMs}ms)`}
                    </span>
                  </span>
                )}
              </div>
              <ol className="list-inside list-decimal space-y-1 text-xs text-slate-600">
                {result.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              {result.reply && (
                <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-800">
                  {result.reply}
                </pre>
              )}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
