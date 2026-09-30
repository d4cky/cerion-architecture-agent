import Link from "next/link";
import { CerionMark } from "@/components/brand/CerionMark";
import { AuthVisual } from "@/components/auth/AuthVisual";

/**
 * The frame every auth screen shares, in the same "stage" language as the landing page: dark
 * surface, pixel-grid wordmark, small-radius tiles. Form on the left; on large screens a render
 * reconstructs itself on the right (the product's own loading language), so signing up feels like
 * a continuation of the site rather than a different app.
 */
export function AuthShell({
  children,
  tab,
}: {
  children: React.ReactNode;
  /** Which entry tab is active; omitted on flows that aren't log in / sign up (reset, MFA). */
  tab?: "login" | "signup";
}) {
  return (
    <div className="stage-surface min-h-[100svh] bg-cerion-stage text-cerion-paper">
      <div className="mx-auto grid min-h-[100svh] w-full max-w-[1400px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <main className="flex flex-col px-5 pb-8 pt-5 sm:px-10 lg:px-14">
          <header className="flex items-center justify-between">
            <Link href="/?view=site" className="group flex items-center gap-2.5" aria-label="Cerion — home">
              <CerionMark size={30} tone="dark" />
              <span className="font-display text-xl leading-none tracking-tight">Cerion</span>
            </Link>
            {tab && (
              <nav aria-label="Account" className="flex rounded-md border border-white/10 p-0.5 text-sm">
                <Link
                  href="/login"
                  aria-current={tab === "login" ? "page" : undefined}
                  className={`rounded-[5px] px-3 py-1.5 transition-colors ${tab === "login" ? "bg-white/10 text-cerion-paper" : "text-white/55 hover:text-cerion-paper"}`}
                >
                  Log in
                </Link>
                <Link
                  href="/signup"
                  aria-current={tab === "signup" ? "page" : undefined}
                  className={`rounded-[5px] px-3 py-1.5 transition-colors ${tab === "signup" ? "bg-white/10 text-cerion-paper" : "text-white/55 hover:text-cerion-paper"}`}
                >
                  Sign up
                </Link>
              </nav>
            )}
          </header>

          <div className="flex flex-1 items-center py-10">
            <div className="w-full max-w-[400px]">{children}</div>
          </div>

          <footer className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/40">
            <Link href="/terms" className="hover:text-white/70">Terms</Link>
            <Link href="/privacy" className="hover:text-white/70">Privacy</Link>
            <span className="ml-auto">© {new Date().getFullYear()} Cerion</span>
          </footer>
        </main>

        <aside className="relative hidden overflow-hidden border-l border-white/[0.06] lg:block">
          <AuthVisual />
        </aside>
      </div>
    </div>
  );
}
