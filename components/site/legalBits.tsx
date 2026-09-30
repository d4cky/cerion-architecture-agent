import { company, contactHref } from "@/lib/site/company";

/**
 * "How to reach us" for a kind of request: the configured role inbox when there is one, and
 * always the contact form (preset to the right topic) — so every page works before any address is
 * published, and no personal address ever is.
 */
export function Reach({ kind }: { kind: "privacy" | "security" | "general" }) {
  const c = company();
  const email = kind === "privacy" ? c.privacyEmail : kind === "security" ? c.securityEmail : c.contactEmail;
  const topic = kind === "general" ? undefined : kind;
  const label = kind === "privacy" ? "privacy request form" : kind === "security" ? "security report form" : "contact form";
  // Reads as a noun phrase: "use {Reach}", "tell us through {Reach}".
  return (
    <>
      {email && (
        <>
          <a href={`mailto:${email}`}>{email}</a> or{" "}
        </>
      )}
      the <a href={contactHref(topic)}>{label}</a>
    </>
  );
}

/** The operator, as legal text should name it. */
export function Operator() {
  const c = company();
  return (
    <>
      <strong>{c.entity}</strong>
      {c.registration && <> (company no. {c.registration})</>}
      {c.address && <>, {c.address}</>}
    </>
  );
}
