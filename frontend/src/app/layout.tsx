import type { Metadata } from "next";
import "./globals.css";
import "./tracker-design.css";

export const metadata: Metadata = {
  title: "ASTRAL Tracker",
  description:
    "Internal legal practice workspace for ASTRAL Advocates.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full bg-[color:var(--background)] text-[color:var(--foreground)]" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
