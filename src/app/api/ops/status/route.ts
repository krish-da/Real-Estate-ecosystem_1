import { NextResponse } from "next/server";
import firebaseConfig from "../../../../../firebase-applet-config.json";
import { GEMINI_EMBEDDING_MODEL, GEMINI_TEXT_MODEL, geminiConfigured } from "@/lib/llm/gemini";

export async function GET() {
  const present = (k: string) => Boolean(process.env[k]?.trim());
  const firebaseReady = Boolean(
    firebaseConfig?.projectId && firebaseConfig?.firestoreDatabaseId
  );

  return NextResponse.json({
    firebase: firebaseReady,
    firebaseProjectId: firebaseConfig?.projectId ?? null,
    gemini: geminiConfigured(),
    geminiModels: geminiConfigured()
      ? `${GEMINI_TEXT_MODEL} + ${GEMINI_EMBEDDING_MODEL}`
      : null,
    whatsapp: present("WHATSAPP_ACCESS_TOKEN") && present("WHATSAPP_PHONE_NUMBER_ID"),
    whatsappWebhook: present("WHATSAPP_VERIFY_TOKEN") && present("WHATSAPP_APP_SECRET"),
    cron: present("CRON_SECRET"),
    note: "Presence only — secret values are never shown.",
  });
}
