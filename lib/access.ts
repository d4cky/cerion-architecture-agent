// Waitlist / access-control helpers. Invite-only: a user must be `approved` (or admin) to use
// the app. The operator email is hard-coded as an always-allowed bypass so a DB hiccup or a
// fresh project can never lock the operator out of their own product.
export const OPERATOR_EMAIL = "uongduc3@gmail.com";

export function isOperator(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase() === OPERATOR_EMAIL;
}

/** Can this user enter the app? Approved users, admins, and the operator email. */
export function canUseApp(input: {
  email: string | null | undefined;
  tier?: string | null;
  approved?: boolean | null;
}): boolean {
  return isOperator(input.email) || input.tier === "admin" || input.approved === true;
}
