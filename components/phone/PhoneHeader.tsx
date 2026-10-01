import { CerionMark } from "@/components/brand/CerionMark";

/** The phone pages' header: the mark and, on the landing, a jump to pricing. No sign-in on phones. */
export function PhoneHeader({ pricing = false }: { pricing?: boolean }) {
  return (
    <header className="flex items-center justify-between px-5 py-4">
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- plain anchors keep the phone pages free of router JS */}
      <a href="/" className="flex items-center gap-2.5" aria-label="Cerion — home">
        <CerionMark size={28} tone="dark" />
        <span className="font-display text-lg leading-none tracking-tight">Cerion</span>
      </a>
      {pricing && (
        <a href="#pricing" className="rounded-md px-3 py-2 text-sm text-white/70">
          Pricing
        </a>
      )}
    </header>
  );
}
