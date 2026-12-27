/** WhatsApp Cloud API webhook payload parsing (pure, unit-tested).
 * Meta sends: entry[].changes[].value.{metadata.phone_number_id,
 * contacts[].profile.name, messages[].{from,id,type,text.body,timestamp}} */
export interface IncomingWhatsAppMessage {
  phoneNumberId: string; fromPhone: string; contactName: string;
  externalId: string; text: string; timestamp: string;
}
export function parseWebhookPayload(payload: unknown): IncomingWhatsAppMessage[] {
  const out: IncomingWhatsAppMessage[] = [];
  const entries = (payload as { entry?: unknown[] })?.entry ?? [];
  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] })?.changes ?? [];
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> })?.value ?? {};
      const metadata = (value.metadata ?? {}) as Record<string, unknown>;
      const contacts = (value.contacts ?? []) as Record<string, unknown>[];
      const nameByWaId = new Map(contacts.map(c => [String(c.wa_id ?? ""),
        String(((c.profile ?? {}) as Record<string, unknown>).name ?? "")]));
      const messages = (value.messages ?? []) as Record<string, unknown>[];
      for (const m of messages) {
        if (m.type !== "text") continue; // media/location handling is a later phase
        const text = String(((m.text ?? {}) as Record<string, unknown>).body ?? "").trim();
        if (!text) continue;
        out.push({
          phoneNumberId: String(metadata.phone_number_id ?? ""),
          fromPhone: String(m.from ?? "").replace(/\D/g, ""),
          contactName: nameByWaId.get(String(m.from ?? "")) ?? "",
          externalId: String(m.id ?? ""), text,
          timestamp: m.timestamp ? new Date(Number(m.timestamp) * 1000).toISOString() : new Date().toISOString(),
        });
      }
    }
  }
  return out;
}
/** Normalize Indian phone numbers for lead matching: keep last 10 digits. */
export const normalizePhone = (p: string) => p.replace(/\D/g, "").slice(-10);
