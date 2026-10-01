import { SendLink } from "@/components/phone/SendLink";

/**
 * Why there's no sign-in here, and how to get to it: Cerion's studio needs a bigger screen, so
 * phones see this instead of the log-in and sign-up forms.
 */
export function DeviceNotice({ action, className = "" }: { action: string; className?: string }) {
  return (
    <div className={`rounded-xl border border-white/10 bg-white/[0.04] p-5 ${className}`}>
      <p className="font-display text-[11px] uppercase tracking-[0.18em] text-cerion-accent">Tablet &amp; computer</p>
      <p className="mt-2 text-base font-medium text-cerion-paper">Cerion runs on tablets and computers.</p>
      <p className="mt-1.5 text-sm leading-relaxed text-white/60">
        Painting masks, comparing renders and reviewing versions need a bigger screen, so signing in and signing up aren&apos;t
        available on phones. Open Cerion on a tablet or computer to {action}.
      </p>
      <div className="mt-4">
        <SendLink />
      </div>
    </div>
  );
}
