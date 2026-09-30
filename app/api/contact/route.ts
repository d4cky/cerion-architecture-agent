import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { contactMessageSchema } from "@/lib/validation";
import { consumeRateLimit } from "@/lib/ratelimit";
import { CONTACT_MIN_FILL_MS, CONTACT_TOPICS } from "@/lib/site/contact";

export const runtime = "nodejs";

const TEN_MINUTES = 10 * 60_000;

/** The first hop in X-Forwarded-For is the client (the platform's edge appends, never prepends). */
function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "unknown";
}

/** A salted hash, so repeat abuse can be spotted without ever storing an IP address. */
function hashIp(ip: string): string {
  const salt = process.env.CONTACT_IP_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "cerion-contact";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

async function verifyTurnstile(token: string | undefined, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    });
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch {
    return false;
  }
}

/** Optional ping to the team's chat. Never blocks or fails the submission. */
async function notify(m: { ref: string; topic: string; name: string; company?: string }) {
  const url = process.env.CONTACT_WEBHOOK_URL;
  if (!url) return;
  const topic = CONTACT_TOPICS.find((t) => t.id === m.topic)?.label ?? m.topic;
  const text = `New contact message ${m.ref} — ${topic} from ${m.name}${m.company ? ` (${m.company})` : ""}. Open the Hub inbox to reply.`;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(2500),
    });
  } catch (e) {
    console.error("[contact] webhook failed:", e instanceof Error ? e.message : e);
  }
}

const reference = (id: string) => id.replace(/-/g, "").slice(0, 8).toUpperCase();

/**
 * The public contact form. Stores the message in the service-role-only inbox (0032) that the Hub
 * reads. Bots are filtered without telling them: a filled honeypot or an instant submit gets the
 * same success answer as a person, and nothing is stored. No personal inbox is involved anywhere.
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req.headers);
  const ipHash = hashIp(ip);
  if (!(await consumeRateLimit(`contact:${ipHash}`, 5, TEN_MINUTES)) || !(await consumeRateLimit("contact:all", 200, TEN_MINUTES)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = contactMessageSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "")))].filter(Boolean);
    return NextResponse.json({ error: "invalid_request", fields }, { status: 400 });
  }
  const b = parsed.data;

  if (b.website || Date.now() - b.startedAt < CONTACT_MIN_FILL_MS) {
    return NextResponse.json({ ok: true, ref: reference(randomUUID()) }, { status: 201 });
  }
  if (!(await verifyTurnstile(b.turnstileToken, ip))) {
    return NextResponse.json({ error: "verification_failed" }, { status: 400 });
  }

  // Link the message to the sender's account when they're signed in, so support can find it.
  let userId: string | null = null;
  try {
    const { data } = await (await createClient()).auth.getUser();
    userId = data.user?.id ?? null;
  } catch {
    /* anonymous */
  }

  const { data, error } = await createServiceClient()
    .from("contact_messages")
    .insert({
      name: b.name,
      email: b.email,
      company: b.company ?? null,
      topic: b.topic,
      message: b.message,
      user_id: userId,
      ip_hash: ipHash,
      user_agent: req.headers.get("user-agent")?.slice(0, 400) ?? null,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[contact] insert failed:", error?.message);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  const ref = reference(data.id as string);
  await notify({ ref, topic: b.topic, name: b.name, company: b.company });
  return NextResponse.json({ ok: true, ref }, { status: 201 });
}
