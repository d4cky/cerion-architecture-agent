import type { Metadata } from "next";
import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";
import { PhoneHeader } from "@/components/phone/PhoneHeader";
import { SendLink } from "@/components/phone/SendLink";

export const metadata: Metadata = {
  title: "Open Cerion on a tablet or computer · Cerion",
  robots: { index: false },
};

/**
 * Where phones land instead of signing in, signing up or opening the studio (the middleware sends
 * them here; see lib/auth/routePolicy.ts). `from` says what they were trying to open.
 */
export default async function PhoneNoticePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from = "" } = await searchParams;
  const joining = from.startsWith("/signup");

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      <div className="stage-surface flex min-h-[100svh] flex-col bg-cerion-stage text-cerion-paper">
        <PhoneHeader />
        <main className="flex-1 px-5 pt-10">
          <h1 className="text-[2rem] font-semibold leading-tight tracking-tight">
            {joining ? "Join on a tablet or computer" : "Open Cerion on a tablet or computer"}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-white/60">
            {joining
              ? "Cerion needs a bigger screen, so sign-up isn't available on phones."
              : "Cerion needs a bigger screen. If you just confirmed your email, you're all set: sign in from your computer."}
          </p>
          <SendLink className="mt-7 w-full" />
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- plain anchors keep the phone pages free of router JS */}
          <a href="/" className="mt-6 inline-block text-sm text-white/55">
            ← Back to the site
          </a>
        </main>
        <footer className="flex gap-5 px-5 pb-6 text-xs text-white/40">
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
          <a href="/contact">Contact</a>
        </footer>
      </div>
    </>
  );
}
