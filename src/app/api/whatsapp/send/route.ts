import { NextRequest, NextResponse } from "next/server";
import { sendWhatsAppText, whatsappConfigured } from "@/lib/whatsapp/client";
import { verifyFirebaseIdToken } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const user = await verifyFirebaseIdToken(token);
  if (!user || !user.emailVerified) {
    return NextResponse.json(
      { error: "Valid verified Firebase sign-in session required to send WhatsApp messages" },
      { status: 401 }
    );
  }

  const payload = (await req.json().catch(() => null)) as {
    to?: unknown;
    body?: unknown;
  } | null;
  const to = typeof payload?.to === "string" ? payload.to.trim() : "";
  const body = typeof payload?.body === "string" ? payload.body.trim() : "";
  if (!to || !body) {
    return NextResponse.json({ error: "to and body required" }, { status: 400 });
  }

  if (!whatsappConfigured()) {
    return NextResponse.json({
      simulated: true,
      note: "WhatsApp Cloud API credentials are not configured on the server — recorded locally.",
    });
  }

  const result = await sendWhatsAppText(to, body);
  return NextResponse.json(result, {
    status: result.error && !result.simulated ? 502 : 200,
  });
}
