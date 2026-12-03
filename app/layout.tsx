import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GDG Check-in",
  description: "GDG on Campus event check-in app",
};

const removeExtensionAttributesScript = `
(() => {
  const remove = () => {
    document.querySelectorAll('[bis_skin_checked]').forEach((element) => {
      element.removeAttribute('bis_skin_checked');
    });
  };

  remove();
  new MutationObserver(remove).observe(document.documentElement, {
    subtree: true,
    attributes: true,
  });
})();
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: removeExtensionAttributesScript }} />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
