import { test, expect, type BrowserContext } from "@playwright/test";

// A1/A2 regression guard for the magic-link PKCE flow. No email needed:
//  - write path: signInWithOtp must persist a well-formed code-verifier cookie
//    (the bug was the verifier never surviving to the callback / wrong attributes).
//  - read path: a correctly-encoded verifier must be READ at /auth/callback — proven
//    by the exchange progressing PAST the verifier check (Supabase then rejects the
//    fake code with a flow-state error, NOT "code verifier not found").
//  - missing verifier: the callback surfaces an actionable message, not the raw SDK string.
// The OTP transport is stubbed so no real email is sent and we dodge rate limits.

const VERIFIER_SUFFIX = "-auth-token-code-verifier";

async function writeVerifierViaSignIn(context: BrowserContext, baseURL: string) {
  const page = await context.newPage();
  await page.route("**/auth/v1/otp**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.goto(`${baseURL}/login`);
  await page.fill('input[type="email"]', "qa-pkce@example.com");
  await page.click('button:has-text("Send magic link")');
  await page.waitForSelector("text=Check your email", { timeout: 8000 });
  const cookie = (await context.cookies()).find((c) => c.name.endsWith(VERIFIER_SUFFIX));
  await page.close();
  return cookie;
}

test.describe("A1/A2 · magic-link PKCE cookie flow", () => {
  test("write path: signInWithOtp persists a well-formed verifier cookie", async ({ context, baseURL }) => {
    const cookie = await writeVerifierViaSignIn(context, baseURL!);
    expect(cookie, "verifier cookie must be written at link-request time").toBeTruthy();
    expect(cookie!.value.startsWith("base64-"), "verifier is JSON+base64url encoded").toBe(true);
    expect(cookie!.path).toBe("/"); // sent to /auth/callback
    expect(String(cookie!.sameSite).toLowerCase()).toBe("lax"); // survives the cross-site redirect from Supabase
  });

  test("read path: a present verifier is read at the callback (exchange gets past the verifier check)", async ({
    context,
    baseURL,
    page,
  }) => {
    // Discover the project-specific cookie name, then plant a correctly-encoded verifier.
    const written = await writeVerifierViaSignIn(context, baseURL!);
    test.skip(!written, "could not determine verifier cookie name for this deployment");
    const value = "base64-" + Buffer.from(JSON.stringify("qa-fake-verifier-1234567890123456789012345678")).toString("base64url");
    await context.clearCookies();
    await context.addCookies([{ name: written!.name, value, url: baseURL! }]);

    const resp = await page.goto(`${baseURL}/auth/callback?code=qa-fake-code`, { waitUntil: "domcontentloaded" });
    expect(resp).toBeTruthy();
    const err = new URL(page.url()).searchParams.get("error") ?? "";
    expect(page.url(), "callback should redirect to /login on a fake code").toContain("/login");
    expect(err.toLowerCase(), "verifier WAS read — must not be the not-found error").not.toContain("code verifier");
    expect(err.length, "Supabase rejected the fake code after reading the verifier").toBeGreaterThan(0);
  });

  test("missing verifier: callback returns an actionable message, not the raw SDK string", async ({
    context,
    baseURL,
    page,
  }) => {
    await context.clearCookies();
    await page.goto(`${baseURL}/auth/callback?code=qa-fake-code`, { waitUntil: "domcontentloaded" });
    const err = (new URL(page.url()).searchParams.get("error") ?? "").toLowerCase();

    // Deploy-independent invariant (A6): never a blank page — always /login with an error.
    expect(page.url()).toContain("/login");
    expect(err.length).toBeGreaterThan(0);

    // The improved, actionable wording ships in this PR. Enforce it on builds that
    // include the fix (localhost dev / PR build); a live prod target still running the
    // old build only has to satisfy the invariant above until this deploys.
    const enforceFix = (baseURL ?? "").includes("localhost") || process.env.QA_PR_BUILD === "1";
    if (enforceFix) {
      expect(err).toContain("redirect urls"); // points the user at the real fix
      expect(err).not.toContain("pkce code verifier not found in storage"); // raw SDK string is hidden
    }
  });
});
