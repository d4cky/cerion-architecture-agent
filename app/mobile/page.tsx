import type { Metadata } from "next";
import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";
import { PhoneHeader } from "@/components/phone/PhoneHeader";
import { DeviceNotice } from "@/components/phone/DeviceNotice";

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
  const action = joining ? "join" : from.startsWith("/login") ? "sign in" : "open your studio";

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      <div className="stage-surface flex min-h-[100svh] flex-col bg-cerion-stage text-cerion-paper">
        <PhoneHeader />
        <main className="flex-1 px-5 pb-10 pt-6">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            {joining ? "Join from a tablet or computer" : "Open Cerion on a tablet or computer"}
          </h1>
          {!joining && (
            <p className="mt-3 text-sm leading-relaxed text-white/60">
              Just confirmed your email on this phone? You&apos;re all set. Sign in from your computer or tablet.
            </p>
          )}
          <DeviceNotice action={action} className="mt-6" />
          <p className="mt-8 text-sm text-white/55">
            Got a review link from your architect? It opens fine on a phone.{" "}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- plain anchors keep the phone pages free of router JS */}
            <a href="/" className="text-cerion-accent">
              Back to the site
            </a>
          </p>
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
