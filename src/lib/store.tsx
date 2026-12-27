"use client";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { auth, googleProvider } from "./firebase/client";
import * as fbRepo from "./firebase/repository";
import { makeDocId, sanitizeId } from "./firebase/repository";
import type {
  Broker,
  KnowledgeChunk,
  KnowledgeDoc,
  KnowledgeDocInput,
  Listing,
  ListingInput,
  RagAnswer,
} from "./types";
import { type CrmData, type LeadStage, type RequirementInput } from "@/modules/crm/types";
import { addActivity, addRequirement, addTask, moveLeadStage, toggleTask } from "@/modules/crm/crm";
import type { Appointment, AppointmentInput, AppointmentStatus } from "@/modules/calendar/types";
import { appointmentsForBroker, createAppointment, setAppointmentStatus, updateAppointment } from "@/modules/calendar/calendar";
import { fmtIst } from "@/modules/calendar/time";
import type { InboxData } from "@/modules/messaging/types";
import { appendMessage, setOptedOut } from "@/modules/messaging/messaging";
import { processIncomingMessage, sendMatchesToLead, type PipelineResult } from "@/agents/orchestrator";
import type { ExtractedRequirement } from "@/agents/qualifier-agent";
import { shouldUseRagForWhatsAppMessage } from "@/lib/rag/vector-store";
import type { FollowupData } from "@/modules/followups/types";
import { cancelFollowup, planFollowups, rescheduleFollowup, runDueFollowups, type RunResult } from "@/modules/followups/followups";
import { generateOwnerReport, reportsForBroker, upsertReport, type OwnerReport, type ReportData } from "@/modules/reports/report";
import { type BrokerSettings, type OpsData, type PlanPreset } from "@/modules/ops/types";
import {
  applyPlanPreset,
  handBackToAgent,
  privateValuesOf,
  recordAudit,
  setEscalationStatus,
  takeoverConversation,
  updateSettings,
} from "@/modules/ops/ops";

export interface OnboardingInput {
  businessName: string;
  ownerName: string;
  city: string;
  phone: string;
}

interface RagIndexChunkPayload {
  docId: string;
  sourceTitle: string;
  sourceType: "knowledge_doc" | "listing" | "client_note";
  chunkIndex: number;
  text: string;
  embedding: number[];
}

interface Store {
  ready: boolean;
  firebaseUser: User | null;
  needsOnboarding: boolean;
  workspaceError: string | null;
  broker: Broker | null;
  listings: Listing[];
  knowledgeDocs: KnowledgeDoc[];
  knowledgeChunks: KnowledgeChunk[];
  crm: CrmData;
  appointments: Appointment[];
  inbox: InboxData;
  followups: FollowupData;
  reports: ReportData;
  ops: OpsData;

  loginWithGoogle(): Promise<string | null>;
  retryHydration(): Promise<void>;
  completeOnboarding(input: OnboardingInput): Promise<string | null>;
  logout(): Promise<void>;

  addListing(i: ListingInput): Promise<void>;
  editListing(id: string, i: ListingInput): Promise<void>;
  removeListing(id: string): Promise<void>;

  addKnowledgeDoc(input: KnowledgeDocInput): Promise<{ indexed: boolean; chunkCount: number; warning?: string }>;
  editKnowledgeDoc(id: string, input: KnowledgeDocInput): Promise<{ indexed: boolean; chunkCount: number; warning?: string }>;
  reindexKnowledgeDoc(id: string): Promise<{ indexed: boolean; chunkCount: number; warning?: string }>;
  deleteKnowledgeDoc(id: string): Promise<void>;
  extractProjectFile(file: File): Promise<{ text: string; suggestedProjectName: string }>;
  askRag(question: string, clientContext?: string): Promise<RagAnswer>;

  addLead(
    client: { name: string; phone: string; email: string; notes: string },
    lead: { source: string; stage: string; notes: string },
    req: Omit<RequirementInput, "clientId" | "leadId">
  ): Promise<void>;
  setLeadStage(leadId: string, stage: LeadStage): Promise<void>;
  addLeadNote(leadId: string, body: string): Promise<void>;
  addClientRequirement(req: RequirementInput): Promise<void>;
  addLeadTask(leadId: string, title: string, dueDate: string): Promise<void>;
  toggleLeadTask(taskId: string): Promise<void>;

  addAppointment(i: AppointmentInput): Promise<void>;
  editAppointment(id: string, i: AppointmentInput): Promise<void>;
  setAppointmentStatus(id: string, status: AppointmentStatus): Promise<void>;

  simulateIncoming(
    leadId: string,
    text: string,
    extractedOverride?: ExtractedRequirement,
    options?: { useRag?: boolean }
  ): Promise<PipelineResult & { ragAnswer?: RagAnswer }>;
  simulateNewLead(
    name: string,
    phone: string,
    text: string,
    options?: { useRag?: boolean }
  ): Promise<PipelineResult & { ragAnswer?: RagAnswer }>;
  sendManualReply(conversationId: string, body: string): Promise<string>;
  toggleTakeover(conversationId: string, on: boolean): Promise<void>;
  setConversationOptOut(conversationId: string, on: boolean): Promise<void>;
  sendMatches(leadId: string): Promise<PipelineResult>;

  planFollowupsNow(): Promise<number>;
  runFollowupsNow(): Promise<RunResult[]>;
  cancelFollowupJob(id: string): Promise<void>;
  rescheduleFollowupJob(id: string, dueAt: string): Promise<void>;
  generateReport(kind: "daily" | "weekly"): Promise<OwnerReport>;

  takeover(conversationId: string, reason: string): Promise<void>;
  handBack(conversationId: string): Promise<void>;
  resolveEscalation(id: string): Promise<void>;
  saveSettings(patch: Partial<Omit<BrokerSettings, "brokerId">>): Promise<void>;
  setPlanPreset(plan: PlanPreset): Promise<void>;
}

const freshCrm = (): CrmData => ({
  clients: [],
  leads: [],
  requirements: [],
  activities: [],
  tasks: [],
});
const freshInbox = (): InboxData => ({ conversations: [], messages: [], agentRuns: [] });
const freshFollowups = (): FollowupData => ({ followups: [] });
const freshOps = (): OpsData => ({
  settings: [],
  usageEvents: [],
  auditEvents: [],
  escalations: [],
});

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [broker, setBroker] = useState<Broker | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [knowledgeChunks, setKnowledgeChunks] = useState<KnowledgeChunk[]>([]);
  const knowledgeChunksRef = useRef<KnowledgeChunk[]>([]);
  const syncedChunkKeysRef = useRef<Set<string>>(new Set());
  const chunkGenRef = useRef(0);
  const nextChunkGen = () => {
    chunkGenRef.current += 1;
    return chunkGenRef.current;
  };
  useEffect(() => {
    knowledgeChunksRef.current = knowledgeChunks;
  }, [knowledgeChunks]);
  const [crm, setCrm] = useState<CrmData>(freshCrm);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [inbox, setInbox] = useState<InboxData>(freshInbox);
  const [followups, setFollowups] = useState<FollowupData>(freshFollowups);
  const [reports, setReports] = useState<ReportData>({ reports: [] });
  const [ops, setOps] = useState<OpsData>(freshOps);

  const resetState = useCallback(() => {
    setBroker(null);
    setListings([]);
    setKnowledgeDocs([]);
    setKnowledgeChunks([]);
    setCrm(freshCrm());
    setAppointments([]);
    setInbox(freshInbox());
    setFollowups(freshFollowups());
    setReports({ reports: [] });
    setOps(freshOps());
  }, []);

  const hydrateFlightRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);

  const hydrateWorkspace = useCallback(async (user: User) => {
    if (hydrateFlightRef.current?.uid === user.uid) {
      return hydrateFlightRef.current.promise;
    }
    const flight = (async () => {
      setWorkspaceError(null);
      const ws = await fbRepo.fetchBrokerWorkspace(user.uid);
      if (!ws.broker || !ws.settings) {
        resetState();
        setNeedsOnboarding(true);
        return;
      }
      const state = await fbRepo.fetchAllBrokerState(ws.broker.id, user.uid, ws.settings);
      setBroker(ws.broker);
      setListings(state.listings);
      setKnowledgeDocs(state.knowledgeDocs);
      setKnowledgeChunks(state.knowledgeChunks);
      setCrm(state.crm);
      setAppointments(state.appointments);
      setInbox(state.inbox);
      setFollowups(state.followups);
      setReports(state.reports);
      setOps(state.ops);
      setNeedsOnboarding(false);
    })();
    hydrateFlightRef.current = { uid: user.uid, promise: flight };
    try {
      await flight;
    } finally {
      if (hydrateFlightRef.current?.promise === flight) {
        hydrateFlightRef.current = null;
      }
    }
  }, [resetState]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user || !user.emailVerified) {
        resetState();
        setNeedsOnboarding(false);
        setWorkspaceError(null);
        setReady(true);
        return;
      }
      try {
        await hydrateWorkspace(user);
      } catch (err) {
        console.error("Workspace load failed:", err);
        setWorkspaceError(
          err instanceof Error ? err.message : "Could not load your brokerage workspace."
        );
      } finally {
        setReady(true);
      }
    });
    return () => unsub();
  }, [hydrateWorkspace, resetState]);

  async function getAuthHeaders(user: User): Promise<Record<string, string>> {
    const idToken = await user.getIdToken();
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    };
  }

  async function indexListingToRag(target: Listing, activeBroker: Broker, user: User): Promise<void> {
    try {
      const headers = await getAuthHeaders(user);
      const res = await fetch("/api/rag/index", {
        method: "POST",
        headers,
        body: JSON.stringify({ kind: "listing", listing: target }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { chunks?: RagIndexChunkPayload[] };
      const rawChunks = data.chunks ?? [];
      const nowIso = new Date().toISOString();
      const gen = nextChunkGen();
      const newChunks: KnowledgeChunk[] = rawChunks.map((c, idx) => ({
        id: sanitizeId(`lstchk_${target.id}_${gen}_${idx}`),
        brokerId: activeBroker.id,
        docId: target.id,
        sourceTitle: c.sourceTitle,
        sourceType: "listing",
        chunkIndex: c.chunkIndex,
        text: c.text,
        embedding: c.embedding ?? [],
        createdAt: nowIso,
      }));
      const existingIds = knowledgeChunksRef.current
        .filter((c) => c.brokerId === activeBroker.id && c.docId === target.id)
        .map((c) => c.id);
      await fbRepo.saveListingChunks(activeBroker.id, user.uid, target.id, newChunks, existingIds);
      setKnowledgeChunks((prev) => [
        ...prev.filter((c) => c.docId !== target.id),
        ...newChunks,
      ]);
    } catch {
      // Non-fatal: listing already saved in Firestore
    }
  }

  function buildOpsDiffPayload(prev: OpsData, next: OpsData, activeBroker: Broker) {
    const st = next.settings.find((x) => x.brokerId === activeBroker.id);
    const prevSt = prev.settings.find((x) => x.brokerId === activeBroker.id);
    const settingsChanged = st && JSON.stringify(st) !== JSON.stringify(prevSt) ? st : null;
    const prevAuditIds = new Set(prev.auditEvents.map((y) => y.id));
    const prevUsageIds = new Set(prev.usageEvents.map((y) => y.id));
    const prevEscMap = new Map(prev.escalations.map((y) => [y.id, y]));

    const newAuditEvents = next.auditEvents.filter(
      (x) => x.brokerId === activeBroker.id && !prevAuditIds.has(x.id)
    );
    const newUsageEvents = next.usageEvents.filter(
      (x) => x.brokerId === activeBroker.id && !prevUsageIds.has(x.id)
    );
    const escalations: { esc: OpsData["escalations"][number]; isNew: boolean }[] = [];
    for (const e of next.escalations) {
      if (e.brokerId !== activeBroker.id) continue;
      const pe = prevEscMap.get(e.id);
      if (!pe) escalations.push({ esc: e, isNew: true });
      else if (JSON.stringify(pe) !== JSON.stringify(e)) escalations.push({ esc: e, isNew: false });
    }
    return { settingsUpdate: settingsChanged, newAuditEvents, newUsageEvents, escalations };
  }

  async function persistOpsDiffs(prev: OpsData, next: OpsData, activeBroker: Broker, user: User) {
    const opsDiff = buildOpsDiffPayload(prev, next, activeBroker);
    if (opsDiff.settingsUpdate) {
      const st = opsDiff.settingsUpdate;
      setBroker((b) =>
        b
          ? {
              ...b,
              businessName: st.profile.businessName,
              ownerName: st.profile.ownerName,
              city: st.profile.city,
              phone: st.profile.phone,
            }
          : b
      );
    }
    await fbRepo.commitWorkspaceDiffsBatch({
      brokerId: activeBroker.id,
      uid: user.uid,
      ...opsDiff,
    });
  }

  async function persistPipelineToFirestore(
    prevCrm: CrmData,
    prevInbox: InboxData,
    prevAppts: Appointment[],
    r: PipelineResult,
    activeBroker: Broker,
    user: User,
    extraNew?: {
      clients?: CrmData["clients"];
      leads?: CrmData["leads"];
      requirements?: CrmData["requirements"];
      activities?: CrmData["activities"];
    },
    prevOps?: OpsData
  ) {
    const prevClientMap = new Map(prevCrm.clients.map((y) => [y.id, y]));
    const prevReqIds = new Set(prevCrm.requirements.map((y) => y.id));
    const prevActIds = new Set(prevCrm.activities.map((y) => y.id));
    const prevLeadMap = new Map(prevCrm.leads.map((y) => [y.id, y]));
    const prevConvMap = new Map(prevInbox.conversations.map((y) => [y.id, y]));
    const prevMsgIds = new Set(prevInbox.messages.map((y) => y.id));
    const prevRunIds = new Set(prevInbox.agentRuns.map((y) => y.id));
    const prevApptMap = new Map(prevAppts.map((y) => [y.id, y]));

    const updatedClients = r.crm.clients.filter((c) => {
      if (c.brokerId !== activeBroker.id) return false;
      const prev = prevClientMap.get(c.id);
      return Boolean(prev && prev.name !== c.name);
    });
    const newRequirements = [
      ...(extraNew?.requirements ?? []),
      ...r.crm.requirements.filter(
        (x) => x.brokerId === activeBroker.id && !prevReqIds.has(x.id)
      ),
    ];
    const newActivities = [
      ...(extraNew?.activities ?? []),
      ...r.crm.activities.filter(
        (x) => x.brokerId === activeBroker.id && !prevActIds.has(x.id)
      ),
    ];
    const updatedLeads = r.crm.leads
      .filter((l) => {
        if (l.brokerId !== activeBroker.id) return false;
        const prev = prevLeadMap.get(l.id);
        return Boolean(prev && prev.stage !== l.stage);
      })
      .map((l) => ({ id: l.id, stage: l.stage, lastContactedAt: l.lastContactedAt }));

    const conversations: { conv: InboxData["conversations"][number]; isNew: boolean }[] = [];
    for (const conv of r.inbox.conversations) {
      if (conv.brokerId !== activeBroker.id) continue;
      const prev = prevConvMap.get(conv.id);
      if (!prev) conversations.push({ conv, isNew: true });
      else if (JSON.stringify(prev) !== JSON.stringify(conv)) conversations.push({ conv, isNew: false });
    }
    const newMessages = r.inbox.messages.filter(
      (x) => x.brokerId === activeBroker.id && !prevMsgIds.has(x.id)
    );
    const newAgentRuns = r.inbox.agentRuns.filter(
      (x) => x.brokerId === activeBroker.id && !prevRunIds.has(x.id)
    );
    const appointmentsDiff: { appt: Appointment; isNew: boolean }[] = [];
    for (const a of r.appointments) {
      if (a.brokerId !== activeBroker.id) continue;
      const prev = prevApptMap.get(a.id);
      if (!prev) appointmentsDiff.push({ appt: a, isNew: true });
      else if (JSON.stringify(prev) !== JSON.stringify(a)) appointmentsDiff.push({ appt: a, isNew: false });
    }

    const opsDiff =
      prevOps && r.ops ? buildOpsDiffPayload(prevOps, r.ops, activeBroker) : undefined;

    await fbRepo.commitWorkspaceDiffsBatch({
      brokerId: activeBroker.id,
      uid: user.uid,
      newClients: extraNew?.clients,
      updatedClients,
      newLeads: extraNew?.leads,
      updatedLeads,
      newRequirements,
      newActivities,
      conversations,
      newMessages,
      newAgentRuns,
      appointments: appointmentsDiff,
      ...(opsDiff ?? {}),
    });
  }

  async function persistFollowupDiffs(
    prevFu: FollowupData,
    nextFu: FollowupData,
    prevInbox: InboxData,
    nextInbox: InboxData,
    prevCrm: CrmData,
    nextCrm: CrmData,
    activeBroker: Broker,
    user: User
  ) {
    const prevConvMap = new Map(prevInbox.conversations.map((y) => [y.id, y]));
    const prevFuMap = new Map(prevFu.followups.map((y) => [y.id, y]));
    const prevMsgIds = new Set(prevInbox.messages.map((y) => y.id));
    const prevRunIds = new Set(prevInbox.agentRuns.map((y) => y.id));
    const prevActIds = new Set(prevCrm.activities.map((y) => y.id));

    const conversations: { conv: InboxData["conversations"][number]; isNew: boolean }[] = [];
    for (const conv of nextInbox.conversations) {
      if (conv.brokerId !== activeBroker.id) continue;
      const prev = prevConvMap.get(conv.id);
      if (!prev) conversations.push({ conv, isNew: true });
      else if (JSON.stringify(prev) !== JSON.stringify(conv)) conversations.push({ conv, isNew: false });
    }
    const newFollowups: FollowupData["followups"] = [];
    const updatedFollowups: FollowupData["followups"] = [];
    for (const f of nextFu.followups) {
      if (f.brokerId !== activeBroker.id) continue;
      const prev = prevFuMap.get(f.id);
      if (!prev) newFollowups.push(f);
      else if (JSON.stringify(prev) !== JSON.stringify(f)) updatedFollowups.push(f);
    }
    const newMessages = nextInbox.messages.filter(
      (x) => x.brokerId === activeBroker.id && !prevMsgIds.has(x.id)
    );
    const newAgentRuns = nextInbox.agentRuns.filter(
      (x) => x.brokerId === activeBroker.id && !prevRunIds.has(x.id)
    );
    const newActivities = nextCrm.activities.filter(
      (x) => x.brokerId === activeBroker.id && !prevActIds.has(x.id)
    );

    await fbRepo.commitWorkspaceDiffsBatch({
      brokerId: activeBroker.id,
      uid: user.uid,
      conversations,
      newFollowups,
      updatedFollowups,
      newMessages,
      newAgentRuns,
      newActivities,
    });
  }

  function requireAuth(): { broker: Broker; user: User } {
    if (!broker || !firebaseUser) throw new Error("Sign in required.");
    return { broker, user: firebaseUser };
  }

  async function performEditKnowledgeDoc(
    id: string,
    input: KnowledgeDocInput
  ): Promise<{ indexed: boolean; chunkCount: number; warning?: string }> {
    const { broker: b, user } = requireAuth();
    const existing = knowledgeDocs.find((d) => d.id === id && d.brokerId === b.id);
    if (!existing) throw new Error("Knowledge document not found.");
    const headers = await getAuthHeaders(user);
    const res = await fetch("/api/rag/index", {
      method: "POST",
      headers,
      body: JSON.stringify({
        kind: "knowledge_doc",
        doc: { id, brokerId: b.id, ...input },
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Failed to index document.");
    const rawChunks = (json.chunks ?? []) as RagIndexChunkPayload[];
    const embedded = Boolean(json.embedded);
    const embeddingModel = String(json.embeddingModel ?? "lexical-only");
    const nowIso = new Date().toISOString();
    const oldChunkIds = knowledgeChunksRef.current
      .filter((c) => c.docId === id)
      .map((c) => c.id);
    for (const oldId of oldChunkIds) syncedChunkKeysRef.current.delete(`${b.id}:${oldId}`);
    const gen = nextChunkGen();
    const chunks: KnowledgeChunk[] = rawChunks.map((c, idx) => ({
      id: sanitizeId(`kchk_${id}_${gen}_${idx}`),
      brokerId: b.id,
      docId: id,
      sourceTitle: c.sourceTitle,
      sourceType: c.sourceType,
      chunkIndex: c.chunkIndex,
      text: c.text,
      embedding: c.embedding ?? [],
      createdAt: nowIso,
    }));
    const updatedDoc: KnowledgeDoc = {
      ...existing,
      ...input,
      chunkCount: chunks.length,
      embeddingModel,
      indexed: true,
      updatedAt: nowIso,
    };
    await fbRepo.saveKnowledgeDocWithChunks(b.id, user.uid, updatedDoc, chunks, oldChunkIds, false);
    setKnowledgeDocs((prev) => prev.map((d) => (d.id === id ? updatedDoc : d)));
    setKnowledgeChunks((prev) => [...prev.filter((c) => c.docId !== id), ...chunks]);
    return {
      indexed: embedded,
      chunkCount: chunks.length,
      warning: embedded
        ? undefined
        : "Updated with lexical indexing. Add GEMINI_API_KEY in Settings -> Secrets for Gemini embeddings.",
    };
  }

  async function performAskRag(
    question: string,
    clientContext?: string,
    skipUsageLog = false
  ): Promise<RagAnswer> {
    const { broker: b, user } = requireAuth();
    const headers = await getAuthHeaders(user);
    const brokerChunks = knowledgeChunksRef.current.filter((c) => c.brokerId === b.id);
    const brokerDocs = knowledgeDocs
      .filter((d) => d.brokerId === b.id)
      .map((d) => ({
        id: d.id,
        brokerId: d.brokerId,
        title: d.title,
        projectName: d.projectName,
        category: d.category,
        content: d.content.slice(0, 600),
      }));
    const brokerListings = listings.filter((l) => l.brokerId === b.id);

    const buildChunksPayload = (forceFullVectors: boolean) =>
      brokerChunks.map((c) => {
        const key = `${b.id}:${c.id}`;
        const canOmit = !forceFullVectors && syncedChunkKeysRef.current.has(key);
        return canOmit ? { ...c, embedding: [] } : c;
      });

    const anySynced =
      brokerChunks.length > 0 &&
      brokerChunks.every((c) => syncedChunkKeysRef.current.has(`${b.id}:${c.id}`));

    let res = await fetch("/api/rag/ask", {
      method: "POST",
      headers,
      body: JSON.stringify({
        brokerId: b.id,
        brokerBusinessName: b.businessName,
        question,
        chunks: buildChunksPayload(false),
        docs: brokerDocs,
        listings: brokerListings,
        clientContext,
        clientCached: anySynced,
      }),
    });

    if (res.status === 409) {
      // Server cache cold (e.g. dev server restart): clear synced cache and resend vectors once
      for (const c of brokerChunks) syncedChunkKeysRef.current.delete(`${b.id}:${c.id}`);
      res = await fetch("/api/rag/ask", {
        method: "POST",
        headers,
        body: JSON.stringify({
          brokerId: b.id,
          brokerBusinessName: b.businessName,
          question,
          chunks: buildChunksPayload(true),
          docs: brokerDocs,
          listings: brokerListings,
          clientContext,
          clientCached: false,
        }),
      });
    }

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || "RAG query failed");
    }

    for (const c of brokerChunks) {
      if (c.embedding.length > 0) syncedChunkKeysRef.current.add(`${b.id}:${c.id}`);
    }

    const answer = json as RagAnswer;
    if (!skipUsageLog && (answer.tokensIn ?? 0) + (answer.tokensOut ?? 0) > 0) {
      const nextOps = {
        ...ops,
        usageEvents: [
          ...ops.usageEvents,
          {
            id: makeDocId("use"),
            brokerId: b.id,
            kind: "llm_call" as const,
            quantity: 1,
            tokens: (answer.tokensIn ?? 0) + (answer.tokensOut ?? 0),
            costInr: Math.round(((answer.tokensIn + answer.tokensOut) / 1000) * 0.08 * 100) / 100,
            leadId: null,
            conversationId: null,
            note: `RAG Query (${answer.model})`,
            createdAt: new Date().toISOString(),
          },
        ],
      };
      await persistOpsDiffs(ops, nextOps, b, user);
      setOps(nextOps);
    }
    return answer;
  }

  async function performTakeover(conversationId: string, reason: string): Promise<void> {
    const { broker: b, user } = requireAuth();
    const r = takeoverConversation({
      inbox,
      ops,
      brokerId: b.id,
      conversationId,
      reason,
      privateValues: privateValuesOf(listings, b.id),
    });
    const conv = r.inbox.conversations.find((c) => c.id === conversationId);
    if (conv) await fbRepo.upsertConversationDoc(b.id, user.uid, conv, false);
    await persistOpsDiffs(ops, r.ops, b, user);
    setInbox(r.inbox);
    setOps(r.ops);
  }

  async function performHandBack(conversationId: string): Promise<void> {
    const { broker: b, user } = requireAuth();
    const r = handBackToAgent({ inbox, ops, brokerId: b.id, conversationId });
    const conv = r.inbox.conversations.find((c) => c.id === conversationId);
    if (conv) await fbRepo.upsertConversationDoc(b.id, user.uid, conv, false);
    await persistOpsDiffs(ops, r.ops, b, user);
    setInbox(r.inbox);
    setOps(r.ops);
  }

  const store: Store = {
    ready,
    firebaseUser,
    needsOnboarding,
    workspaceError,
    broker,
    listings,
    knowledgeDocs,
    knowledgeChunks,
    crm,
    appointments: broker ? appointmentsForBroker(appointments, broker.id) : [],
    inbox,
    followups,
    reports,
    ops,

    async loginWithGoogle() {
      try {
        setWorkspaceError(null);
        const cred = await signInWithPopup(auth, googleProvider);
        if (!cred.user.emailVerified) {
          return "Google account email is not verified.";
        }
        await hydrateWorkspace(cred.user);
        return null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("auth/popup-closed-by-user")) return "Sign-in window was closed.";
        setWorkspaceError(msg);
        return msg;
      }
    },

    async retryHydration() {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      await hydrateWorkspace(firebaseUser);
    },

    async completeOnboarding(input) {
      if (!firebaseUser) return "Please sign in with Google first.";
      try {
        const created = await fbRepo.createBrokerWorkspace({
          uid: firebaseUser.uid,
          email: firebaseUser.email ?? "",
          displayName: firebaseUser.displayName ?? input.ownerName,
          businessName: input.businessName,
          ownerName: input.ownerName,
          city: input.city,
          phone: input.phone,
        });
        setBroker(created.broker);
        setOps({
          settings: [created.settings],
          escalations: [],
          auditEvents: [],
          usageEvents: [],
        });
        setWorkspaceError(null);
        setNeedsOnboarding(false);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },

    async logout() {
      await signOut(auth);
      resetState();
      setWorkspaceError(null);
      setNeedsOnboarding(false);
    },

    async addListing(input) {
      const { broker: b, user } = requireAuth();
      const created = await fbRepo.insertListingDoc(b.id, user.uid, input);
      setListings((prev) => [created, ...prev]);
      await indexListingToRag(created, b, user);
    },

    async editListing(id, input) {
      const { broker: b, user } = requireAuth();
      await fbRepo.updateListingDoc(b.id, id, input);
      const updated: Listing = {
        ...(listings.find((l) => l.id === id) ?? {
          id,
          brokerId: b.id,
          createdAt: new Date().toISOString(),
        }),
        ...input,
        id,
        brokerId: b.id,
        updatedAt: new Date().toISOString(),
      };
      setListings((prev) => prev.map((l) => (l.id === id ? updated : l)));
      await indexListingToRag(updated, b, user);
    },

    async removeListing(id) {
      const { broker: b } = requireAuth();
      const chunkIds = knowledgeChunksRef.current
        .filter((c) => c.docId === id)
        .map((c) => c.id);
      await fbRepo.deleteListingAndChunks(b.id, id, chunkIds);
      setListings((prev) => prev.filter((l) => l.id !== id));
      setKnowledgeChunks((prev) => prev.filter((c) => c.docId !== id));
    },

    async addKnowledgeDoc(input) {
      const { broker: b, user } = requireAuth();
      const docId = makeDocId("kdoc");
      const headers = await getAuthHeaders(user);
      const res = await fetch("/api/rag/index", {
        method: "POST",
        headers,
        body: JSON.stringify({
          kind: "knowledge_doc",
          doc: { id: docId, brokerId: b.id, ...input },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to split and index document.");
      }
      const rawChunks = (json.chunks ?? []) as RagIndexChunkPayload[];
      const embedded = Boolean(json.embedded);
      const embeddingModel = String(json.embeddingModel ?? "lexical-only");
      const nowIso = new Date().toISOString();
      const gen = nextChunkGen();
      const chunks: KnowledgeChunk[] = rawChunks.map((c, idx) => ({
        id: sanitizeId(`kchk_${docId}_${gen}_${idx}`),
        brokerId: b.id,
        docId,
        sourceTitle: c.sourceTitle,
        sourceType: c.sourceType,
        chunkIndex: c.chunkIndex,
        text: c.text,
        embedding: c.embedding ?? [],
        createdAt: nowIso,
      }));
      const docRecord: KnowledgeDoc = {
        id: docId,
        brokerId: b.id,
        ...input,
        chunkCount: chunks.length,
        embeddingModel,
        indexed: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await fbRepo.saveKnowledgeDocWithChunks(b.id, user.uid, docRecord, chunks, [], true);
      setKnowledgeDocs((prev) => [docRecord, ...prev]);
      setKnowledgeChunks((prev) => [...prev, ...chunks]);
      return {
        indexed: embedded,
        chunkCount: chunks.length,
        warning: embedded
          ? undefined
          : "Saved with lexical indexing. Add GEMINI_API_KEY in Settings -> Secrets to enable semantic vector embeddings.",
      };
    },

    async editKnowledgeDoc(id, input) {
      return performEditKnowledgeDoc(id, input);
    },

    async reindexKnowledgeDoc(id) {
      const existing = knowledgeDocs.find((d) => d.id === id);
      if (!existing) throw new Error("Knowledge document not found.");
      return performEditKnowledgeDoc(id, {
        title: existing.title,
        category: existing.category,
        projectName: existing.projectName,
        content: existing.content,
      });
    },

    async deleteKnowledgeDoc(id) {
      const { broker: b } = requireAuth();
      const chunkIds = knowledgeChunksRef.current
        .filter((c) => c.docId === id)
        .map((c) => c.id);
      for (const cid of chunkIds) syncedChunkKeysRef.current.delete(`${b.id}:${cid}`);
      await fbRepo.deleteKnowledgeDocAndChunks(b.id, id, chunkIds);
      setKnowledgeDocs((prev) => prev.filter((d) => d.id !== id));
      setKnowledgeChunks((prev) => prev.filter((c) => c.docId !== id));
    },

    async extractProjectFile(file) {
      const { user } = requireAuth();
      const nameNoExt = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      const isPlainText =
        file.type.startsWith("text/") || /\.(txt|md|csv|json|yaml|yml)$/i.test(file.name);
      if (isPlainText) {
        const text = (await file.text()).trim().slice(0, 25000);
        if (text.length < 10) {
          throw new Error("Uploaded file is too short (minimum 10 characters).");
        }
        return { text, suggestedProjectName: nameNoExt };
      }
      const idToken = await user.getIdToken();
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/rag/extract-file", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        body: form,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to extract project details from file.");
      }
      return {
        text: String(json.text ?? ""),
        suggestedProjectName: String(json.suggestedProjectName || nameNoExt),
      };
    },

    async askRag(question, clientContext) {
      return performAskRag(question, clientContext, false);
    },

    async addLead(client, lead, req) {
      const { broker: b, user } = requireAuth();
      const created = await fbRepo.insertClientLeadRequirementDocs(
        b.id,
        user.uid,
        client,
        lead,
        req
      );
      setCrm((prev) => ({
        ...prev,
        clients: [created.client, ...prev.clients],
        leads: [created.lead, ...prev.leads],
        requirements: [created.requirement, ...prev.requirements],
        activities: [created.activity, ...prev.activities],
      }));
    },

    async setLeadStage(leadId, stage) {
      const { broker: b, user } = requireAuth();
      const nowIso = new Date().toISOString();
      await fbRepo.updateLeadStageDoc(b.id, user.uid, leadId, stage, nowIso);
      setCrm((prev) => moveLeadStage(prev, b.id, leadId, stage, nowIso));
    },

    async addLeadNote(leadId, body) {
      const { broker: b, user } = requireAuth();
      const actId = makeDocId("act");
      await fbRepo.insertActivityDoc(b.id, user.uid, leadId, "note", body, actId);
      setCrm((prev) =>
        addActivity(prev, b.id, {
          id: actId,
          brokerId: b.id,
          leadId,
          kind: "note",
          body,
          createdAt: new Date().toISOString(),
        })
      );
    },

    async addClientRequirement(req) {
      const { broker: b, user } = requireAuth();
      const reqId = makeDocId("req");
      await fbRepo.insertRequirementDoc(b.id, user.uid, req, reqId);
      setCrm((prev) =>
        addRequirement(prev, b.id, {
          id: reqId,
          brokerId: b.id,
          ...req,
          createdAt: new Date().toISOString(),
        })
      );
    },

    async addLeadTask(leadId, title, dueDate) {
      const { broker: b, user } = requireAuth();
      const taskId = makeDocId("task");
      await fbRepo.insertTaskDoc(b.id, user.uid, leadId, title, dueDate, taskId);
      setCrm((prev) =>
        addTask(prev, b.id, {
          id: taskId,
          brokerId: b.id,
          leadId,
          title,
          dueDate,
          status: "open",
          createdAt: new Date().toISOString(),
        })
      );
    },

    async toggleLeadTask(taskId) {
      const { broker: b } = requireAuth();
      const t = crm.tasks.find((x) => x.id === taskId && x.brokerId === b.id);
      if (!t) throw new Error("Task not found in your workspace.");
      await fbRepo.toggleTaskDoc(b.id, taskId, t.status);
      setCrm((prev) => toggleTask(prev, b.id, taskId));
    },

    async addAppointment(input) {
      const { broker: b, user } = requireAuth();
      const id = await fbRepo.insertAppointmentDoc(b.id, user.uid, input);
      const nowIso = new Date().toISOString();
      setAppointments((prev) => createAppointment(prev, b.id, input, id, nowIso));
      if (input.leadId) {
        const actId = makeDocId("act");
        const body = `${input.kind.replace("_", " ")} booked: ${input.title} · ${fmtIst(input.startsAt)}${
          input.location ? ` · ${input.location}` : ""
        }`;
        await fbRepo.insertActivityDoc(b.id, user.uid, input.leadId, "system", body, actId);
        let nextCrm = addActivity(crm, b.id, {
          id: actId,
          brokerId: b.id,
          leadId: input.leadId,
          kind: "system",
          body,
          createdAt: nowIso,
        });
        if (input.kind === "site_visit") {
          await fbRepo.updateLeadStageOnlyDoc(b.id, input.leadId, "visit_booked", nowIso);
          nextCrm = moveLeadStage(nextCrm, b.id, input.leadId, "visit_booked", nowIso);
        }
        setCrm(nextCrm);
      }
    },

    async editAppointment(id, input) {
      const { broker: b } = requireAuth();
      const existing = appointments.find((a) => a.id === id && a.brokerId === b.id);
      if (!existing || existing.status !== "scheduled") {
        throw new Error("Only scheduled appointments can be edited.");
      }
      await fbRepo.updateAppointmentDoc(b.id, id, input);
      setAppointments((prev) =>
        updateAppointment(prev, b.id, id, input, new Date().toISOString())
      );
    },

    async setAppointmentStatus(id, status) {
      const { broker: b, user } = requireAuth();
      const appt = appointments.find((a) => a.id === id && a.brokerId === b.id);
      if (!appt || appt.status !== "scheduled") {
        throw new Error("Only scheduled appointments can change status.");
      }
      await fbRepo.setAppointmentStatusDoc(b.id, id, status);
      const nowIso = new Date().toISOString();
      setAppointments((prev) => setAppointmentStatus(prev, b.id, id, status, nowIso));
      if (appt.leadId) {
        const actId = makeDocId("act");
        const body = `Appointment ${status.replace("_", " ")}: ${appt.title}`;
        await fbRepo.insertActivityDoc(b.id, user.uid, appt.leadId, "system", body, actId);
        setCrm((prev) =>
          addActivity(prev, b.id, {
            id: actId,
            brokerId: b.id,
            leadId: appt.leadId!,
            kind: "system",
            body,
            createdAt: nowIso,
          })
        );
      }
    },

    async simulateIncoming(leadId, text, extractedOverride, options) {
      const { broker: b, user } = requireAuth();
      const conv = inbox.conversations.find(
        (c) => c.brokerId === b.id && c.leadId === leadId
      );
      const stage = conv?.bookingState?.stage ?? null;
      const optsCount =
        stage === "awaiting_slot" || stage === "awaiting_reschedule_slot"
          ? conv?.bookingState?.offeredSlots.length
          : conv?.bookingState?.offeredListingIds.length;
      const canSkipRag = !shouldUseRagForWhatsAppMessage({
        text,
        bookingStage: stage,
        offeredOptionsCount: optsCount,
      });
      const runRag = Boolean(options?.useRag ?? true) && !canSkipRag && !conv?.humanTakeover && !conv?.optedOut;

      let replyOverride: string | undefined;
      let llmUsage:
        | { model: string; tokensIn: number; tokensOut: number; costInr: number; latencyMs?: number }
        | undefined;
      let ragAnswer: RagAnswer | undefined;
      let ragErrorMsg: string | null = null;

      if (runRag) {
        const leadObj = crm.leads.find((l) => l.id === leadId && l.brokerId === b.id);
        const clientObj = leadObj ? crm.clients.find((c) => c.id === leadObj.clientId) : undefined;
        const reqObj = leadObj
          ? crm.requirements
              .filter((r) => r.leadId === leadId)
              .sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0]
          : undefined;
        const clientCtx = [
          clientObj ? `Client Name: ${clientObj.name}, Phone: ${clientObj.phone}` : "",
          clientObj?.notes ? `Client Notes: ${clientObj.notes}` : "",
          reqObj
            ? `Saved Requirement: ${reqObj.type} ${reqObj.bhk ?? ""} BHK in ${reqObj.areas.join(", ")} (Budget max ₹${reqObj.budgetMax})`
            : "",
        ]
          .filter(Boolean)
          .join("\n");
        try {
          const rag = await performAskRag(text, clientCtx, true);
          ragAnswer = rag;
          // Strictly enforce Knowledge-Base-only replies when chat uses RAG
          replyOverride = rag.answer;
          llmUsage = {
            model: rag.model,
            tokensIn: rag.tokensIn,
            tokensOut: rag.tokensOut,
            costInr: Math.round(((rag.tokensIn + rag.tokensOut) / 1000) * 0.08 * 100) / 100,
            latencyMs: rag.latencyMs,
          };
        } catch (err) {
          ragErrorMsg = err instanceof Error ? err.message : "RAG lookup failed";
        }
      }

      const r = processIncomingMessage({
        crm,
        inbox,
        listings,
        appointments,
        brokerId: b.id,
        brokerBusinessName: b.businessName,
        leadId,
        text,
        extractedOverride,
        replyOverride,
        simulated: false,
        ops,
        followups,
        llmUsage,
      });

      if (ragErrorMsg) {
        const convId =
          r.inbox.conversations.find((c) => c.leadId === leadId && c.brokerId === b.id)?.id ?? "";
        const errRun = {
          id: makeDocId("run"),
          brokerId: b.id,
          conversationId: convId,
          leadId,
          agent: "responder" as const,
          status: "error" as const,
          summary: `RAG grounding fell back to rules: ${ragErrorMsg}`.slice(0, 1000),
          createdAt: new Date().toISOString(),
        };
        r.inbox = { ...r.inbox, agentRuns: [...r.inbox.agentRuns, errRun] };
      }

      await persistPipelineToFirestore(crm, inbox, appointments, r, b, user, undefined, ops);
      if (r.ops) setOps(r.ops);
      setCrm(r.crm);
      setInbox(r.inbox);
      setAppointments(r.appointments);
      return { ...r, ragAnswer };
    },

    async simulateNewLead(name, phone, text, options) {
      const { broker: b, user } = requireAuth();
      const nowIso = new Date().toISOString();
      const clientId = makeDocId("cli");
      const leadId = makeDocId("lead");
      const reqId = makeDocId("req");
      const actId = makeDocId("act");
      const newClient = {
        id: clientId,
        brokerId: b.id,
        name: name.trim() || "WhatsApp Lead",
        phone: phone.trim(),
        email: "",
        notes: "Inbound WhatsApp conversation",
        createdAt: nowIso,
      };
      const newLead = {
        id: leadId,
        brokerId: b.id,
        clientId,
        source: "whatsapp" as const,
        stage: "new" as const,
        notes: "",
        lastContactedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const newReq = {
        id: reqId,
        brokerId: b.id,
        clientId,
        leadId,
        type: "buy" as const,
        budgetMin: 0,
        budgetMax: 0,
        areas: [],
        bhk: null,
        furnishing: "any" as const,
        timeline: "just_exploring" as const,
        loanStatus: "unknown" as const,
        notes: "",
        createdAt: nowIso,
      };
      const newAct = {
        id: actId,
        brokerId: b.id,
        leadId,
        kind: "system" as const,
        body: "Lead created with client requirement.",
        createdAt: nowIso,
      };

      const freshCrm: CrmData = {
        ...crm,
        clients: [newClient, ...crm.clients],
        leads: [newLead, ...crm.leads],
        requirements: [newReq, ...crm.requirements],
        activities: [newAct, ...crm.activities],
      };

      const canSkipRag = !shouldUseRagForWhatsAppMessage({ text });
      const runRag = Boolean(options?.useRag ?? true) && !canSkipRag;

      let replyOverride: string | undefined;
      let llmUsage:
        | { model: string; tokensIn: number; tokensOut: number; costInr: number; latencyMs?: number }
        | undefined;
      let ragAnswer: RagAnswer | undefined;
      let ragErrorMsg: string | null = null;

      if (runRag) {
        try {
          const rag = await performAskRag(
            text,
            `New Lead: ${name || "WhatsApp Lead"} (${phone})`,
            true
          );
          ragAnswer = rag;
          // Strictly enforce Knowledge-Base-only replies when chat uses RAG
          replyOverride = rag.answer;
          llmUsage = {
            model: rag.model,
            tokensIn: rag.tokensIn,
            tokensOut: rag.tokensOut,
            costInr: Math.round(((rag.tokensIn + rag.tokensOut) / 1000) * 0.08 * 100) / 100,
            latencyMs: rag.latencyMs,
          };
        } catch (err) {
          ragErrorMsg = err instanceof Error ? err.message : "RAG lookup failed";
        }
      }

      const r = processIncomingMessage({
        crm: freshCrm,
        inbox,
        listings,
        appointments,
        brokerId: b.id,
        brokerBusinessName: b.businessName,
        leadId,
        text,
        replyOverride,
        simulated: false,
        ops,
        followups,
        llmUsage,
      });

      if (ragErrorMsg) {
        const convId =
          r.inbox.conversations.find((c) => c.leadId === leadId && c.brokerId === b.id)?.id ?? "";
        const errRun = {
          id: makeDocId("run"),
          brokerId: b.id,
          conversationId: convId,
          leadId,
          agent: "responder" as const,
          status: "error" as const,
          summary: `RAG grounding fell back to rules: ${ragErrorMsg}`.slice(0, 1000),
          createdAt: new Date().toISOString(),
        };
        r.inbox = { ...r.inbox, agentRuns: [...r.inbox.agentRuns, errRun] };
      }

      // Persist everything (new client, lead, requirement, messages, runs, ops) in ONE batch commit
      await persistPipelineToFirestore(
        freshCrm,
        inbox,
        appointments,
        r,
        b,
        user,
        {
          clients: [newClient],
          leads: [newLead],
          requirements: [newReq],
          activities: [newAct],
        },
        ops
      );
      if (r.ops) setOps(r.ops);
      setCrm(r.crm);
      setInbox(r.inbox);
      setAppointments(r.appointments);
      return { ...r, ragAnswer };
    },

    async sendManualReply(conversationId, body) {
      const { broker: b, user } = requireAuth();
      const conv = inbox.conversations.find((c) => c.id === conversationId && c.brokerId === b.id);
      if (!conv) throw new Error("Conversation not found in your workspace");
      if (conv.optedOut) throw new Error("Customer opted out — do not message until they opt in again.");

      let status: "sent" | "simulated" | "failed" = "simulated";
      let note = "Saved to thread (configure WhatsApp Cloud API env vars for live Meta delivery).";
      try {
        const idToken = await user.getIdToken();
        const res = await fetch("/api/whatsapp/send", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ to: conv.customerPhone, body }),
        });
        const j = await res.json().catch(() => ({}));
        status = j.simulated ? "simulated" : res.ok ? "sent" : "failed";
        note = j.simulated
          ? "Saved to thread (WhatsApp Cloud API keys not configured — simulated delivery)."
          : res.ok
            ? "Sent via WhatsApp Cloud API."
            : `WhatsApp send failed: ${j.error ?? res.status}`;
      } catch {
        status = "failed";
        note = "WhatsApp send failed (network). Message saved as failed.";
      }

      const nowIso = new Date().toISOString();
      const msg = {
        id: makeDocId("msg"),
        brokerId: b.id,
        conversationId,
        leadId: conv.leadId,
        direction: "outbound" as const,
        sender: "human" as const,
        origin: "manual" as const,
        body,
        status,
        externalId: "",
        createdAt: nowIso,
      };
      await fbRepo.insertMessageDoc(b.id, user.uid, msg);
      const nextInbox = appendMessage(inbox, b.id, msg);
      setInbox(nextInbox);
      const nextOps = recordAudit(
        ops,
        {
          brokerId: b.id,
          actor: "broker",
          action: "manual_send",
          entityType: "conversation",
          entityId: conversationId,
          leadId: conv.leadId,
          summary: `Broker sent manual reply (${status})`,
          details: { status },
          createdAt: nowIso,
        },
        privateValuesOf(listings, b.id)
      );
      await persistOpsDiffs(ops, nextOps, b, user);
      setOps(nextOps);
      return note;
    },

    async toggleTakeover(conversationId, on) {
      if (on) return performTakeover(conversationId, "Broker took over from inbox");
      return performHandBack(conversationId);
    },

    async setConversationOptOut(conversationId, on) {
      const { broker: b, user } = requireAuth();
      const next = setOptedOut(inbox, b.id, conversationId, on);
      const conv = next.conversations.find((c) => c.id === conversationId);
      if (conv) await fbRepo.upsertConversationDoc(b.id, user.uid, conv, false);
      setInbox(next);
    },

    async sendMatches(leadId) {
      const { broker: b, user } = requireAuth();
      const r = sendMatchesToLead({
        crm,
        inbox,
        listings,
        appointments,
        brokerId: b.id,
        brokerBusinessName: b.businessName,
        leadId,
        simulated: false,
      });
      await persistPipelineToFirestore(crm, inbox, appointments, r, b, user);
      setCrm(r.crm);
      setInbox(r.inbox);
      return r;
    },

    async planFollowupsNow() {
      const { broker: b, user } = requireAuth();
      const r = planFollowups(followups, {
        crm,
        inbox,
        appointments,
        listings,
        brokerId: b.id,
        brokerBusinessName: b.businessName,
        now: new Date(),
      });
      await persistFollowupDiffs(followups, r.data, inbox, inbox, crm, crm, b, user);
      setFollowups(r.data);
      return r.created.length;
    },

    async runFollowupsNow() {
      const { broker: b, user } = requireAuth();
      const now = new Date();
      const planned = planFollowups(followups, {
        crm,
        inbox,
        appointments,
        listings,
        brokerId: b.id,
        brokerBusinessName: b.businessName,
        now,
      });
      const r = runDueFollowups(planned.data, {
        crm,
        inbox,
        appointments,
        listings,
        brokerId: b.id,
        brokerBusinessName: b.businessName,
        now,
        simulated: false,
        ops,
      });
      await persistFollowupDiffs(followups, r.followups, inbox, r.inbox, crm, r.crm, b, user);
      if (r.ops) {
        await persistOpsDiffs(ops, r.ops, b, user);
        setOps(r.ops);
      }
      setFollowups(r.followups);
      setInbox(r.inbox);
      setCrm(r.crm);
      return r.results;
    },

    async cancelFollowupJob(id) {
      const { broker: b, user } = requireAuth();
      const next = cancelFollowup(followups, b.id, id, new Date().toISOString());
      await persistFollowupDiffs(followups, next, inbox, inbox, crm, crm, b, user);
      setFollowups(next);
    },

    async rescheduleFollowupJob(id, dueAt) {
      const { broker: b, user } = requireAuth();
      const next = rescheduleFollowup(followups, b.id, id, dueAt, new Date().toISOString());
      await persistFollowupDiffs(followups, next, inbox, inbox, crm, crm, b, user);
      setFollowups(next);
    },

    async generateReport(kind) {
      const { broker: b, user } = requireAuth();
      const report = generateOwnerReport({
        crm,
        appointments,
        followups,
        brokerId: b.id,
        brokerBusinessName: b.businessName,
        ownerName: b.ownerName,
        now: new Date(),
        kind,
      });
      const exists = reportsForBroker(reports, b.id).some((x) => x.id === report.id);
      await fbRepo.upsertReportDoc(b.id, user.uid, report, !exists);
      setReports((prev) => upsertReport(prev, report));
      return report;
    },

    async takeover(conversationId, reason) {
      return performTakeover(conversationId, reason);
    },

    async handBack(conversationId) {
      return performHandBack(conversationId);
    },

    async resolveEscalation(id) {
      const { broker: b, user } = requireAuth();
      const esc = ops.escalations.find((e) => e.id === id && e.brokerId === b.id);
      if (!esc || esc.status === "resolved") {
        throw new Error("Escalation is already resolved or not found.");
      }
      const next = setEscalationStatus(ops, b.id, id, "resolved");
      const audited = recordAudit(next, {
        brokerId: b.id,
        actor: "broker",
        action: "escalation_resolved",
        entityType: "escalation",
        entityId: id,
        leadId: esc.leadId ?? null,
        summary: "Escalation resolved by broker",
        details: {},
        createdAt: new Date().toISOString(),
      });
      await persistOpsDiffs(ops, audited, b, user);
      setOps(audited);
    },

    async saveSettings(patch) {
      const { broker: b, user } = requireAuth();
      const nextSettings = updateSettings(ops, b.id, patch);
      const updated = nextSettings.settings.find((s) => s.brokerId === b.id);
      if (
        updated &&
        (updated.profile.businessName.trim().length < 2 ||
          updated.profile.ownerName.trim().length < 2)
      ) {
        throw new Error("Business name and owner name must each be at least 2 characters.");
      }
      const next = recordAudit(nextSettings, {
        brokerId: b.id,
        actor: "broker",
        action: "settings_change",
        entityType: "broker_settings",
        entityId: b.id,
        leadId: null,
        summary: "Broker settings updated",
        details: {},
        createdAt: new Date().toISOString(),
      });
      await persistOpsDiffs(ops, next, b, user);
      setOps(next);
    },

    async setPlanPreset(plan) {
      const { broker: b, user } = requireAuth();
      const next = recordAudit(applyPlanPreset(ops, b.id, plan), {
        brokerId: b.id,
        actor: "broker",
        action: "settings_change",
        entityType: "broker_settings",
        entityId: b.id,
        leadId: null,
        summary: `Plan preset applied: ${plan}`,
        details: { plan },
        createdAt: new Date().toISOString(),
      });
      await persistOpsDiffs(ops, next, b, user);
      setOps(next);
    },
  };

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}
