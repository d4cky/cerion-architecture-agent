import { BrandThinking } from "@/components/ui/BrandThinking";

// Branded route-transition loader for the authenticated app shell.
export default function AppLoading() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/cerion-logo-light.png" alt="" className="h-12 w-12 animate-pulse dark:hidden" aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/cerion-logo-dark.png" alt="" className="hidden h-12 w-12 animate-pulse dark:block" aria-hidden />
      <BrandThinking
        phrases={["Loading your studio", "Fetching projects", "Almost there"]}
        className="text-lg text-cerion-ink dark:text-neutral-100"
      />
    </div>
  );
}
