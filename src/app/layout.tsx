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
  title: "AI-PROOF — Survive the Automation Wave | notlarp.works",
  description:
    "Turn any job or major into a 3D campus survival game: dodge Rogue Automation Drones, collect Human-Edge Cores, and recruit AI Co-Pilot Wingmen.",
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
      <body className="min-h-full bg-[#0F172A] text-[#F8FAFC] flex flex-col">
        {children}
      </body>
    </html>
  );
}
