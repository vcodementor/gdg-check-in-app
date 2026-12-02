import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GDG Check-in",
  description: "GDG on Campus event check-in app",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
