import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import "./globals.css";

const mono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://13thoni.com"),
  title: "13th Oni — Games & Apps",
  description: "Play Kōwan Drift, NULL HAND and Retake. Explore Mottle, Pixel Forge, Glyphshift and Waterway Workbook.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "13th Oni — Games & Apps",
    description: "Games, creative tools and projects by 13th Oni.",
    url: "https://13thoni.com",
    siteName: "13th Oni",
    type: "website",
  },
  icons: {
    icon: "/brand/oni-emblem.png",
    shortcut: "/brand/oni-emblem.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={mono.variable}>{children}</body>
    </html>
  );
}
