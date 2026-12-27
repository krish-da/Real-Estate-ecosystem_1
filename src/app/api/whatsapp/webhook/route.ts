import { NextRequest, NextResponse } from "next/server";
import { parseWebhookPayload } from "@/lib/whatsapp/parser";
import { verifyWebhookSignature, whatsappConfigured } from "@/lib/whatsapp/client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  if (
    p.get("hub.mode") === "subscribe" &&
    p.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN
  ) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Bad signature", { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: true });
  }
  const incoming = parseWebhookPayload(payload);

  if (!whatsappConfigured()) {
    return NextResponse.json({
      ok: true,
      mode: "webhook_not_configured",
      received: incoming.length,
    });
  }

  return NextResponse.json({
    ok: true,
    received: incoming.length,
    messages: incoming,
  });
}
