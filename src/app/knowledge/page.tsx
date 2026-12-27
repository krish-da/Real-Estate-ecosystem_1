"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  FileText,
  MessageSquare,
  RefreshCw,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import DashboardShell from "@/components/DashboardShell";
import { useStore } from "@/lib/store";
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeCategory,
  type KnowledgeDoc,
  type RagAnswer,
} from "@/lib/types";
import { fmtIst } from "@/modules/calendar/time";

interface ChatTurn {
  id: string;
  role: "buyer" | "ai";
  text: string;
  answer?: RagAnswer;
}

const QUICK_PROMPTS = [
  "Hi, show me all available projects",
  "What are the 3 BHK prices and possession dates?",
  "Share RERA details and payment plan",
];

export default function KnowledgePage() {
  const {
    ready,
    broker,
    knowledgeDocs,
    knowledgeChunks,
    listings,
    addKnowledgeDoc,
    editKnowledgeDoc,
    reindexKnowledgeDoc,
    deleteKnowledgeDoc,
    extractProjectFile,
    askRag,
  } = useStore();
  const router = useRouter();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<KnowledgeCategory>("project_brochure");
  const [content, setContent] = useState("");
  const [selectedFileName, setSelectedFileName] = useState("");
  const [showManualText, setShowManualText] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [docNotice, setDocNotice] = useState("");
  const [docError, setDocError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reindexingId, setReindexingId] = useState<string | null>(null);

  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [ragError, setRagError] = useState("");
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const turnSeqRef = useRef(0);

  useEffect(() => {
    if (ready && !broker) router.replace("/login");
  }, [ready, broker, router]);

  const myDocs = useMemo(
    () =>
      broker
        ? knowledgeDocs
            .filter((d) => d.brokerId === broker.id)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        : [],
    [knowledgeDocs, broker]
  );

  const myChunks = useMemo(
    () => (broker ? knowledgeChunks.filter((c) => c.brokerId === broker.id) : []),
    [knowledgeChunks, broker]
  );

  if (!ready || !broker) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading knowledge base…</p>
      </div>
    );
  }

  function startEdit(doc: KnowledgeDoc) {
    setEditingId(doc.id);
    setProjectName(doc.projectName || doc.title);
    setTitle(doc.title);
    setCategory(doc.category);
    setContent(doc.content);
    setSelectedFileName("");
    setShowManualText(true);
    setDocError("");
    setDocNotice("");
  }

  function resetForm() {
    setEditingId(null);
    setProjectName("");
    setTitle("");
    setCategory("project_brochure");
    setContent("");
    setSelectedFileName("");
    setShowManualText(false);
  }

  async function processUploadedFile(file: File) {
    setDocError("");
    setDocNotice("");
    setExtracting(true);
    setSelectedFileName(file.name);
    try {
      const parsed = await extractProjectFile(file);
      const cleanName = parsed.suggestedProjectName || file.name.replace(/\.[^.]+$/, "");
      if (!projectName.trim() && cleanName) {
        setProjectName(cleanName);
      }
      setTitle(file.name);
      setContent(parsed.text);
      setDocNotice(
        `Loaded "${file.name}" (${parsed.text.length.toLocaleString()} chars). Click Upload & Index Project to save.`
      );
    } catch (err) {
      setDocError(
        err instanceof Error
          ? err.message
          : "Could not read file. Try .pdf, .txt, .md, .csv, or .json."
      );
    } finally {
      setExtracting(false);
    }
  }

  async function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) await processUploadedFile(file);
    e.target.value = "";
  }

  async function handleDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processUploadedFile(file);
  }

  async function handleSaveDoc(e: React.FormEvent) {
    e.preventDefault();
    setDocError("");
    setDocNotice("");
    const cleanProject = projectName.trim();
    const cleanContent = content.trim();
    if (cleanProject.length < 2) {
      setDocError("Enter a Project Name (e.g. Emerald Towers).");
      return;
    }
    if (cleanContent.length < 10) {
      setDocError("Upload a project file (or paste details of at least 10 characters).");
      return;
    }
    const cleanTitle = title.trim() || `${cleanProject} Details`;
    setSaving(true);
    try {
      const res = editingId
        ? await editKnowledgeDoc(editingId, {
            title: cleanTitle,
            category,
            projectName: cleanProject,
            content: cleanContent,
          })
        : await addKnowledgeDoc({
            title: cleanTitle,
            category,
            projectName: cleanProject,
            content: cleanContent,
          });
      setDocNotice(
        res.warning
          ? `Indexed ${res.chunkCount} chunks. ${res.warning}`
          : `Project "${cleanProject}" indexed (${res.chunkCount} chunks) and ready for WhatsApp.`
      );
      resetForm();
    } catch (err) {
      setDocError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleReindex(id: string) {
    setReindexingId(id);
    setDocError("");
    setDocNotice("");
    try {
      const res = await reindexKnowledgeDoc(id);
      setDocNotice(
        res.warning
          ? `Re-indexed ${res.chunkCount} chunks. ${res.warning}`
          : `Re-indexed ${res.chunkCount} chunks cleanly.`
      );
    } catch (err) {
      setDocError(err instanceof Error ? err.message : String(err));
    } finally {
      setReindexingId(null);
    }
  }

  async function sendChatQuestion(textToAsk: string) {
    const q = textToAsk.trim();
    if (!q || asking) return;
    setAsking(true);
    setRagError("");
    setQuestion("");
    turnSeqRef.current += 1;
    const seqId = turnSeqRef.current;
    const buyerTurn: ChatTurn = { id: `q_${seqId}`, role: "buyer", text: q };
    setChatTurns((prev) => [...prev, buyerTurn]);

    try {
      const res = await askRag(q);
      turnSeqRef.current += 1;
      setChatTurns((prev) => [
        ...prev,
        {
          id: `a_${turnSeqRef.current}`,
          role: "ai",
          text: res.answer,
          answer: res,
        },
      ]);
    } catch (err) {
      setRagError(err instanceof Error ? err.message : String(err));
    } finally {
      setAsking(false);
    }
  }

  return (
    <DashboardShell>
      <div className="space-y-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Project Knowledge Base
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
              Upload one file per project with its name. Your WhatsApp AI agent automatically
              showcases all matching projects and answers strictly from your uploaded files.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-center">
            <div>
              <p className="tabular-nums text-lg font-bold text-slate-900">{myDocs.length}</p>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Projects
              </p>
            </div>
            <div>
              <p className="tabular-nums text-lg font-bold text-slate-900">{listings.length}</p>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Listings
              </p>
            </div>
            <div>
              <p className="tabular-nums text-lg font-bold text-[#0F766E]">{myChunks.length}</p>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Chunks
              </p>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: Dead-Simple 1-Project File Upload */}
          <section className="xl:col-span-5">
            <form
              onSubmit={handleSaveDoc}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <Upload className="h-4 w-4 text-[#0F766E]" />
                  <span>{editingId ? "Update Project File" : "Upload 1-Project File"}</span>
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Project Name *
                </label>
                <input
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Emerald Towers Phase 2"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Project Detail File * (.pdf, .txt, .md, .csv, .json)
                </label>
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  className={`mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
                    dragging
                      ? "border-[#0F766E] bg-teal-50/60"
                      : "border-slate-300 bg-[#F8F9FA] hover:border-[#0F766E]"
                  }`}
                >
                  <FileText className="h-7 w-7 text-[#0F766E]" />
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    {extracting
                      ? "Reading file with Gemini…"
                      : selectedFileName
                        ? selectedFileName
                        : "Drop 1 project file here or click to browse"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Include carpet area, configurations, pricing, payment plan, RERA &amp; possession
                  </p>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md,.csv,.json,application/pdf,text/*"
                    onChange={handleFileInput}
                    className="hidden"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => setShowManualText((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                {showManualText ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                <span>
                  {content
                    ? `Review / edit extracted text (${content.length.toLocaleString()} chars)`
                    : "Or paste project text directly"}
                </span>
              </button>

              {showManualText && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-[#F8F9FA] p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        File / Source Label
                      </label>
                      <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Auto-filled from file"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#0F766E]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Category
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#0F766E]"
                      >
                        {KNOWLEDGE_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <textarea
                    rows={6}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Extracted file text appears here, or paste 1-project full details…"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 outline-none focus:border-[#0F766E]"
                  />
                </div>
              )}

              {docError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {docError}
                </div>
              )}
              {docNotice && (
                <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
                  {docNotice}
                </div>
              )}

              <button
                type="submit"
                disabled={saving || extracting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
              >
                <Database className="h-4 w-4" />
                <span>
                  {saving
                    ? "Indexing Project…"
                    : editingId
                      ? "Update & Re-Index Project"
                      : "Upload & Index Project"}
                </span>
              </button>
            </form>
          </section>

          {/* Right: Live WhatsApp Knowledge-Only Test Chat */}
          <section className="xl:col-span-7">
            <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                    <MessageSquare className="h-4 w-4 text-[#0F766E]" />
                    <span>WhatsApp KB-Only Live Chat</span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Test what buyers see on WhatsApp. Showcases all matching projects &amp; answers
                    strictly from your uploaded Knowledge Base.
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={asking}
                    onClick={() => sendChatQuestion(sample)}
                    className="rounded-lg border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {sample}
                  </button>
                ))}
              </div>

              <div className="my-4 flex min-h-[260px] max-h-[380px] flex-1 flex-col gap-3 overflow-y-auto rounded-xl border border-slate-200 bg-[#F8F9FA] p-4">
                {chatTurns.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center text-center">
                    <MessageSquare className="h-7 w-7 text-slate-300" />
                    <p className="mt-2 text-sm font-medium text-slate-700">
                      Say &ldquo;Hi&rdquo; or ask any buyer question
                    </p>
                    <p className="mt-1 max-w-md text-xs text-slate-500">
                      {myDocs.length === 0 && listings.length === 0
                        ? "Upload at least 1 project file on the left to test the showcase."
                        : `Ready across ${myDocs.length} uploaded project${myDocs.length === 1 ? "" : "s"} & ${listings.length} listing${listings.length === 1 ? "" : "s"}.`}
                    </p>
                  </div>
                ) : (
                  chatTurns.map((turn) =>
                    turn.role === "buyer" ? (
                      <div
                        key={turn.id}
                        className="max-w-[82%] self-start rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900"
                      >
                        <p className="font-mono text-[11px] font-semibold text-slate-400">Buyer</p>
                        <p className="mt-1 whitespace-pre-wrap">{turn.text}</p>
                      </div>
                    ) : (
                      <div
                        key={turn.id}
                        className="max-w-[88%] self-end rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-sm text-slate-900"
                      >
                        <div className="flex items-center justify-between gap-3 font-mono text-[11px]">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              turn.answer?.grounded ? "text-[#0F766E]" : "text-amber-700"
                            }`}
                          >
                            {turn.answer?.grounded ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <AlertCircle className="h-3 w-3" />
                            )}
                            <span>
                              {turn.answer?.grounded
                                ? "KB Grounded"
                                : "Not Found in KB"}
                            </span>
                          </span>
                          {turn.answer && (
                            <span className="text-slate-500 tabular-nums">
                              {turn.answer.latencyMs}ms
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">{turn.text}</p>
                        {turn.answer && turn.answer.citations.length > 0 && (
                          <p className="mt-2 border-t border-teal-200/70 pt-1.5 text-[11px] text-slate-600">
                            Sources:{" "}
                            {Array.from(
                              new Set(turn.answer.citations.map((c) => c.sourceTitle))
                            ).join(" · ")}
                          </p>
                        )}
                      </div>
                    )
                  )
                )}
              </div>

              {ragError && (
                <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {ragError}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendChatQuestion(question);
                }}
                className="flex gap-2"
              >
                <input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Type a WhatsApp buyer message (e.g. Hi, show 3 BHK projects)…"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F766E]"
                />
                <button
                  type="submit"
                  disabled={asking || !question.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  <span>{asking ? "Replying…" : "Send"}</span>
                </button>
              </form>
            </div>
          </section>
        </div>

        {/* Uploaded Projects List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">
              Uploaded Projects ({myDocs.length})
            </h2>
            <p className="text-xs text-slate-500">
              Active listings ({listings.length}) are also included automatically.
            </p>
          </div>

          {myDocs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <FileText className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-800">No project files yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Upload 1 file per project above with its Project Name to power WhatsApp automation.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {myDocs.map((d) => (
                <article
                  key={d.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                          {d.projectName || "Project"}
                        </p>
                        <h3 className="mt-0.5 truncate text-base font-semibold text-slate-900">
                          {d.title}
                        </h3>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                        {d.chunkCount} chunks
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                      {d.content}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span className="font-mono">
                      {d.embeddingModel || "lexical-only"} · {fmtIst(d.updatedAt)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(d)}
                        className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={reindexingId === d.id}
                        onClick={() => handleReindex(d.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>{reindexingId === d.id ? "Indexing…" : "Re-index"}</span>
                      </button>
                      {confirmDeleteId === d.id ? (
                        <button
                          type="button"
                          disabled={deletingId === d.id}
                          onClick={async () => {
                            setDeletingId(d.id);
                            setDocError("");
                            try {
                              await deleteKnowledgeDoc(d.id);
                              setConfirmDeleteId(null);
                            } catch (err) {
                              setDocError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setDeletingId(null);
                            }
                          }}
                          className="rounded-md bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                        >
                          {deletingId === d.id ? "Deleting…" : "Confirm"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(d.id)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-slate-500 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
