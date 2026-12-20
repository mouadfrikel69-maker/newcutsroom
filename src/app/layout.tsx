import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./globals.css";
import "./landing.css";
import "./auth.css";
import "./studio.css";
import "./studio-wizard.css";
import "./publish.css";

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const description =
  "Cutsroom turns one long video into vertical, ready-to-post clips. Upload footage, let it find the strongest moments, caption and export 1080×1920 MP4s, then schedule them to your channels.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Cutsroom — Long footage in. Sharp clips out.",
    template: "%s",
  },
  description,
  applicationName: "Cutsroom",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Cutsroom — Long footage in. Sharp clips out.",
    description,
    url: "/",
    siteName: "Cutsroom",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Cutsroom — Long footage in. Sharp clips out.",
    description,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0D0F14",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
