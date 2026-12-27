import crypto from "crypto";
/** WhatsApp Cloud API client — SERVER ONLY (access token never in browser).
 * Env: WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID (default sender),
 * WHATSAPP_VERIFY_TOKEN (webhook GET), WHATSAPP_APP_SECRET (signature),
 * WHATSAPP_API_VERSION (default v21.0). Without env, sends are simulated
 * and clearly reported as such — never claim a live send happened. */
function assertServer() {
  if (typeof window !== "undefined") throw new Error("lib/whatsapp/client is server-only");
}
export function whatsappConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}
export interface SendResult { simulated: boolean; externalId: string; error?: string; }
export async function sendWhatsAppText(toPhone: string, body: string,
  phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID ?? ""): Promise<SendResult> {
  assertServer();
  if (!whatsappConfigured() || !phoneNumberId)
    return { simulated: true, externalId: "", error: "WhatsApp env not configured — simulated send" };
  const version = process.env.WHATSAPP_API_VERSION || "v21.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual",
      to: toPhone.replace(/\D/g, ""), type: "text", text: { body } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { simulated: false, externalId: "",
    error: `WhatsApp API ${res.status}: ${JSON.stringify(data).slice(0, 300)}` };
  return { simulated: false, externalId: String(data.messages?.[0]?.id ?? "") };
}
/** Template message stub: required outside the 24h customer-service window.
 * Templates must be created/approved in Meta Business Manager first;
 * follow-up worker (Phase 7) will call this with approved template names. */
export async function sendWhatsAppTemplate(toPhone: string, templateName: string,
  languageCode = "en", phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID ?? ""): Promise<SendResult> {
  assertServer();
  if (!whatsappConfigured() || !phoneNumberId)
    return { simulated: true, externalId: "", error: "WhatsApp env not configured — simulated template send" };
  const version = process.env.WHATSAPP_API_VERSION || "v21.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` },
    body: JSON.stringify({ messaging_product: "whatsapp", to: toPhone.replace(/\D/g, ""),
      type: "template", template: { name: templateName, language: { code: languageCode } } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { simulated: false, externalId: "",
    error: `WhatsApp API ${res.status}: ${JSON.stringify(data).slice(0, 300)}` };
  return { simulated: false, externalId: String(data.messages?.[0]?.id ?? "") };
}
/** Verify Meta webhook signature: X-Hub-Signature-256 = sha256=HMAC(appSecret, rawBody).
 * Returns true when no app secret is configured (dev/demo) — set
 * WHATSAPP_APP_SECRET in production so this actually verifies. */
export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  assertServer();
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return true;
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = signatureHeader.slice("sha256=".length);
  return given.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
