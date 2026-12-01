// Server-side only: imported exclusively from server actions.
import { createHash } from "crypto";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "./supabase";

const WINDOW_SECONDS = 15 * 60;
/** Per account from one network, so a stranger elsewhere cannot lock a colleague out. */
const ACCOUNT_LIMIT = 8;
/** Per network, against trying many accounts. Generous because an office shares one address. */
const NETWORK_LIMIT = 60;

const hash = (v: string) => createHash("sha256").update(`ihs-login:${v}`).digest("hex");

// Second line of defence, per server process: covers the time before the database
// table exists and any database outage.
const local = new Map<string, { attempts: number; startedAt: number }>();

function takeLocal(key: string, limit: number) {
  const now = Date.now();
  if (local.size > 5000) local.clear();
  const entry = local.get(key);
  if (!entry || now - entry.startedAt > WINDOW_SECONDS * 1000) {
    local.set(key, { attempts: 1, startedAt: now });
    return true;
  }
  entry.attempts += 1;
  return entry.attempts <= limit;
}

async function take(key: string, limit: number): Promise<boolean> {
  const withinLocal = takeLocal(key, limit);
  const client = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (!client) return withinLocal;
  const { data, error } = await client.rpc("take_login_attempt", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: WINDOW_SECONDS,
  });
  if (error) {
    console.warn("[login] shared attempt counter unavailable, using the local one:", error.message);
    return withinLocal;
  }
  return withinLocal && data === true;
}

/** Counts this attempt before the password is checked. False means: refuse without checking. */
export async function allowLoginAttempt(account: string, network: string): Promise<boolean> {
  const [byAccount, byNetwork] = await Promise.all([
    take(hash(`account:${account}|${network}`), ACCOUNT_LIMIT),
    take(hash(`network:${network}`), NETWORK_LIMIT),
  ]);
  return byAccount && byNetwork;
}

/** A correct sign-in clears that person's earlier mistakes. */
export async function clearLoginAttempts(account: string, network: string): Promise<void> {
  const key = hash(`account:${account}|${network}`);
  local.delete(key);
  const client = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (!client) return;
  const { error } = await client.from("login_attempts").delete().eq("key", key);
  if (error) console.warn("[login] could not reset the attempt counter:", error.message);
}
