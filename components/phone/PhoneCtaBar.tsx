import { SendLink } from "@/components/phone/SendLink";
import type { AccessMode } from "@/lib/landing/launch";

const MESSAGE: Record<AccessMode, string> = {
  waitlist: "Join the waitlist on a tablet or computer.",
  open: "Sign up on a tablet or computer.",
  closed: "Cerion runs on tablets and computers.",
};

/**
 * The phone landing's one action, pinned to the bottom of the screen where a thumb rests: Cerion
 * isn't used on phones, so the next step is getting the link onto a bigger screen.
 */
export function PhoneCtaBar({ mode }: { mode: AccessMode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.08] bg-cerion-stage/90 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <p className="flex-1 text-[13px] leading-snug text-white/70">{MESSAGE[mode]}</p>
        <SendLink />
      </div>
    </div>
  );
}
