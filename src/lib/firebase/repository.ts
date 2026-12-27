"use client";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type WriteBatch,
} from "firebase/firestore";
import { db } from "./client";
import { handleFirestoreError, OperationType } from "./errors";
import type { Broker, KnowledgeChunk, KnowledgeDoc, Listing, ListingInput } from "@/lib/types";
import type { Client, ClientRequirement, CrmData, CrmTask, Lead, LeadActivity, LeadStage } from "@/modules/crm/types";
import type { Appointment, AppointmentInput, AppointmentStatus } from "@/modules/calendar/types";
import type { AgentRun, Conversation, InboxData, Message } from "@/modules/messaging/types";
import type { Followup, FollowupData } from "@/modules/followups/types";
import type { OwnerReport, ReportData } from "@/modules/reports/report";
import type { AuditEvent, BrokerSettings, Escalation, OpsData, UsageEvent } from "@/modules/ops/types";
import { defaultSettings } from "@/modules/ops/ops";

export function makeDocId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20) || "doc";
  return `${cleanPrefix}_${rand}`;
}

export function sanitizeId(raw: string, fallbackPrefix = "id"): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned || makeDocId(fallbackPrefix);
}

const BATCH_LIMIT = 400;

async function commitBatchOps(ops: ((batch: WriteBatch) => void)[]): Promise<void> {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_LIMIT)) {
      op(batch);
    }
    await batch.commit();
  }
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof val === "object" && "toDate" in val && typeof (val as { toDate: () => Date }).toDate === "function") {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === "string" && val.trim()) return val;
  return new Date().toISOString();
}

export async function fetchBrokerWorkspace(uid: string): Promise<{
  broker: Broker | null;
  settings: BrokerSettings | null;
}> {
  const path = `brokers/${uid}`;
  try {
    const snap = await getDoc(doc(db, "brokers", uid));
    if (!snap.exists()) return { broker: null, settings: null };
    const d = snap.data();
    const broker: Broker = {
      id: snap.id,
      businessName: String(d.businessName ?? ""),
      ownerName: String(d.ownerName ?? ""),
      email: String(d.email ?? ""),
      city: String(d.city ?? ""),
      phone: String(d.phone ?? ""),
    };
    const fallback = defaultSettings(uid, {
      businessName: broker.businessName,
      ownerName: broker.ownerName,
      city: broker.city,
      phone: broker.phone ?? "",
    });
    const settings: BrokerSettings = {
      brokerId: uid,
      plan: (d.plan as BrokerSettings["plan"]) ?? "pilot",
      profile: {
        businessName: broker.businessName,
        ownerName: broker.ownerName,
        city: broker.city,
        phone: broker.phone ?? "",
      },
      workingHours: (d.workingHours as BrokerSettings["workingHours"]) ?? fallback.workingHours,
      caps: (d.caps as BrokerSettings["caps"]) ?? fallback.caps,
      takeover: (d.takeover as BrokerSettings["takeover"]) ?? fallback.takeover,
      updatedAt: toIso(d.updatedAt),
    };
    return { broker, settings };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createBrokerWorkspace(args: {
  uid: string;
  email: string;
  displayName: string;
  businessName: string;
  ownerName: string;
  city: string;
  phone: string;
}): Promise<{ broker: Broker; settings: BrokerSettings }> {
  const path = `brokers/${args.uid}`;
  const defaults = defaultSettings(args.uid, {
    businessName: args.businessName.trim().slice(0, 140),
    ownerName: args.ownerName.trim().slice(0, 120),
    city: args.city.trim().slice(0, 80),
    phone: args.phone.trim().slice(0, 32),
  });
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "brokers", args.uid), {
      ownerUid: args.uid,
      businessName: defaults.profile.businessName,
      ownerName: defaults.profile.ownerName,
      email: args.email.trim().slice(0, 200),
      city: defaults.profile.city,
      phone: defaults.profile.phone,
      plan: defaults.plan,
      workingHours: defaults.workingHours,
      caps: defaults.caps,
      takeover: defaults.takeover,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, "users", args.uid), {
      uid: args.uid,
      brokerId: args.uid,
      email: args.email.trim().slice(0, 200),
      displayName: (args.displayName || args.ownerName).trim().slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      broker: {
        id: args.uid,
        businessName: defaults.profile.businessName,
        ownerName: defaults.profile.ownerName,
        email: args.email.trim().slice(0, 200),
        city: defaults.profile.city,
        phone: defaults.profile.phone,
      },
      settings: defaults,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateBrokerSettingsDoc(
  brokerId: string,
  settings: BrokerSettings
): Promise<void> {
  const path = `brokers/${brokerId}`;
  try {
    await updateDoc(doc(db, "brokers", brokerId), {
      businessName: settings.profile.businessName.slice(0, 140),
      ownerName: settings.profile.ownerName.slice(0, 120),
      city: settings.profile.city.slice(0, 80),
      phone: settings.profile.phone.slice(0, 32),
      plan: settings.plan,
      workingHours: settings.workingHours,
      caps: settings.caps,
      takeover: settings.takeover,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function listSubcollection<T extends { createdAt?: string; generatedAt?: string }>(
  brokerId: string,
  uid: string,
  subcollection: string,
  mapDoc: (id: string, data: Record<string, unknown>) => T,
  maxItems = 200,
  ascending = false
): Promise<T[]> {
  const path = `brokers/${brokerId}/${subcollection}`;
  try {
    const q = query(
      collection(db, "brokers", brokerId, subcollection),
      where("ownerUid", "==", uid),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapDoc(d.id, d.data() as Record<string, unknown>));
    return items.sort((a, b) => {
      const ta = a.createdAt ?? a.generatedAt ?? "";
      const tb = b.createdAt ?? b.generatedAt ?? "";
      return ascending ? ta.localeCompare(tb) : tb.localeCompare(ta);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllBrokerState(
  brokerId: string,
  uid: string,
  baseSettings: BrokerSettings
): Promise<{
  listings: Listing[];
  knowledgeDocs: KnowledgeDoc[];
  knowledgeChunks: KnowledgeChunk[];
  crm: CrmData;
  appointments: Appointment[];
  inbox: InboxData;
  followups: FollowupData;
  reports: ReportData;
  ops: OpsData;
}> {
  const [
    listings,
    knowledgeDocs,
    knowledgeChunks,
    clients,
    leads,
    requirements,
    activities,
    tasks,
    appointments,
    conversations,
    messages,
    agentRuns,
    followupsList,
    reportsList,
    escalations,
    auditEvents,
    usageEvents,
  ] = await Promise.all([
    listSubcollection<Listing>(brokerId, uid, "listings", (id, d) => ({
      id,
      brokerId,
      title: String(d.title ?? ""),
      type: (d.type as Listing["type"]) ?? "buy",
      area: String(d.area ?? ""),
      city: String(d.city ?? ""),
      bhk: Number(d.bhk ?? 2),
      priceInr: Number(d.priceInr ?? 0),
      furnishing: (d.furnishing as Listing["furnishing"]) ?? "semi",
      availability: (d.availability as Listing["availability"]) ?? "available",
      description: String(d.description ?? ""),
      photoUrl: String(d.photoUrl ?? ""),
      publicLocation: d.publicLocation ? String(d.publicLocation) : "",
      locationIsPublic: Boolean(d.locationIsPublic),
      ownerName: String(d.ownerName ?? ""),
      ownerPhone: String(d.ownerPhone ?? ""),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    })),
    listSubcollection<KnowledgeDoc>(brokerId, uid, "knowledgeDocs", (id, d) => ({
      id,
      brokerId,
      title: String(d.title ?? ""),
      category: (d.category as KnowledgeDoc["category"]) ?? "project_brochure",
      projectName: String(d.projectName ?? ""),
      content: String(d.content ?? ""),
      chunkCount: Number(d.chunkCount ?? 0),
      embeddingModel: String(d.embeddingModel ?? ""),
      indexed: Boolean(d.indexed),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    })),
    listSubcollection<KnowledgeChunk>(
      brokerId,
      uid,
      "knowledgeChunks",
      (id, d) => ({
        id,
        brokerId,
        docId: String(d.docId ?? ""),
        sourceTitle: String(d.sourceTitle ?? ""),
        sourceType: (d.sourceType as KnowledgeChunk["sourceType"]) ?? "knowledge_doc",
        chunkIndex: Number(d.chunkIndex ?? 0),
        text: String(d.text ?? ""),
        embedding: Array.isArray(d.embedding) ? d.embedding.map(Number) : [],
        createdAt: toIso(d.createdAt),
      }),
      400
    ),
    listSubcollection<Client>(brokerId, uid, "clients", (id, d) => ({
      id,
      brokerId,
      name: String(d.name ?? ""),
      phone: String(d.phone ?? ""),
      email: String(d.email ?? ""),
      notes: String(d.notes ?? ""),
      createdAt: toIso(d.createdAt),
    })),
    listSubcollection<Lead>(brokerId, uid, "leads", (id, d) => ({
      id,
      brokerId,
      clientId: String(d.clientId ?? ""),
      source: (d.source as Lead["source"]) ?? "manual",
      stage: (d.stage as LeadStage) ?? "new",
      notes: String(d.notes ?? ""),
      lastContactedAt: d.lastContactedAt ? String(d.lastContactedAt) : null,
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    })),
    listSubcollection<ClientRequirement>(brokerId, uid, "requirements", (id, d) => ({
      id,
      brokerId,
      clientId: String(d.clientId ?? ""),
      leadId: d.leadId ? String(d.leadId) : null,
      type: (d.type as ClientRequirement["type"]) ?? "buy",
      budgetMin: Number(d.budgetMin ?? 0),
      budgetMax: Number(d.budgetMax ?? 0),
      areas: Array.isArray(d.areas) ? d.areas.map(String) : [],
      bhk: d.bhk != null ? Number(d.bhk) : null,
      furnishing: (d.furnishing as ClientRequirement["furnishing"]) ?? "any",
      timeline: (d.timeline as ClientRequirement["timeline"]) ?? "just_exploring",
      loanStatus: (d.loanStatus as ClientRequirement["loanStatus"]) ?? "unknown",
      notes: String(d.notes ?? ""),
      createdAt: toIso(d.createdAt),
    })),
    listSubcollection<LeadActivity>(
      brokerId,
      uid,
      "activities",
      (id, d) => ({
        id,
        brokerId,
        leadId: String(d.leadId ?? ""),
        kind: (d.kind as LeadActivity["kind"]) ?? "note",
        body: String(d.body ?? ""),
        createdAt: toIso(d.createdAt),
      }),
      100
    ),
    listSubcollection<CrmTask>(brokerId, uid, "tasks", (id, d) => ({
      id,
      brokerId,
      leadId: String(d.leadId ?? ""),
      title: String(d.title ?? ""),
      dueDate: String(d.dueDate ?? ""),
      status: (d.status as CrmTask["status"]) ?? "open",
      createdAt: toIso(d.createdAt),
    })),
    listSubcollection<Appointment>(brokerId, uid, "appointments", (id, d) => ({
      id,
      brokerId,
      kind: (d.kind as Appointment["kind"]) ?? "site_visit",
      status: (d.status as AppointmentStatus) ?? "scheduled",
      title: String(d.title ?? ""),
      leadId: d.leadId ? String(d.leadId) : null,
      clientId: d.clientId ? String(d.clientId) : null,
      listingId: d.listingId ? String(d.listingId) : null,
      startsAt: String(d.startsAt ?? ""),
      endsAt: String(d.endsAt ?? ""),
      location: String(d.location ?? ""),
      notes: String(d.notes ?? ""),
      reminderMinutes: d.reminderMinutes != null ? Number(d.reminderMinutes) : null,
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    })),
    listSubcollection<Conversation>(brokerId, uid, "conversations", (id, d) => ({
      id,
      brokerId,
      leadId: String(d.leadId ?? ""),
      clientId: String(d.clientId ?? ""),
      channel: "whatsapp",
      customerPhone: String(d.customerPhone ?? ""),
      humanTakeover: Boolean(d.humanTakeover),
      optedOut: Boolean(d.optedOut),
      takeoverReason: d.takeoverReason ? String(d.takeoverReason) : undefined,
      takeoverAt: d.takeoverAt ? String(d.takeoverAt) : undefined,
      takeoverBy: (d.takeoverBy as Conversation["takeoverBy"]) ?? undefined,
      bookingState: (d.bookingState as Conversation["bookingState"]) ?? null,
      lastMessageAt: String(d.lastMessageAt ?? ""),
      createdAt: toIso(d.createdAt),
    })),
    listSubcollection<Message>(
      brokerId,
      uid,
      "messages",
      (id, d) => ({
        id,
        brokerId,
        conversationId: String(d.conversationId ?? ""),
        leadId: String(d.leadId ?? ""),
        direction: (d.direction as Message["direction"]) ?? "inbound",
        sender: (d.sender as Message["sender"]) ?? "customer",
        origin: (d.origin as Message["origin"]) ?? undefined,
        body: String(d.body ?? ""),
        status: (d.status as Message["status"]) ?? "received",
        externalId: String(d.externalId ?? ""),
        createdAt: toIso(d.createdAt),
      }),
      250,
      true
    ),
    listSubcollection<AgentRun>(
      brokerId,
      uid,
      "agentRuns",
      (id, d) => ({
        id,
        brokerId,
        conversationId: String(d.conversationId ?? ""),
        leadId: String(d.leadId ?? ""),
        agent: (d.agent as AgentRun["agent"]) ?? "orchestrator",
        status: (d.status as AgentRun["status"]) ?? "ok",
        summary: String(d.summary ?? ""),
        model: d.model ? String(d.model) : undefined,
        tokensIn: d.tokensIn != null ? Number(d.tokensIn) : undefined,
        tokensOut: d.tokensOut != null ? Number(d.tokensOut) : undefined,
        costInr: d.costInr != null ? Number(d.costInr) : undefined,
        latencyMs: d.latencyMs != null ? Number(d.latencyMs) : undefined,
        inputSummary: d.inputSummary ? String(d.inputSummary) : undefined,
        outputSummary: d.outputSummary ? String(d.outputSummary) : undefined,
        toolActions: Array.isArray(d.toolActions) ? d.toolActions.map(String) : undefined,
        createdAt: toIso(d.createdAt),
      }),
      100
    ),
    listSubcollection<Followup>(brokerId, uid, "followups", (id, d) => ({
      id,
      brokerId,
      leadId: String(d.leadId ?? ""),
      clientId: String(d.clientId ?? ""),
      conversationId: d.conversationId ? String(d.conversationId) : null,
      appointmentId: d.appointmentId ? String(d.appointmentId) : null,
      listingId: d.listingId ? String(d.listingId) : null,
      kind: (d.kind as Followup["kind"]) ?? "nudge_day1",
      status: (d.status as Followup["status"]) ?? "scheduled",
      dueAt: String(d.dueAt ?? ""),
      sentAt: d.sentAt ? String(d.sentAt) : null,
      language: (d.language as Followup["language"]) ?? "en",
      body: String(d.body ?? ""),
      dedupeKey: String(d.dedupeKey ?? ""),
      reason: String(d.reason ?? ""),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    })),
    listSubcollection<OwnerReport>(brokerId, uid, "reports", (id, d) => {
      const payload = (d.payload as Partial<OwnerReport> | undefined) ?? {};
      return {
        id,
        brokerId,
        kind: (d.kind as OwnerReport["kind"]) ?? "daily",
        periodKey: String(d.periodKey ?? ""),
        whatsappText: String(d.whatsappText ?? ""),
        summarySource: (d.summarySource as OwnerReport["summarySource"]) ?? "deterministic",
        generatedAt: toIso(d.createdAt),
        newLeads: Number(payload.newLeads ?? 0),
        hot: Number(payload.hot ?? 0),
        warm: Number(payload.warm ?? 0),
        cold: Number(payload.cold ?? 0),
        pipeline: payload.pipeline ?? {
          new: 0,
          contacted: 0,
          qualified: 0,
          visit_booked: 0,
          negotiation: 0,
          won: 0,
          lost: 0,
        },
        pipelineValueInr: Number(payload.pipelineValueInr ?? 0),
        visitsToday: Number(payload.visitsToday ?? 0),
        visitsBookedUpcoming: Number(payload.visitsBookedUpcoming ?? 0),
        visitsCompleted: Number(payload.visitsCompleted ?? 0),
        noShows: Number(payload.noShows ?? 0),
        followupsDue: Number(payload.followupsDue ?? 0),
        followupsSent: Number(payload.followupsSent ?? 0),
        topHot: Array.isArray(payload.topHot) ? payload.topHot : [],
      };
    }),
    listSubcollection<Escalation>(brokerId, uid, "escalations", (id, d) => ({
      id,
      brokerId,
      leadId: String(d.leadId ?? ""),
      conversationId: d.conversationId ? String(d.conversationId) : null,
      trigger: (d.trigger as Escalation["trigger"]) ?? "human_request",
      reason: String(d.reason ?? ""),
      priority: (d.priority as Escalation["priority"]) ?? "high",
      status: (d.status as Escalation["status"]) ?? "open",
      slaMinutes: Number(d.slaMinutes ?? 30),
      resolvedAt: d.resolvedAt ? String(d.resolvedAt) : null,
      createdAt: toIso(d.createdAt),
    })),
    listSubcollection<AuditEvent>(
      brokerId,
      uid,
      "auditEvents",
      (id, d) => ({
        id,
        brokerId,
        actor: (d.actor as AuditEvent["actor"]) ?? "system",
        action: String(d.action ?? ""),
        entityType: String(d.entityType ?? ""),
        entityId: String(d.entityId ?? ""),
        leadId: d.leadId ? String(d.leadId) : null,
        summary: String(d.summary ?? ""),
        details: (d.details as AuditEvent["details"]) ?? {},
        createdAt: toIso(d.createdAt),
      }),
      80
    ),
    listSubcollection<UsageEvent>(
      brokerId,
      uid,
      "usageEvents",
      (id, d) => ({
        id,
        brokerId,
        kind: (d.kind as UsageEvent["kind"]) ?? "llm_call",
        quantity: Number(d.quantity ?? 0),
        tokens: Number(d.tokens ?? 0),
        costInr: Number(d.costInr ?? 0),
        leadId: d.leadId ? String(d.leadId) : null,
        conversationId: d.conversationId ? String(d.conversationId) : null,
        note: String(d.note ?? ""),
        createdAt: toIso(d.createdAt),
      }),
      80
    ),
  ]);

  return {
    listings,
    knowledgeDocs,
    knowledgeChunks,
    crm: { clients, leads, requirements, activities, tasks },
    appointments,
    inbox: {
      conversations,
      messages,
      agentRuns,
    },
    followups: { followups: followupsList },
    reports: { reports: reportsList },
    ops: {
      settings: [baseSettings],
      escalations,
      auditEvents,
      usageEvents,
    },
  };
}

export async function insertListingDoc(brokerId: string, uid: string, input: ListingInput): Promise<Listing> {
  const id = makeDocId("lst");
  const path = `brokers/${brokerId}/listings/${id}`;
  const now = new Date().toISOString();
  try {
    await setDoc(doc(db, "brokers", brokerId, "listings", id), {
      brokerId,
      ownerUid: uid,
      title: input.title.trim().slice(0, 180),
      type: input.type,
      area: input.area.trim().slice(0, 100),
      city: input.city.trim().slice(0, 80),
      bhk: Math.max(1, Math.min(20, Math.round(input.bhk))),
      priceInr: Math.max(1, Number(input.priceInr)),
      furnishing: input.furnishing,
      availability: input.availability,
      description: input.description.slice(0, 4000),
      photoUrl: input.photoUrl.slice(0, 1000),
      publicLocation: (input.publicLocation ?? "").slice(0, 200),
      locationIsPublic: Boolean(input.locationIsPublic),
      ownerName: input.ownerName.slice(0, 120),
      ownerPhone: input.ownerPhone.slice(0, 32),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...input, id, brokerId, createdAt: now, updatedAt: now };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateListingDoc(
  brokerId: string,
  id: string,
  input: ListingInput
): Promise<void> {
  const path = `brokers/${brokerId}/listings/${id}`;
  try {
    await updateDoc(doc(db, "brokers", brokerId, "listings", id), {
      title: input.title.trim().slice(0, 180),
      type: input.type,
      area: input.area.trim().slice(0, 100),
      city: input.city.trim().slice(0, 80),
      bhk: Math.max(1, Math.min(20, Math.round(input.bhk))),
      priceInr: Math.max(1, Number(input.priceInr)),
      furnishing: input.furnishing,
      availability: input.availability,
      description: input.description.slice(0, 4000),
      photoUrl: input.photoUrl.slice(0, 1000),
      publicLocation: (input.publicLocation ?? "").slice(0, 200),
      locationIsPublic: Boolean(input.locationIsPublic),
      ownerName: input.ownerName.slice(0, 120),
      ownerPhone: input.ownerPhone.slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteListingAndChunks(
  brokerId: string,
  id: string,
  chunkIds: string[]
): Promise<void> {
  const path = `brokers/${brokerId}/listings/${id}`;
  try {
    const ops: ((batch: WriteBatch) => void)[] = [
      (batch) => batch.delete(doc(db, "brokers", brokerId, "listings", sanitizeId(id))),
      ...chunkIds.map(
        (cid) => (batch: WriteBatch) =>
          batch.delete(doc(db, "brokers", brokerId, "knowledgeChunks", sanitizeId(cid)))
      ),
    ];
    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveKnowledgeDocWithChunks(
  brokerId: string,
  uid: string,
  docData: Omit<KnowledgeDoc, "createdAt" | "updatedAt">,
  chunks: Omit<KnowledgeChunk, "createdAt">[],
  existingChunkIdsToDelete: string[],
  isNew = true
): Promise<void> {
  const docId = sanitizeId(docData.id);
  const path = `brokers/${brokerId}/knowledgeDocs/${docId}`;
  try {
    const ops: ((batch: WriteBatch) => void)[] = [];
    for (const oldId of existingChunkIdsToDelete) {
      ops.push((batch) =>
        batch.delete(doc(db, "brokers", brokerId, "knowledgeChunks", sanitizeId(oldId)))
      );
    }
    const docRef = doc(db, "brokers", brokerId, "knowledgeDocs", docId);
    if (isNew) {
      ops.push((batch) =>
        batch.set(docRef, {
          brokerId,
          ownerUid: uid,
          title: docData.title.slice(0, 180),
          category: docData.category,
          projectName: docData.projectName.slice(0, 140),
          content: docData.content.slice(0, 25000),
          chunkCount: Math.min(200, chunks.length),
          embeddingModel: docData.embeddingModel.slice(0, 80),
          indexed: docData.indexed,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      ops.push((batch) =>
        batch.update(docRef, {
          title: docData.title.slice(0, 180),
          category: docData.category,
          projectName: docData.projectName.slice(0, 140),
          content: docData.content.slice(0, 25000),
          chunkCount: Math.min(200, chunks.length),
          embeddingModel: docData.embeddingModel.slice(0, 80),
          indexed: docData.indexed,
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (const ch of chunks) {
      ops.push((batch) =>
        batch.set(doc(db, "brokers", brokerId, "knowledgeChunks", sanitizeId(ch.id)), {
          brokerId,
          ownerUid: uid,
          docId: sanitizeId(docData.id),
          sourceTitle: ch.sourceTitle.slice(0, 180),
          sourceType: ch.sourceType,
          chunkIndex: ch.chunkIndex,
          text: ch.text.slice(0, 2500),
          embedding: ch.embedding.slice(0, 4096),
          createdAt: serverTimestamp(),
        })
      );
    }
    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveListingChunks(
  brokerId: string,
  uid: string,
  listingId: string,
  chunks: Omit<KnowledgeChunk, "createdAt">[],
  existingChunkIdsToDelete: string[]
): Promise<void> {
  const path = `brokers/${brokerId}/knowledgeChunks`;
  try {
    const ops: ((batch: WriteBatch) => void)[] = [];
    for (const oldId of existingChunkIdsToDelete) {
      ops.push((batch) =>
        batch.delete(doc(db, "brokers", brokerId, "knowledgeChunks", sanitizeId(oldId)))
      );
    }
    for (const ch of chunks) {
      ops.push((batch) =>
        batch.set(doc(db, "brokers", brokerId, "knowledgeChunks", sanitizeId(ch.id)), {
          brokerId,
          ownerUid: uid,
          docId: sanitizeId(listingId),
          sourceTitle: ch.sourceTitle.slice(0, 180),
          sourceType: ch.sourceType,
          chunkIndex: ch.chunkIndex,
          text: ch.text.slice(0, 2500),
          embedding: ch.embedding.slice(0, 4096),
          createdAt: serverTimestamp(),
        })
      );
    }
    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteKnowledgeDocAndChunks(
  brokerId: string,
  docId: string,
  chunkIds: string[]
): Promise<void> {
  const path = `brokers/${brokerId}/knowledgeDocs/${docId}`;
  try {
    const ops: ((batch: WriteBatch) => void)[] = [
      (batch) => batch.delete(doc(db, "brokers", brokerId, "knowledgeDocs", sanitizeId(docId))),
      ...chunkIds.map(
        (cid) => (batch: WriteBatch) =>
          batch.delete(doc(db, "brokers", brokerId, "knowledgeChunks", sanitizeId(cid)))
      ),
    ];
    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function insertClientLeadRequirementDocs(
  brokerId: string,
  uid: string,
  client: { name: string; phone: string; email: string; notes: string },
  lead: { source: string; stage: string; notes: string },
  req: Omit<ClientRequirement, "id" | "brokerId" | "clientId" | "leadId" | "createdAt">
): Promise<{
  clientId: string;
  leadId: string;
  client: Client;
  lead: Lead;
  requirement: ClientRequirement;
  activity: LeadActivity;
}> {
  const clientId = makeDocId("cli");
  const leadId = makeDocId("lead");
  const reqId = makeDocId("req");
  const actId = makeDocId("act");
  const now = new Date().toISOString();
  const path = `brokers/${brokerId}/leads/${leadId}`;
  const cleanClient: Client = {
    id: clientId,
    brokerId,
    name: client.name.trim().slice(0, 120),
    phone: client.phone.trim().slice(0, 32),
    email: client.email.trim().slice(0, 200),
    notes: client.notes.slice(0, 2000),
    createdAt: now,
  };
  const cleanLead: Lead = {
    id: leadId,
    brokerId,
    clientId,
    source: lead.source as Lead["source"],
    stage: lead.stage as LeadStage,
    notes: lead.notes.slice(0, 2000),
    lastContactedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const cleanReq: ClientRequirement = {
    id: reqId,
    brokerId,
    clientId,
    leadId,
    type: req.type,
    budgetMin: Number(req.budgetMin || 0),
    budgetMax: Number(req.budgetMax || 0),
    areas: req.areas.slice(0, 30),
    bhk: req.bhk ?? null,
    furnishing: req.furnishing,
    timeline: req.timeline,
    loanStatus: req.loanStatus,
    notes: (req.notes ?? "").slice(0, 2000),
    createdAt: now,
  };
  const cleanAct: LeadActivity = {
    id: actId,
    brokerId,
    leadId,
    kind: "system",
    body: "Lead created with client requirement.",
    createdAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "brokers", brokerId, "clients", clientId), {
      brokerId,
      ownerUid: uid,
      name: cleanClient.name,
      phone: cleanClient.phone,
      email: cleanClient.email,
      notes: cleanClient.notes,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, "brokers", brokerId, "leads", leadId), {
      brokerId,
      ownerUid: uid,
      clientId,
      source: cleanLead.source,
      stage: cleanLead.stage,
      notes: cleanLead.notes,
      lastContactedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, "brokers", brokerId, "requirements", reqId), {
      brokerId,
      ownerUid: uid,
      clientId,
      leadId,
      type: cleanReq.type,
      budgetMin: cleanReq.budgetMin,
      budgetMax: cleanReq.budgetMax,
      areas: cleanReq.areas,
      bhk: cleanReq.bhk,
      furnishing: cleanReq.furnishing,
      timeline: cleanReq.timeline,
      loanStatus: cleanReq.loanStatus,
      notes: cleanReq.notes,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, "brokers", brokerId, "activities", actId), {
      brokerId,
      ownerUid: uid,
      leadId,
      kind: cleanAct.kind,
      body: cleanAct.body,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      clientId,
      leadId,
      client: cleanClient,
      lead: cleanLead,
      requirement: cleanReq,
      activity: cleanAct,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateLeadStageOnlyDoc(
  brokerId: string,
  leadId: string,
  stage: LeadStage,
  lastContactedAt?: string | null
): Promise<void> {
  const path = `brokers/${brokerId}/leads/${leadId}`;
  try {
    await updateDoc(doc(db, "brokers", brokerId, "leads", sanitizeId(leadId)), {
      stage,
      ...(lastContactedAt !== undefined ? { lastContactedAt } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateClientDoc(
  brokerId: string,
  client: Client
): Promise<void> {
  const id = sanitizeId(client.id);
  const path = `brokers/${brokerId}/clients/${id}`;
  try {
    await updateDoc(doc(db, "brokers", brokerId, "clients", id), {
      name: client.name.trim().slice(0, 120),
      phone: client.phone.trim().slice(0, 32),
      email: client.email.trim().slice(0, 200),
      notes: client.notes.slice(0, 2000),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLeadStageDoc(
  brokerId: string,
  uid: string,
  leadId: string,
  stage: LeadStage,
  lastContactedAt?: string | null
): Promise<string> {
  const path = `brokers/${brokerId}/leads/${leadId}`;
  const actId = makeDocId("act");
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "brokers", brokerId, "leads", sanitizeId(leadId)), {
      stage,
      ...(lastContactedAt !== undefined ? { lastContactedAt } : {}),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, "brokers", brokerId, "activities", actId), {
      brokerId,
      ownerUid: uid,
      leadId: sanitizeId(leadId),
      kind: "stage_change",
      body: `Stage moved to ${stage.replace("_", " ")}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return actId;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function insertActivityDoc(
  brokerId: string,
  uid: string,
  leadId: string,
  kind: LeadActivity["kind"],
  body: string,
  customId?: string
): Promise<string> {
  const id = sanitizeId(customId ?? makeDocId("act"));
  const path = `brokers/${brokerId}/activities/${id}`;
  try {
    await setDoc(doc(db, "brokers", brokerId, "activities", id), {
      brokerId,
      ownerUid: uid,
      leadId: sanitizeId(leadId),
      kind,
      body: body.slice(0, 2000),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function insertRequirementDoc(
  brokerId: string,
  uid: string,
  req: Omit<ClientRequirement, "id" | "brokerId" | "createdAt">,
  customId?: string
): Promise<string> {
  const id = sanitizeId(customId ?? makeDocId("req"));
  const path = `brokers/${brokerId}/requirements/${id}`;
  try {
    await setDoc(doc(db, "brokers", brokerId, "requirements", id), {
      brokerId,
      ownerUid: uid,
      clientId: sanitizeId(req.clientId),
      leadId: req.leadId ? sanitizeId(req.leadId) : null,
      type: req.type,
      budgetMin: Number(req.budgetMin || 0),
      budgetMax: Number(req.budgetMax || 0),
      areas: req.areas.slice(0, 30),
      bhk: req.bhk ?? null,
      furnishing: req.furnishing,
      timeline: req.timeline,
      loanStatus: req.loanStatus,
      notes: (req.notes ?? "").slice(0, 2000),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function insertTaskDoc(
  brokerId: string,
  uid: string,
  leadId: string,
  title: string,
  dueDate: string,
  customId?: string
): Promise<string> {
  const id = sanitizeId(customId ?? makeDocId("task"));
  const path = `brokers/${brokerId}/tasks/${id}`;
  try {
    await setDoc(doc(db, "brokers", brokerId, "tasks", id), {
      brokerId,
      ownerUid: uid,
      leadId: sanitizeId(leadId),
      title: title.trim().slice(0, 200),
      dueDate: dueDate.slice(0, 32),
      status: "open",
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleTaskDoc(
  brokerId: string,
  taskId: string,
  currentStatus: CrmTask["status"]
): Promise<void> {
  const path = `brokers/${brokerId}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, "brokers", brokerId, "tasks", sanitizeId(taskId)), {
      status: currentStatus === "open" ? "done" : "open",
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function insertAppointmentDoc(
  brokerId: string,
  uid: string,
  input: AppointmentInput,
  customId?: string
): Promise<string> {
  const id = sanitizeId(customId ?? makeDocId("appt"));
  const path = `brokers/${brokerId}/appointments/${id}`;
  try {
    await setDoc(doc(db, "brokers", brokerId, "appointments", id), {
      brokerId,
      ownerUid: uid,
      kind: input.kind,
      status: input.status,
      title: input.title.trim().slice(0, 200),
      leadId: input.leadId ? sanitizeId(input.leadId) : null,
      clientId: input.clientId ? sanitizeId(input.clientId) : null,
      listingId: input.listingId ? sanitizeId(input.listingId) : null,
      startsAt: input.startsAt.slice(0, 64),
      endsAt: input.endsAt.slice(0, 64),
      location: input.location.slice(0, 240),
      notes: input.notes.slice(0, 2000),
      reminderMinutes: input.reminderMinutes ?? null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAppointmentDoc(
  brokerId: string,
  id: string,
  input: AppointmentInput
): Promise<void> {
  const path = `brokers/${brokerId}/appointments/${id}`;
  try {
    await updateDoc(doc(db, "brokers", brokerId, "appointments", sanitizeId(id)), {
      kind: input.kind,
      status: input.status,
      title: input.title.trim().slice(0, 200),
      leadId: input.leadId ? sanitizeId(input.leadId) : null,
      clientId: input.clientId ? sanitizeId(input.clientId) : null,
      listingId: input.listingId ? sanitizeId(input.listingId) : null,
      startsAt: input.startsAt.slice(0, 64),
      endsAt: input.endsAt.slice(0, 64),
      location: input.location.slice(0, 240),
      notes: input.notes.slice(0, 2000),
      reminderMinutes: input.reminderMinutes ?? null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setAppointmentStatusDoc(
  brokerId: string,
  id: string,
  status: AppointmentStatus
): Promise<void> {
  const path = `brokers/${brokerId}/appointments/${id}`;
  try {
    await updateDoc(doc(db, "brokers", brokerId, "appointments", sanitizeId(id)), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertConversationDoc(
  brokerId: string,
  uid: string,
  conv: Conversation,
  isNew: boolean
): Promise<void> {
  const id = sanitizeId(conv.id, "conv");
  const path = `brokers/${brokerId}/conversations/${id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, "brokers", brokerId, "conversations", id), {
        brokerId,
        ownerUid: uid,
        leadId: sanitizeId(conv.leadId),
        clientId: sanitizeId(conv.clientId),
        channel: "whatsapp",
        customerPhone: conv.customerPhone.slice(0, 32),
        humanTakeover: Boolean(conv.humanTakeover),
        optedOut: Boolean(conv.optedOut),
        takeoverReason: conv.takeoverReason ?? null,
        takeoverAt: conv.takeoverAt ?? null,
        takeoverBy: conv.takeoverBy ?? null,
        bookingState: conv.bookingState ?? null,
        lastMessageAt: conv.lastMessageAt || new Date().toISOString(),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, "brokers", brokerId, "conversations", id), {
        humanTakeover: Boolean(conv.humanTakeover),
        optedOut: Boolean(conv.optedOut),
        takeoverReason: conv.takeoverReason ?? null,
        takeoverAt: conv.takeoverAt ?? null,
        takeoverBy: conv.takeoverBy ?? null,
        bookingState: conv.bookingState ?? null,
        lastMessageAt: conv.lastMessageAt || new Date().toISOString(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function insertMessageDoc(
  brokerId: string,
  uid: string,
  m: Message
): Promise<void> {
  const id = sanitizeId(m.id, "msg");
  const path = `brokers/${brokerId}/messages/${id}`;
  try {
    await setDoc(doc(db, "brokers", brokerId, "messages", id), {
      brokerId,
      ownerUid: uid,
      conversationId: sanitizeId(m.conversationId),
      leadId: sanitizeId(m.leadId),
      direction: m.direction,
      sender: m.sender,
      ...(m.origin ? { origin: m.origin } : {}),
      body: m.body.slice(0, 4000),
      status: m.status,
      externalId: (m.externalId ?? "").slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function insertAgentRunDoc(
  brokerId: string,
  uid: string,
  r: AgentRun
): Promise<void> {
  const id = sanitizeId(r.id, "run");
  const path = `brokers/${brokerId}/agentRuns/${id}`;
  try {
    await setDoc(doc(db, "brokers", brokerId, "agentRuns", id), {
      brokerId,
      ownerUid: uid,
      conversationId: r.conversationId ? sanitizeId(r.conversationId, "conv") : "",
      leadId: r.leadId ? sanitizeId(r.leadId, "lead") : "",
      agent: r.agent.slice(0, 64),
      status: r.status.slice(0, 64),
      summary: (r.summary || "Agent run completed").slice(0, 1000),
      ...(r.model ? { model: r.model.slice(0, 80) } : {}),
      ...(r.tokensIn != null ? { tokensIn: Math.round(r.tokensIn) } : {}),
      ...(r.tokensOut != null ? { tokensOut: Math.round(r.tokensOut) } : {}),
      ...(r.costInr != null ? { costInr: Number(r.costInr) } : {}),
      ...(r.latencyMs != null ? { latencyMs: Math.round(r.latencyMs) } : {}),
      ...(r.inputSummary ? { inputSummary: r.inputSummary.slice(0, 300) } : {}),
      ...(r.outputSummary ? { outputSummary: r.outputSummary.slice(0, 600) } : {}),
      ...(r.toolActions ? { toolActions: r.toolActions.slice(0, 20) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function upsertFollowupDoc(
  brokerId: string,
  uid: string,
  f: Followup,
  isNew: boolean
): Promise<void> {
  const id = sanitizeId(f.id, "fu");
  const path = `brokers/${brokerId}/followups/${id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, "brokers", brokerId, "followups", id), {
        brokerId,
        ownerUid: uid,
        leadId: sanitizeId(f.leadId),
        clientId: sanitizeId(f.clientId),
        conversationId: f.conversationId ? sanitizeId(f.conversationId) : null,
        appointmentId: f.appointmentId ? sanitizeId(f.appointmentId) : null,
        listingId: f.listingId ? sanitizeId(f.listingId) : null,
        kind: f.kind,
        status: f.status,
        dueAt: f.dueAt.slice(0, 64),
        sentAt: f.sentAt ?? null,
        language: f.language,
        body: f.body.slice(0, 2000),
        dedupeKey: f.dedupeKey.slice(0, 200),
        reason: f.reason.slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, "brokers", brokerId, "followups", id), {
        status: f.status,
        dueAt: f.dueAt.slice(0, 64),
        sentAt: f.sentAt ?? null,
        reason: f.reason.slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function upsertReportDoc(
  brokerId: string,
  uid: string,
  r: OwnerReport,
  isNew: boolean
): Promise<void> {
  const id = sanitizeId(r.id, "rep");
  const path = `brokers/${brokerId}/reports/${id}`;
  try {
    const payload = {
      newLeads: r.newLeads,
      hot: r.hot,
      warm: r.warm,
      cold: r.cold,
      pipeline: r.pipeline,
      pipelineValueInr: r.pipelineValueInr,
      visitsToday: r.visitsToday,
      visitsBookedUpcoming: r.visitsBookedUpcoming,
      visitsCompleted: r.visitsCompleted,
      noShows: r.noShows,
      followupsDue: r.followupsDue,
      followupsSent: r.followupsSent,
      topHot: r.topHot,
    };
    if (isNew) {
      await setDoc(doc(db, "brokers", brokerId, "reports", id), {
        brokerId,
        ownerUid: uid,
        kind: r.kind,
        periodKey: r.periodKey.slice(0, 64),
        whatsappText: r.whatsappText.slice(0, 6000),
        summarySource: r.summarySource ?? "deterministic",
        payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, "brokers", brokerId, "reports", id), {
        whatsappText: r.whatsappText.slice(0, 6000),
        summarySource: r.summarySource ?? "deterministic",
        payload,
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function upsertEscalationDoc(
  brokerId: string,
  uid: string,
  e: Escalation,
  isNew: boolean
): Promise<void> {
  const id = sanitizeId(e.id, "esc");
  const path = `brokers/${brokerId}/escalations/${id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, "brokers", brokerId, "escalations", id), {
        brokerId,
        ownerUid: uid,
        leadId: sanitizeId(e.leadId),
        conversationId: e.conversationId ? sanitizeId(e.conversationId) : null,
        trigger: e.trigger.slice(0, 64),
        reason: e.reason.slice(0, 400),
        priority: e.priority,
        status: e.status,
        slaMinutes: Math.max(1, Math.min(1440, Math.round(e.slaMinutes))),
        resolvedAt: e.resolvedAt ?? null,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, "brokers", brokerId, "escalations", id), {
        status: e.status,
        resolvedAt: e.resolvedAt ?? null,
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function insertAuditEventDoc(
  brokerId: string,
  uid: string,
  a: AuditEvent
): Promise<void> {
  const id = sanitizeId(a.id, "audit");
  const path = `brokers/${brokerId}/auditEvents/${id}`;
  try {
    await setDoc(doc(db, "brokers", brokerId, "auditEvents", id), {
      brokerId,
      ownerUid: uid,
      actor: a.actor,
      action: a.action.slice(0, 80),
      entityType: a.entityType.slice(0, 80),
      entityId: sanitizeId(a.entityId, "ent"),
      leadId: a.leadId ? sanitizeId(a.leadId) : null,
      summary: a.summary.slice(0, 600),
      details: a.details ?? {},
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function insertUsageEventDoc(
  brokerId: string,
  uid: string,
  u: UsageEvent
): Promise<void> {
  const id = sanitizeId(u.id, "use");
  const path = `brokers/${brokerId}/usageEvents/${id}`;
  try {
    await setDoc(doc(db, "brokers", brokerId, "usageEvents", id), {
      brokerId,
      ownerUid: uid,
      kind: u.kind.slice(0, 64),
      quantity: Math.max(0, Math.round(u.quantity)),
      tokens: Math.max(0, Math.round(u.tokens)),
      costInr: Math.max(0, Number(u.costInr)),
      leadId: u.leadId ? sanitizeId(u.leadId) : null,
      conversationId: u.conversationId ? sanitizeId(u.conversationId) : null,
      note: u.note.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface BatchPipelineWritesPayload {
  brokerId: string;
  uid: string;
  newClients?: Client[];
  updatedClients?: Client[];
  newLeads?: Lead[];
  updatedLeads?: { id: string; stage: LeadStage; lastContactedAt?: string | null }[];
  newRequirements?: ClientRequirement[];
  newActivities?: LeadActivity[];
  conversations?: { conv: Conversation; isNew: boolean }[];
  newMessages?: Message[];
  newAgentRuns?: AgentRun[];
  appointments?: { appt: Appointment; isNew: boolean }[];
  newFollowups?: Followup[];
  updatedFollowups?: Followup[];
  settingsUpdate?: BrokerSettings | null;
  newAuditEvents?: AuditEvent[];
  newUsageEvents?: UsageEvent[];
  escalations?: { esc: Escalation; isNew: boolean }[];
}

/** Single-round-trip atomic batch writer for WhatsApp pipelines, follow-ups, and ops diffs. */
export async function commitWorkspaceDiffsBatch(p: BatchPipelineWritesPayload): Promise<void> {
  const { brokerId, uid } = p;
  const ops: ((batch: WriteBatch) => void)[] = [];

  for (const c of p.newClients ?? []) {
    const id = sanitizeId(c.id, "cli");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "clients", id), {
        brokerId,
        ownerUid: uid,
        name: c.name.trim().slice(0, 120),
        phone: c.phone.trim().slice(0, 32),
        email: c.email.trim().slice(0, 200),
        notes: c.notes.slice(0, 2000),
        createdAt: serverTimestamp(),
      })
    );
  }
  for (const c of p.updatedClients ?? []) {
    const id = sanitizeId(c.id);
    ops.push((b) =>
      b.update(doc(db, "brokers", brokerId, "clients", id), {
        name: c.name.trim().slice(0, 120),
        phone: c.phone.trim().slice(0, 32),
        email: c.email.trim().slice(0, 200),
        notes: c.notes.slice(0, 2000),
      })
    );
  }
  for (const l of p.newLeads ?? []) {
    const id = sanitizeId(l.id, "lead");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "leads", id), {
        brokerId,
        ownerUid: uid,
        clientId: sanitizeId(l.clientId, "cli"),
        source: l.source,
        stage: l.stage,
        notes: l.notes.slice(0, 2000),
        lastContactedAt: l.lastContactedAt ?? null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }
  for (const l of p.updatedLeads ?? []) {
    ops.push((b) =>
      b.update(doc(db, "brokers", brokerId, "leads", sanitizeId(l.id)), {
        stage: l.stage,
        ...(l.lastContactedAt !== undefined ? { lastContactedAt: l.lastContactedAt } : {}),
        updatedAt: serverTimestamp(),
      })
    );
  }
  for (const req of p.newRequirements ?? []) {
    const id = sanitizeId(req.id, "req");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "requirements", id), {
        brokerId,
        ownerUid: uid,
        clientId: sanitizeId(req.clientId, "cli"),
        leadId: req.leadId ? sanitizeId(req.leadId, "lead") : null,
        type: req.type,
        budgetMin: Number(req.budgetMin || 0),
        budgetMax: Number(req.budgetMax || 0),
        areas: req.areas.slice(0, 30),
        bhk: req.bhk ?? null,
        furnishing: req.furnishing,
        timeline: req.timeline,
        loanStatus: req.loanStatus,
        notes: (req.notes ?? "").slice(0, 2000),
        createdAt: serverTimestamp(),
      })
    );
  }
  for (const a of p.newActivities ?? []) {
    const id = sanitizeId(a.id, "act");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "activities", id), {
        brokerId,
        ownerUid: uid,
        leadId: sanitizeId(a.leadId, "lead"),
        kind: a.kind,
        body: a.body.slice(0, 2000),
        createdAt: serverTimestamp(),
      })
    );
  }
  for (const { conv, isNew } of p.conversations ?? []) {
    const id = sanitizeId(conv.id, "conv");
    if (isNew) {
      ops.push((b) =>
        b.set(doc(db, "brokers", brokerId, "conversations", id), {
          brokerId,
          ownerUid: uid,
          leadId: sanitizeId(conv.leadId, "lead"),
          clientId: sanitizeId(conv.clientId, "cli"),
          channel: "whatsapp",
          customerPhone: conv.customerPhone.slice(0, 32),
          humanTakeover: Boolean(conv.humanTakeover),
          optedOut: Boolean(conv.optedOut),
          takeoverReason: conv.takeoverReason ?? null,
          takeoverAt: conv.takeoverAt ?? null,
          takeoverBy: conv.takeoverBy ?? null,
          bookingState: conv.bookingState ?? null,
          lastMessageAt: conv.lastMessageAt || new Date().toISOString(),
          createdAt: serverTimestamp(),
        })
      );
    } else {
      ops.push((b) =>
        b.update(doc(db, "brokers", brokerId, "conversations", id), {
          humanTakeover: Boolean(conv.humanTakeover),
          optedOut: Boolean(conv.optedOut),
          takeoverReason: conv.takeoverReason ?? null,
          takeoverAt: conv.takeoverAt ?? null,
          takeoverBy: conv.takeoverBy ?? null,
          bookingState: conv.bookingState ?? null,
          lastMessageAt: conv.lastMessageAt || new Date().toISOString(),
        })
      );
    }
  }
  for (const m of p.newMessages ?? []) {
    const id = sanitizeId(m.id, "msg");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "messages", id), {
        brokerId,
        ownerUid: uid,
        conversationId: sanitizeId(m.conversationId, "conv"),
        leadId: sanitizeId(m.leadId, "lead"),
        direction: m.direction,
        sender: m.sender,
        ...(m.origin ? { origin: m.origin } : {}),
        body: m.body.slice(0, 4000),
        status: m.status,
        externalId: (m.externalId ?? "").slice(0, 160),
        createdAt: serverTimestamp(),
      })
    );
  }
  for (const r of p.newAgentRuns ?? []) {
    const id = sanitizeId(r.id, "run");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "agentRuns", id), {
        brokerId,
        ownerUid: uid,
        conversationId: r.conversationId ? sanitizeId(r.conversationId, "conv") : "",
        leadId: r.leadId ? sanitizeId(r.leadId, "lead") : "",
        agent: r.agent.slice(0, 64),
        status: r.status.slice(0, 64),
        summary: (r.summary || "Agent run completed").slice(0, 1000),
        ...(r.model ? { model: r.model.slice(0, 80) } : {}),
        ...(r.tokensIn != null ? { tokensIn: Math.round(r.tokensIn) } : {}),
        ...(r.tokensOut != null ? { tokensOut: Math.round(r.tokensOut) } : {}),
        ...(r.costInr != null ? { costInr: Number(r.costInr) } : {}),
        ...(r.latencyMs != null ? { latencyMs: Math.round(r.latencyMs) } : {}),
        ...(r.inputSummary ? { inputSummary: r.inputSummary.slice(0, 300) } : {}),
        ...(r.outputSummary ? { outputSummary: r.outputSummary.slice(0, 600) } : {}),
        ...(r.toolActions ? { toolActions: r.toolActions.slice(0, 20) } : {}),
        createdAt: serverTimestamp(),
      })
    );
  }
  for (const { appt, isNew } of p.appointments ?? []) {
    const id = sanitizeId(appt.id, "appt");
    if (isNew) {
      ops.push((b) =>
        b.set(doc(db, "brokers", brokerId, "appointments", id), {
          brokerId,
          ownerUid: uid,
          kind: appt.kind,
          status: appt.status,
          title: appt.title.trim().slice(0, 200),
          leadId: appt.leadId ? sanitizeId(appt.leadId) : null,
          clientId: appt.clientId ? sanitizeId(appt.clientId) : null,
          listingId: appt.listingId ? sanitizeId(appt.listingId) : null,
          startsAt: appt.startsAt.slice(0, 64),
          endsAt: appt.endsAt.slice(0, 64),
          location: appt.location.slice(0, 240),
          notes: appt.notes.slice(0, 2000),
          reminderMinutes: appt.reminderMinutes ?? null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      ops.push((b) =>
        b.update(doc(db, "brokers", brokerId, "appointments", id), {
          kind: appt.kind,
          status: appt.status,
          title: appt.title.trim().slice(0, 200),
          leadId: appt.leadId ? sanitizeId(appt.leadId) : null,
          clientId: appt.clientId ? sanitizeId(appt.clientId) : null,
          listingId: appt.listingId ? sanitizeId(appt.listingId) : null,
          startsAt: appt.startsAt.slice(0, 64),
          endsAt: appt.endsAt.slice(0, 64),
          location: appt.location.slice(0, 240),
          notes: appt.notes.slice(0, 2000),
          reminderMinutes: appt.reminderMinutes ?? null,
          updatedAt: serverTimestamp(),
        })
      );
    }
  }
  for (const f of p.newFollowups ?? []) {
    const id = sanitizeId(f.id, "fu");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "followups", id), {
        brokerId,
        ownerUid: uid,
        leadId: sanitizeId(f.leadId),
        clientId: sanitizeId(f.clientId),
        conversationId: f.conversationId ? sanitizeId(f.conversationId) : null,
        appointmentId: f.appointmentId ? sanitizeId(f.appointmentId) : null,
        listingId: f.listingId ? sanitizeId(f.listingId) : null,
        kind: f.kind,
        status: f.status,
        dueAt: f.dueAt.slice(0, 64),
        sentAt: f.sentAt ?? null,
        language: f.language,
        body: f.body.slice(0, 2000),
        dedupeKey: f.dedupeKey.slice(0, 200),
        reason: f.reason.slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }
  for (const f of p.updatedFollowups ?? []) {
    const id = sanitizeId(f.id, "fu");
    ops.push((b) =>
      b.update(doc(db, "brokers", brokerId, "followups", id), {
        status: f.status,
        dueAt: f.dueAt.slice(0, 64),
        sentAt: f.sentAt ?? null,
        reason: f.reason.slice(0, 400),
        updatedAt: serverTimestamp(),
      })
    );
  }
  if (p.settingsUpdate) {
    const st = p.settingsUpdate;
    ops.push((b) =>
      b.update(doc(db, "brokers", brokerId), {
        businessName: st.profile.businessName.slice(0, 140),
        ownerName: st.profile.ownerName.slice(0, 120),
        city: st.profile.city.slice(0, 80),
        phone: st.profile.phone.slice(0, 32),
        plan: st.plan,
        workingHours: st.workingHours,
        caps: st.caps,
        takeover: st.takeover,
        updatedAt: serverTimestamp(),
      })
    );
  }
  for (const a of p.newAuditEvents ?? []) {
    const id = sanitizeId(a.id, "audit");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "auditEvents", id), {
        brokerId,
        ownerUid: uid,
        actor: a.actor,
        action: a.action.slice(0, 80),
        entityType: a.entityType.slice(0, 80),
        entityId: sanitizeId(a.entityId, "ent"),
        leadId: a.leadId ? sanitizeId(a.leadId) : null,
        summary: a.summary.slice(0, 600),
        details: a.details ?? {},
        createdAt: serverTimestamp(),
      })
    );
  }
  for (const u of p.newUsageEvents ?? []) {
    const id = sanitizeId(u.id, "use");
    ops.push((b) =>
      b.set(doc(db, "brokers", brokerId, "usageEvents", id), {
        brokerId,
        ownerUid: uid,
        kind: u.kind.slice(0, 64),
        quantity: Math.max(0, Math.round(u.quantity)),
        tokens: Math.max(0, Math.round(u.tokens)),
        costInr: Math.max(0, Number(u.costInr)),
        leadId: u.leadId ? sanitizeId(u.leadId) : null,
        conversationId: u.conversationId ? sanitizeId(u.conversationId) : null,
        note: u.note.slice(0, 300),
        createdAt: serverTimestamp(),
      })
    );
  }
  for (const { esc, isNew } of p.escalations ?? []) {
    const id = sanitizeId(esc.id, "esc");
    if (isNew) {
      ops.push((b) =>
        b.set(doc(db, "brokers", brokerId, "escalations", id), {
          brokerId,
          ownerUid: uid,
          leadId: sanitizeId(esc.leadId),
          conversationId: esc.conversationId ? sanitizeId(esc.conversationId) : null,
          trigger: esc.trigger.slice(0, 64),
          reason: esc.reason.slice(0, 400),
          priority: esc.priority,
          status: esc.status,
          slaMinutes: Math.max(1, Math.min(1440, Math.round(esc.slaMinutes))),
          resolvedAt: esc.resolvedAt ?? null,
          createdAt: serverTimestamp(),
        })
      );
    } else {
      ops.push((b) =>
        b.update(doc(db, "brokers", brokerId, "escalations", id), {
          status: esc.status,
          resolvedAt: esc.resolvedAt ?? null,
        })
      );
    }
  }

  if (ops.length === 0) return;
  try {
    await commitBatchOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `brokers/${brokerId}`);
  }
}
