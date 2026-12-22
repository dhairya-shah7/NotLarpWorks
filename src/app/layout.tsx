import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "UNSAID — Resist FOMO & Speak Your Mind | notlarp.works",
  description:
    "An interactive AI-directed browser game about resisting FOMO, breaking through self-censorship, and sharing anonymous truths at the multiplayer Open Mic.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#FAF6F0] text-[#1E1B18] flex flex-col">
        {children}
      </body>
    </html>
  );
}
