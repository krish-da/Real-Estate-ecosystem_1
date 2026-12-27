/** Agent registry. Each agent lives in its own file. Matcher (3), booking (4), responder/qualifier/orchestrator (5) are real; followup/manager real since Phase 7. */
export * as responder from "./responder-agent";
export * as qualifier from "./qualifier-agent";
export * as matcher from "./matcher-agent";
export * as booking from "./booking-agent";
export * as followup from "./followup-agent";
export * as manager from "./manager-agent";
export * as orchestrator from "./orchestrator";
