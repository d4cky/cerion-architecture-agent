// Vitest stand-in for Next's `server-only` marker: server modules import it so a client bundle
// that reaches them fails the build; under test there is no client bundle to protect.
export {};
