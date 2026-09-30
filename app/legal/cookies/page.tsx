import type { Metadata } from "next";
import { PublicPage } from "@/components/site/PublicPage";
import { DataTable, LegalDoc, type LegalSection } from "@/components/site/LegalDoc";
import { Reach } from "@/components/site/legalBits";
import { SITE } from "@/lib/site/company";

export const metadata: Metadata = {
  title: "Cookies & Storage — Cerion",
  description: "The few strictly necessary cookies and browser storage Cerion uses. No tracking, no advertising.",
};

// Keep in step with what the code actually sets: the auth client's session cookies, the theme and
// saved-styles keys in localStorage, and the landing loader's sessionStorage flag.
const sections: LegalSection[] = [
  {
    id: "our-approach",
    title: "Our approach",
    body: (
      <p>
        Cerion uses only the cookies and browser storage it needs to work. We don&apos;t use advertising cookies, cross-site trackers, fingerprinting or
        third-party analytics cookies. Because everything below is strictly necessary (or stays on your device and is never sent to us), we don&apos;t
        show a cookie banner.
      </p>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <DataTable
        caption="Cookies"
        columns={["Cookie", "Purpose", "Lasts", "Type"]}
        rows={[
          ["Sign-in session", "Keeps you signed in and protects your account between pages. May be split across several cookies.", "Until you sign out; renewed while you use Cerion", "Strictly necessary, first-party"],
          ["Bot check (only where enabled)", "Confirms a person, not a script, is using the sign-in or contact form.", "Session to a few hours", "Strictly necessary"],
        ]}
      />
    ),
  },
  {
    id: "local-storage",
    title: "Storage on your device",
    body: (
      <>
        <DataTable
          caption="Browser storage"
          columns={["Key", "Purpose", "Lasts"]}
          rows={[
            [<code key="t">theme</code>, "Remembers light or dark mode in the studio.", "Until you clear it"],
            [<code key="s">architect.savedStyles.v1</code>, "Styles you saved in the studio, kept on this device.", "Until you clear it"],
            [<code key="l">cerion:loader-seen</code>, "Skips the intro animation after you've seen it once in this tab.", "Until the tab closes"],
          ]}
        />
        <p>These values stay in your browser and aren&apos;t sent to us.</p>
      </>
    ),
  },
  {
    id: "control",
    title: "Your choices",
    body: (
      <p>
        You can delete cookies and site data in your browser settings at any time. Blocking the sign-in cookie will stop you from signing in; clearing
        storage just resets the preferences above.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes",
    body: (
      <p>
        If we ever want to use a cookie that isn&apos;t strictly necessary, we&apos;ll ask for your consent first and update this page. Questions:{" "}
        <Reach kind="privacy" />.
      </p>
    ),
  },
];

export default function CookiesPage() {
  return (
    <PublicPage>
      <LegalDoc
        title="Cookies & Storage"
        updated={SITE.legalUpdated}
        summary={["One sign-in cookie, plus a bot check on some forms.", "A few preferences stored on your device.", "No trackers, no ads, no banner needed."]}
        sections={sections}
      />
    </PublicPage>
  );
}
