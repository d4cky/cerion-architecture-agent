import { CerionMark } from "@/components/brand/CerionMark";

/** The phone pages' header: just the mark. No navigation and no sign-in on phones. */
export function PhoneHeader() {
  return (
    <header className="px-5 py-4">
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- plain anchors keep the phone pages free of router JS */}
      <a href="/" className="inline-flex items-center gap-2.5" aria-label="Cerion — home">
        <CerionMark size={28} tone="dark" />
        <span className="font-display text-lg leading-none tracking-tight">Cerion</span>
      </a>
    </header>
  );
}
