import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";

// Auth screens are drawn on the dark stage palette shared with the landing page; see StageTheme.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      {children}
    </>
  );
}
