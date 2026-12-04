import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "GDG Check-in",
  description: "GDG Cloud Toronto event check-in app",
};

const preHydrationCleanupScript = `
(() => {
  const clean = () => {
    document.querySelectorAll('[bis_skin_checked]').forEach((el) => {
      el.removeAttribute('bis_skin_checked');
    });
  };

  clean();
  new MutationObserver(clean).observe(document.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: ['bis_skin_checked'],
  });
})();
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <Script
          id="pre-hydration-cleanup"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: preHydrationCleanupScript }}
        />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
