"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CerionMark } from "@/components/brand/CerionMark";

const LINKS = [
  { href: "#product", label: "Product" },
  { href: "#features", label: "Features" },
  { href: "#tech", label: "How it works" },
  { href: "#try", label: "Try it" },
  { href: "#pricing", label: "Pricing" },
];

/**
 * Whether this browser holds a Supabase session cookie. Only decides which buttons to show, so a
 * cookie check is enough — pulling in the Supabase client here would add ~50 kB to the landing page
 * for one boolean. (sb-<ref>-auth-token, possibly chunked as .0/.1; the middleware is what actually
 * enforces anything.)
 */
export function useSignedInHint(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads a browser-only value once
    setSignedIn(/(?:^|;\s*)sb-[^=]+-auth-token(?:\.0)?=/.test(document.cookie));
  }, []);
  return signedIn;
}

/**
 * Minimal chrome: the mark, the section anchors, and the way in. Signed-in visitors are normally sent
 * straight to the studio by the middleware; if they came to the site on purpose (/?view=site) the
 * nav offers "Open studio" instead of asking them to log in again.
 */
export function SiteNav({ signupLabel }: { signupLabel: string }) {
  const [scrolled, setScrolled] = useState(false);
  const signedIn = useSignedInHint();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300 ${
        scrolled ? "border-b border-white/[0.06] bg-cerion-stage/75 backdrop-blur-xl" : "border-b border-transparent"
      }`}
    >
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1400px] items-center justify-between px-5 sm:px-8">
        <Link href="/?view=site" className="flex items-center gap-2.5 text-cerion-paper" aria-label="Cerion — home">
          <CerionMark size={28} tone="dark" />
          <span className="font-display text-lg leading-none">Cerion</span>
        </Link>
        <ul className="hidden items-center gap-8 text-sm text-white/60 md:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="transition-colors hover:text-cerion-paper">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          {signedIn ? (
            <Link href="/dashboard" className="inline-flex h-9 items-center rounded-md bg-cerion-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark">
              Open studio
            </Link>
          ) : (
            <>
              <Link href="/login" className="inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-white/75 transition-colors hover:text-cerion-paper">
                Log in
              </Link>
              <Link href="/signup" className="inline-flex h-9 items-center rounded-md bg-cerion-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark">
                {signupLabel}
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
