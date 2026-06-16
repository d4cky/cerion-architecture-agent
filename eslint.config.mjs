import coreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  ...coreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // Reset-state-on-dependency-change and SSR portal-mount are intentional
      // idioms in our compare/canvas components; keep this surfaced as a warning
      // rather than failing the production build on it.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
];
export default config;
