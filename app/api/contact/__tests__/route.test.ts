import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  rateLimitOk: true,
  user: null as { id: string } | null,
  inserted: [] as Record<string, unknown>[],
  insertError: null as { message: string } | null,
}));

vi.mock("@/lib/ratelimit", () => ({ consumeRateLimit: async () => state.rateLimitOk }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      insert: (row: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            if (state.insertError) return { data: null, error: state.insertError };
            state.inserted.push(row);
            return { data: { id: "3f2a9c1e-0000-4000-8000-000000000000" }, error: null };
          },
        }),
      }),
    }),
  }),
}));

import { POST } from "@/app/api/contact/route";

const valid = () => ({
  name: "Ada Lovelace",
  email: "ada@studio.com",
  company: "Analytical Studio",
  topic: "sales",
  message: "We'd like a walkthrough for a team of twelve architects.",
  startedAt: Date.now() - 20_000,
});

function send(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new NextRequest("http://localhost/api/contact", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1", "user-agent": "vitest", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  state.rateLimitOk = true;
  state.user = null;
  state.inserted = [];
  state.insertError = null;
  delete process.env.TURNSTILE_SECRET_KEY;
  delete process.env.CONTACT_WEBHOOK_URL;
});

describe("POST /api/contact", () => {
  it("stores a valid message and returns a short reference", async () => {
    const res = await send(valid());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, ref: "3F2A9C1E" });
    expect(state.inserted[0]).toMatchObject({ name: "Ada Lovelace", email: "ada@studio.com", topic: "sales", user_id: null, user_agent: "vitest" });
  });

  it("never stores the IP address — only a salted hash", async () => {
    await send(valid());
    const row = state.inserted[0];
    expect(JSON.stringify(row)).not.toContain("203.0.113.9");
    expect(row.ip_hash).toMatch(/^[0-9a-f]{32}$/);
  });

  it("links the message to the sender's account when signed in", async () => {
    state.user = { id: "u-42" };
    await send(valid());
    expect(state.inserted[0].user_id).toBe("u-42");
  });

  it("names the invalid fields", async () => {
    const res = await send({ ...valid(), email: "nope", message: "short" });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid_request");
    expect(body.fields).toEqual(expect.arrayContaining(["email", "message"]));
    expect(state.inserted).toHaveLength(0);
  });

  it("refuses an unknown topic", async () => {
    expect((await send({ ...valid(), topic: "hacking" })).status).toBe(400);
  });

  it("answers a bot like a person but stores nothing (honeypot, instant submit)", async () => {
    for (const body of [{ ...valid(), website: "http://spam.example" }, { ...valid(), startedAt: Date.now() }]) {
      const res = await send(body);
      expect(res.status).toBe(201);
      expect((await res.json()).ok).toBe(true);
    }
    expect(state.inserted).toHaveLength(0);
  });

  it("429 when rate limited", async () => {
    state.rateLimitOk = false;
    expect((await send(valid())).status).toBe(429);
  });

  it("requires the bot check when one is configured", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const res = await send(valid());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("verification_failed");
  });

  it("503 without leaking the database error", async () => {
    state.insertError = { message: 'relation "contact_messages" does not exist' };
    const res = await send(valid());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
  });
});
