import { NextRequest, NextResponse } from "next/server";
import { authenticateAgentRequest } from "@/lib/firebase/server-auth";
import {
  extractDocumentTextWithGemini,
  geminiConfigured,
} from "@/lib/llm/gemini";

export const runtime = "nodejs";

const MAX_BYTES = 6 * 1024 * 1024; // 6 MB

export async function POST(req: NextRequest) {
  const auth = await authenticateAgentRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") ?? "";
  let fileName = "project-document";
  let mimeType = "application/pdf";
  let buffer: Buffer;

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!file || !(file instanceof File)) {
        return NextResponse.json({ error: "Missing uploaded file." }, { status: 400 });
      }
      if (file.size > MAX_BYTES) {
        return NextResponse.json(
          { error: "File exceeds 6 MB limit. Please upload a smaller project file." },
          { status: 413 }
        );
      }
      fileName = file.name || fileName;
      mimeType = file.type || mimeType;
      buffer = Buffer.from(await file.arrayBuffer());
    } else {
      const body = await req.json().catch(() => null);
      const base64 = typeof body?.base64Data === "string" ? body.base64Data : "";
      fileName = typeof body?.fileName === "string" ? body.fileName : fileName;
      mimeType = typeof body?.mimeType === "string" ? body.mimeType : mimeType;
      if (!base64) {
        return NextResponse.json({ error: "Missing file payload." }, { status: 400 });
      }
      buffer = Buffer.from(base64, "base64");
      if (buffer.byteLength > MAX_BYTES) {
        return NextResponse.json(
          { error: "File exceeds 6 MB limit." },
          { status: 413 }
        );
      }
    }

    const isPlainText =
      mimeType.startsWith("text/") ||
      /\.(txt|md|csv|json|yaml|yml)$/i.test(fileName);

    if (isPlainText) {
      const text = buffer.toString("utf8").trim().slice(0, 25000);
      if (text.length < 10) {
        return NextResponse.json(
          { error: "Uploaded text file is too short (minimum 10 characters)." },
          { status: 400 }
        );
      }
      return NextResponse.json({
        text,
        suggestedProjectName: fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim(),
        method: "utf8",
      });
    }

    if (!geminiConfigured()) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is required to extract text from PDF project files." },
        { status: 503 }
      );
    }

    const extracted = await extractDocumentTextWithGemini({
      base64Data: buffer.toString("base64"),
      mimeType: mimeType || "application/pdf",
      fileName,
    });

    if (!extracted.text || extracted.text.length < 10) {
      return NextResponse.json(
        { error: "Could not extract readable project details from this file." },
        { status: 422 }
      );
    }

    return NextResponse.json({
      text: extracted.text.slice(0, 25000),
      suggestedProjectName:
        extracted.suggestedProjectName ||
        fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim(),
      method: extracted.model,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `File extraction failed: ${msg}` },
      { status: 502 }
    );
  }
}
