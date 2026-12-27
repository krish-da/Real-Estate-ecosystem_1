import type { NextRequest } from "next/server";
import firebaseConfig from "../../../firebase-applet-config.json";

export interface VerifiedFirebaseUser {
  uid: string;
  emailVerified: boolean;
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseUser | null> {
  const trimmed = idToken.trim();
  if (!trimmed || !firebaseConfig?.apiKey) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: trimmed }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      users?: { localId?: string; emailVerified?: boolean }[];
    } | null;
    const u = data?.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: u.localId,
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

export async function authenticateAgentRequest(req: NextRequest): Promise<{
  authorized: boolean;
  mode?: "secret" | "firebase";
  uid?: string;
}> {
  const secret = process.env.AGENT_API_SECRET?.trim();
  const sentSecret = req.headers.get("x-agent-secret")?.trim();
  if (secret && sentSecret && sentSecret === secret) {
    return { authorized: true, mode: "secret" };
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (match?.[1]) {
    const user = await verifyFirebaseIdToken(match[1]);
    if (user?.uid && user.emailVerified) {
      return { authorized: true, mode: "firebase", uid: user.uid };
    }
  }

  return { authorized: false };
}

export async function isAuthorizedAgentRequest(req: NextRequest): Promise<boolean> {
  const result = await authenticateAgentRequest(req);
  return result.authorized;
}
