import { ForceLightTheme } from "./ForceLightTheme";

// Strip the dark class before paint on a hard load so auth screens never flash dark, even if
// the visitor's saved preference is dark. ForceLightTheme handles client-side nav + restore.
const STRIP_DARK = `document.documentElement.classList.remove('dark')`;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: STRIP_DARK }} />
      <ForceLightTheme />
      {children}
    </>
  );
}
