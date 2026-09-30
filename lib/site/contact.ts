/**
 * Contact topics — shared by the form (client), the API's validation and the Hub inbox, so a
 * topic added here is accepted end to end. Keep ids in sync with the CHECK in migration 0032.
 */
export const CONTACT_TOPICS = [
  { id: "sales", label: "Sales & demos", hint: "Plans, pricing, or a walkthrough for your studio." },
  { id: "support", label: "Product support", hint: "Something isn't working, or a question about your account." },
  { id: "partnership", label: "Partnerships", hint: "Integrations, resellers, research, model and infrastructure partners." },
  { id: "press", label: "Press", hint: "Interviews, stories and brand assets." },
  { id: "privacy", label: "Privacy request", hint: "Access, correction, export or deletion of your data." },
  { id: "security", label: "Security report", hint: "A vulnerability or a suspected incident." },
  { id: "other", label: "Something else", hint: "Anything that doesn't fit above." },
] as const;

export type ContactTopic = (typeof CONTACT_TOPICS)[number]["id"];

export const CONTACT_TOPIC_IDS = CONTACT_TOPICS.map((t) => t.id) as [ContactTopic, ...ContactTopic[]];

export function isContactTopic(v: unknown): v is ContactTopic {
  return typeof v === "string" && (CONTACT_TOPIC_IDS as string[]).includes(v);
}

export const CONTACT_LIMITS = { name: 120, email: 254, company: 160, messageMin: 10, messageMax: 5000 } as const;

/** A human filling the form takes longer than this; a script usually doesn't. */
export const CONTACT_MIN_FILL_MS = 2500;
