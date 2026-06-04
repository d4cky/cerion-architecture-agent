import { NextResponse } from "next/server";

// Trivial keep-alive endpoint hit by the Vercel daily cron.
// Prevents Supabase free-tier projects from pausing after 7 days of inactivity.
export async function GET() {
  return NextResponse.json({ ok: true, ts: Date.now() });
}
