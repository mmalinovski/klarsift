import crypto from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "klarsift_session";
export const ORG_COOKIE_NAME = "klarsift_org";
const LEGACY_SESSION_COOKIE_NAME = "vexline_session";
const LEGACY_ORG_COOKIE_NAME = "vexline_org";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function canManageOrg(role: "owner" | "admin" | "member"): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Defense-in-depth CSRF Origin check for cookie-authenticated mutating Cloud API routes.
 */
export function assertSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser / same-origin fetch without Origin header
  try {
    const reqUrl = new URL(request.url);
    const originUrl = new URL(origin);
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const expectedHost = (forwardedHost || request.headers.get("host") || reqUrl.host).toLowerCase();
    return originUrl.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

export interface CloudUser {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

export interface CloudOrg {
  id: string;
  name: string;
  slug: string;
  plan: "free" | "starter_beta" | "starter" | "growth" | "enterprise";
  max_projects: number;
  slack_webhook_url: string | null;
  alert_emails: string[];
  trust_portal_enabled: boolean;
  trust_portal_headline: string | null;
  created_at: string;
}

export interface CloudSessionContext {
  user: CloudUser;
  org: CloudOrg;
  role: "owner" | "admin" | "member";
  orgs: Array<{ org: CloudOrg; role: "owner" | "admin" | "member" }>;
}

export function getCloudSupabase(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error("Cloud Vault requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  }
  return { url, key };
}

export function cloudHeaders(
  serviceKey: string,
  extra?: Record<string, string>
): Record<string, string> {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

export async function supaJson<T>(
  pathWithQuery: string,
  init?: RequestInit & { extraHeaders?: Record<string, string> }
): Promise<T> {
  const supa = getCloudSupabase();
  const res = await fetch(`${supa.url}/rest/v1/${pathWithQuery}`, {
    ...init,
    headers: {
      ...cloudHeaders(supa.key, init?.extraHeaders),
      ...(init?.headers as Record<string, string> | undefined),
    },
    cache: "no-store",
    signal: init?.signal ?? AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Supabase REST ${res.status}: ${text.slice(0, 260)}`);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  const expected = Buffer.from(hexHash, "hex");
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function generateSessionToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(32).toString("hex");
  return { raw, hash: sha256Hex(raw) };
}

export function generateApiKeyToken(): { raw: string; prefix: string; hash: string } {
  const raw = `ks_live_${crypto.randomBytes(24).toString("hex")}`;
  return { raw, prefix: raw.slice(0, 16), hash: sha256Hex(raw) };
}

export function generateInviteToken(): { raw: string; hash: string } {
  const raw = `ksi_${crypto.randomBytes(20).toString("hex")}`;
  return { raw, hash: sha256Hex(raw) };
}

export function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base || "team"}-${suffix}`;
}

/**
 * Strict SSRF guard for Slack Incoming Webhooks.
 */
export function isValidSlackWebhookUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (host !== "hooks.slack.com" && host !== "hooks.slack-gov.com") return false;
    return u.pathname.startsWith("/services/") && u.pathname.length > 20;
  } catch {
    return false;
  }
}

export async function createSessionForUser(userId: string): Promise<{
  token: string;
  expiresAt: string;
}> {
  const { raw, hash } = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await supaJson("vexline_sessions", {
    method: "POST",
    extraHeaders: { Prefer: "return=minimal" },
    body: JSON.stringify({
      user_id: userId,
      token_hash: hash,
      expires_at: expiresAt,
    }),
  });
  return { token: raw, expiresAt };
}

export async function setSessionCookie(token: string, expiresAt: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function setActiveOrgCookie(orgId: string): Promise<void> {
  const store = await cookies();
  store.set(ORG_COOKIE_NAME, orgId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  const raw =
    store.get(SESSION_COOKIE_NAME)?.value || store.get(LEGACY_SESSION_COOKIE_NAME)?.value;
  if (raw) {
    const hash = sha256Hex(raw);
    await supaJson(`vexline_sessions?token_hash=eq.${encodeURIComponent(hash)}`, {
      method: "DELETE",
    }).catch(() => {});
  }
  for (const name of [
    SESSION_COOKIE_NAME,
    ORG_COOKIE_NAME,
    LEGACY_SESSION_COOKIE_NAME,
    LEGACY_ORG_COOKIE_NAME,
  ]) {
    store.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
  }
}

export async function getSessionContext(): Promise<CloudSessionContext | null> {
  try {
    const store = await cookies();
    const raw =
      store.get(SESSION_COOKIE_NAME)?.value || store.get(LEGACY_SESSION_COOKIE_NAME)?.value;
    if (!raw || raw.length < 32) return null;

    const hash = sha256Hex(raw);
    const sessions = await supaJson<Array<{ user_id: string; expires_at: string }>>(
      `vexline_sessions?token_hash=eq.${encodeURIComponent(hash)}&select=user_id,expires_at&limit=1`
    );
    const session = sessions[0];
    if (!session || new Date(session.expires_at).getTime() <= Date.now()) {
      return null;
    }

    const users = await supaJson<CloudUser[]>(
      `vexline_users?id=eq.${encodeURIComponent(session.user_id)}&select=id,email,name,created_at&limit=1`
    );
    const user = users[0];
    if (!user) return null;

    const memberships = await supaJson<
      Array<{ org_id: string; role: "owner" | "admin" | "member" }>
    >(
      `vexline_org_members?user_id=eq.${encodeURIComponent(user.id)}&select=org_id,role&order=created_at.asc`
    );
    if (memberships.length === 0) return null;

    const orgIds = memberships.map((m) => m.org_id);
    const orgs = await supaJson<CloudOrg[]>(
      `vexline_orgs?id=in.(${orgIds.map(encodeURIComponent).join(",")})&select=*`
    );
    const orgMap = new Map(orgs.map((o) => [o.id, o]));
    const resolved = memberships
      .map((m) => {
        const org = orgMap.get(m.org_id);
        return org ? { org, role: m.role } : null;
      })
      .filter((x): x is { org: CloudOrg; role: "owner" | "admin" | "member" } => Boolean(x));

    if (resolved.length === 0) return null;
    const preferredOrgId =
      store.get(ORG_COOKIE_NAME)?.value || store.get(LEGACY_ORG_COOKIE_NAME)?.value;
    const active =
      (preferredOrgId ? resolved.find((r) => r.org.id === preferredOrgId) : null) || resolved[0];

    return {
      user,
      org: active.org,
      role: active.role,
      orgs: resolved,
    };
  } catch {
    return null;
  }
}

export async function authenticateApiKey(
  authorizationHeader: string | null
): Promise<{ org: CloudOrg; keyId: string } | null> {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^Bearer\s+((?:ks|vx)_live_[a-f0-9]{32,128})$/i);
  if (!match) return null;
  const rawKey = match[1];
  const hash = sha256Hex(rawKey);

  const keys = await supaJson<
    Array<{ id: string; org_id: string; revoked_at: string | null }>
  >(
    `vexline_api_keys?key_hash=eq.${encodeURIComponent(hash)}&select=id,org_id,revoked_at&limit=1`
  );
  const keyRow = keys[0];
  if (!keyRow || keyRow.revoked_at) return null;

  const orgs = await supaJson<CloudOrg[]>(
    `vexline_orgs?id=eq.${encodeURIComponent(keyRow.org_id)}&select=*&limit=1`
  );
  const org = orgs[0];
  if (!org) return null;

  // Best-effort last_used_at stamp
  void supaJson(`vexline_api_keys?id=eq.${encodeURIComponent(keyRow.id)}`, {
    method: "PATCH",
    extraHeaders: { Prefer: "return=minimal" },
    body: JSON.stringify({ last_used_at: new Date().toISOString() }),
  }).catch(() => {});

  return { org, keyId: keyRow.id };
}
