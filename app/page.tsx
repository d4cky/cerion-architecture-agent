import type { Metadata } from "next";
import { LandingLoader } from "@/components/landing/LandingLoader";
import { SiteNav } from "@/components/landing/SiteNav";
import { Hero } from "@/components/landing/Hero";
import { Showcase } from "@/components/landing/Showcase";
import { TryStudio } from "@/components/landing/TryStudio";
import { StatsBand } from "@/components/landing/StatsBand";
import { Features } from "@/components/landing/Features";
import { UnderTheHood } from "@/components/landing/UnderTheHood";
import { FinalCta, Pricing, Workflows } from "@/components/landing/Sections";
import { SiteFooter } from "@/components/site/SiteFooter";
import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";
import { getPublicSiteData } from "@/lib/landing/publicData";
import { heroStillPath } from "@/lib/landing/hero/story";
import { accessMode, navCta, primaryCta } from "@/lib/landing/launch";

export const metadata: Metadata = {
  title: "Cerion — revise architecture at the speed of a sentence",
  description:
    "Turn a sketch, a massing model or a brief into a finished architectural render, revise it in words, compare models side by side, and keep every version.",
  openGraph: {
    title: "Cerion",
    description: "Revise architecture at the speed of a sentence.",
    images: [{ url: "/landing/hero/og.jpg", width: 1200, height: 630 }],
  },
};

// Public facts (plan limits, sign-up state) are read without cookies and cached; signed-in
// visitors never reach this page (the middleware sends them to the studio) unless ?view=site.
export const revalidate = 300;

export default async function LandingPage() {
  const data = await getPublicSiteData();
  const mode = accessMode(data);
  return (
    <div className="stage-page stage-surface min-h-screen bg-cerion-stage text-cerion-paper">
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      <link rel="preload" as="image" href={`${heroStillPath("sketch")}.avif`} type="image/avif" fetchPriority="high" media="(min-aspect-ratio: 1/1)" />
      <link rel="preload" as="image" href={`${heroStillPath("sketch", true)}.avif`} type="image/avif" fetchPriority="high" media="(max-aspect-ratio: 1/1)" />
      <LandingLoader />
      <a
        href="#main"
        className="sr-only z-[110] rounded-md bg-cerion-paper px-4 py-2 text-sm font-semibold text-cerion-stage focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <SiteNav signupLabel={navCta(mode)} />
      <main id="main">
        <Hero ctaLabel={primaryCta(mode)} />
        <Showcase />
        <StatsBand trialCredits={data.plans.find((p) => p.tier === "trial")?.credits ?? null} />
        <Features data={data} />
        <UnderTheHood />
        <TryStudio />
        <Workflows />
        <Pricing data={data} />
        <FinalCta data={data} />
      </main>
      <SiteFooter base="" />
    </div>
  );
}
