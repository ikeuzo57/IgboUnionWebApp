import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Igbo Union of Saint Louis",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      {/* Browser extensions (such as Grammarly) add attributes to the body tag before React loads.
          That is harmless; this stops the development-only warning about it. It covers only the
          body tag's own attributes, not anything inside it. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
