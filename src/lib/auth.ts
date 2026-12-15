import crypto from "crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "strideyear_sessions";
const MAX_GROUPS_IN_COOKIE = 30;
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 days

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (process.env.NODE_ENV === "production") {
    console.warn(
      "[StrideYear] SESSION_SECRET is not set or too short. Set a 32+ char SESSION_SECRET env var in production."
    );
  }
  return "strideyear-fallback-dev-secret-do-not-use-in-prod";
}

export function hashPasscode(passcode: string): string {
  const normalized = passcode.trim();
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(normalized, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPasscode(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(passcode.trim(), salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface SessionPayload {
  g: string[];
}

function signPayload(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken(token: string | undefined): string[] {
  if (!token) return [];
  const parts = token.split(".");
  if (parts.length !== 2) return [];
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return [];
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    return Array.isArray(parsed.g) ? parsed.g.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export async function getUnlockedGroupIds(): Promise<string[]> {
  const store = await cookies();
  return verifyToken(store.get(COOKIE_NAME)?.value);
}

export async function isGroupUnlocked(groupId: string): Promise<boolean> {
  const ids = await getUnlockedGroupIds();
  return ids.includes(groupId);
}

export async function grantGroupAccess(groupId: string): Promise<void> {
  const existing = await getUnlockedGroupIds();
  const next = [groupId, ...existing.filter((id) => id !== groupId)].slice(
    0,
    MAX_GROUPS_IN_COOKIE
  );
  const store = await cookies();
  store.set(COOKIE_NAME, signPayload({ g: next }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

export async function revokeGroupAccess(groupId: string): Promise<void> {
  const existing = await getUnlockedGroupIds();
  const next = existing.filter((id) => id !== groupId);
  const store = await cookies();
  store.set(COOKIE_NAME, signPayload({ g: next }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

export function slugifyGroupName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
}
