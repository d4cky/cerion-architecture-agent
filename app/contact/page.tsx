import type { Metadata } from "next";
import { PublicPage } from "@/components/site/PublicPage";
import { ContactForm } from "@/components/site/ContactForm";
import { InstagramGlyph } from "@/components/site/SiteFooter";
import { SITE, company } from "@/lib/site/company";
import { isContactTopic } from "@/lib/site/contact";

export const metadata: Metadata = {
  title: "Contact — Cerion",
  description: "Talk to the Cerion team: demos, support, partnerships, press, privacy and security.",
};

const CHANNELS = [
  { topic: "sales", title: "See it on your own project", body: "A 30-minute walkthrough with your drawings, and a plan that fits your studio." },
  { topic: "support", title: "Get help", body: "Something not working, or a question about your account, plan or credits." },
  { topic: "partnership", title: "Build with us", body: "Integrations, resellers, research, and model or infrastructure partners." },
  { topic: "security", title: "Report a vulnerability", body: "Found something? We respond within three working days." },
] as const;

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  const initialTopic = isContactTopic(topic) ? topic : "sales";
  const c = company();
  return (
    <PublicPage>
      <div className="mx-auto max-w-[1200px] px-5 pb-24 pt-12 sm:px-8 sm:pt-20">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">Contact</p>
            <h1 className="mt-3 text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] sm:text-5xl">Talk to the people who build Cerion.</h1>
            <p className="mt-4 text-base leading-relaxed text-white/60 sm:text-lg">
              Every message is read by a person on the team. We usually reply within two working days.
            </p>

            <ul className="mt-10 space-y-3">
              {CHANNELS.map((ch) => (
                <li key={ch.topic}>
                  <a
                    href={`/contact?topic=${ch.topic}#form`}
                    className={`block rounded-xl p-4 ring-1 transition-colors ${
                      initialTopic === ch.topic ? "bg-white/[0.05] ring-cerion-accent/40" : "bg-white/[0.02] ring-white/[0.07] hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="block text-sm font-semibold text-cerion-paper">{ch.title}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-white/55">{ch.body}</span>
                  </a>
                </li>
              ))}
            </ul>

            <div className="mt-10 space-y-3 text-sm text-white/55">
              {c.contactEmail && (
                <p>
                  Prefer email? <a href={`mailto:${c.contactEmail}`} className="text-cerion-paper underline underline-offset-4">{c.contactEmail}</a>
                </p>
              )}
              <a href={SITE.instagram} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-white/70 hover:text-cerion-paper">
                <InstagramGlyph />
                Follow our work {SITE.instagramHandle}
              </a>
            </div>
          </div>

          <div id="form" className="scroll-mt-24 lg:col-span-7">
            {/* key: switching topic via the channel links re-mounts the form with the new preset. */}
            <ContactForm key={initialTopic} initialTopic={initialTopic} />
          </div>
        </div>
      </div>
    </PublicPage>
  );
}
