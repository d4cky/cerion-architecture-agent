import { company } from "@/lib/site/company";

// RFC 9116 security.txt: where researchers report vulnerabilities. Built per request so the
// origin and the (optional) role inbox come from the deployment, and Expires never goes stale.
export function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const email = company().securityEmail;
  const expires = new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString();
  const lines = [
    ...(email ? [`Contact: mailto:${email}`] : []),
    `Contact: ${origin}/contact?topic=security`,
    `Expires: ${expires}`,
    `Policy: ${origin}/legal/security#disclosure`,
    "Preferred-Languages: en",
    `Canonical: ${origin}/.well-known/security.txt`,
  ];
  return new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" },
  });
}
