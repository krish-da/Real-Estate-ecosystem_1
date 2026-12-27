# Firestore Security Specification (Phase 0 TDD)

## Data Invariants
1. **Strict Tenant Isolation**: Every document in `/brokers/{brokerId}` and its subcollections (`listings`, `knowledgeDocs`, `knowledgeChunks`, `clients`, `leads`, `requirements`, `activities`, `tasks`, `appointments`, `conversations`, `messages`, `agentRuns`, `followups`, `reports`, `escalations`, `auditEvents`, `usageEvents`) MUST have `brokerId == request.auth.uid` and `ownerUid == request.auth.uid`, and the parent `/brokers/{brokerId}` document MUST exist with `ownerUid == request.auth.uid`.
2. **Verified Email Mandate**: All authenticated reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `ownerUid`, `brokerId`, and `createdAt` are immutable after creation. All server timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
4. **No Shadow Fields**: Every `create` validates exact required and allowed keys (`hasAll` + `hasOnly`), and every `update` validates `affectedKeys().hasOnly(...)` inside explicit action branches.
5. **Path Variable Hardening**: Every single-document target path ID must satisfy `id is string && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\-]+$')`.
6. **PII Isolation**: Private user records (`/users/{userId}`) and broker-owned client/listing owner PII are readable and writable strictly by the owning authenticated user (`request.auth.uid`).

## Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Listing Read**: `get(/brokers/brokerA/listings/lst1)` with `auth = null`.
2. **Cross-Tenant Listing Read**: `get(/brokers/brokerB/listings/lst1)` authenticated as `brokerA`.
3. **Cross-Tenant List Scraping**: `list(/brokers/brokerB/clients)` authenticated as `brokerA`.
4. **Identity Spoofing on Create**: `create(/brokers/brokerA/listings/lst1)` with `{ ownerUid: "brokerB", brokerId: "brokerA", ... }`.
5. **Unverified Email Write**: `create(/brokers/brokerA/listings/lst1)` with `auth.token.email_verified = false`.
6. **Shadow Field Injection**: `create(/brokers/brokerA/listings/lst1)` with extra field `{ isAdmin: true }`.
7. **Orphaned Subcollection Write**: `create(/brokers/newId/listings/lst1)` when parent `/brokers/newId` does not exist.
8. **ID Poisoning**: `create(/brokers/brokerA/listings/${"a".repeat(300)})` exceeding 128 char ID limit.
9. **Client Timestamp Forgery**: `create(/brokers/brokerA/listings/lst1)` with `createdAt = "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Immutable Owner Mutation**: `update(/brokers/brokerA/listings/lst1)` attempting to change `ownerUid` or `createdAt`.
11. **Terminal State Bypass**: `update(/brokers/brokerA/followups/fu1)` after status reached `"sent"` or `"cancelled"`.
12. **Unbounded Array Exhaustion**: `create(/brokers/brokerA/knowledgeChunks/ch1)` with `embedding.size() > 4096` or `requirements` with `areas.size() > 30`.
