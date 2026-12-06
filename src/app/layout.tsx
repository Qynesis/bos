import type { Metadata, Viewport } from "next";
import { Providers } from "@/platform/ui/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Qynesis BOS", template: "%s · Qynesis BOS" },
  description: "Qynesis Business Operating System",
  robots: { index: false, follow: false },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
