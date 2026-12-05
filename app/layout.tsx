import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

const gdgIconSvg = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="20" cy="20" r="12" fill="#4285F4" stroke="#1E1E1E" stroke-width="3"/><circle cx="44" cy="20" r="12" fill="#EA4335" stroke="#1E1E1E" stroke-width="3"/><circle cx="20" cy="44" r="12" fill="#F9AB00" stroke="#1E1E1E" stroke-width="3"/><circle cx="44" cy="44" r="12" fill="#34A853" stroke="#1E1E1E" stroke-width="3"/></svg>`
);

export const metadata: Metadata = {
  title: {
    default: "GDG Cloud Toronto · DevFest 2026 Check-In",
    template: "%s · GDG Cloud Toronto",
  },
  description: "Official GDG Cloud Toronto DevFest 2026 event check-in, QR ticket scanner, and desk management app.",
  keywords: ["GDG Cloud Toronto", "Google Developer Groups", "DevFest 2026", "Event Check-in", "QR Scanner"],
  icons: {
    icon: `data:image/svg+xml,${gdgIconSvg}`,
    apple: `data:image/svg+xml,${gdgIconSvg}`,
  },
  openGraph: {
    title: "GDG Cloud Toronto · DevFest 2026 Check-In",
    description: "Fast QR ticket scanning and desk check-in for GDG Cloud Toronto DevFest 2026.",
    type: "website",
    siteName: "GDG Cloud Toronto Check-In",
  },
  twitter: {
    card: "summary",
    title: "GDG Cloud Toronto · DevFest 2026 Check-In",
    description: "Fast QR ticket scanning and desk check-in for GDG Cloud Toronto DevFest 2026.",
  },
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
