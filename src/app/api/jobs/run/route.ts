import { NextRequest, NextResponse } from "next/server";
import { whatsappConfigured } from "@/lib/whatsapp/client";

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { status: "not_configured", error: "CRON_SECRET not set — background cron disabled" },
      { status: 503 }
    );
  }
  const given =
    req.headers.get("authorization")?.replace(/^Bearer\s+/, "") ??
    req.headers.get("x-cron-secret") ??
    "";
  if (given !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    status: "ok",
    whatsappConfigured: whatsappConfigured(),
    at: new Date().toISOString(),
  });
}

export const GET = POST;
