import type { Metadata, Viewport } from "next";
import "./globals.css";
import { THEME_BOOT } from "@/components/ThemeSwitch";

export const metadata: Metadata = {
  title: { default: "Dayan Kahandawala Dance", template: "%s · Dayan Kahandawala" },
  description: "Costume rental, dance classes and administration",
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#7b3f8c" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0a14" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <div className="bg-blobs" aria-hidden>
          <i />
          <i />
          <i />
          <i />
        </div>
        {children}
      </body>
    </html>
  );
}
