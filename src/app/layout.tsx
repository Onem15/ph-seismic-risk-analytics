import type { Metadata } from "next";
import { Merriweather, Space_Grotesk } from "next/font/google";
import "leaflet/dist/leaflet.css";

import "./globals.css";

const headingFont = Space_Grotesk({
  variable: "--font-heading",
  subsets: ["latin"],
});

const bodyFont = Merriweather({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["300", "400", "700"],
});

export const metadata: Metadata = {
  title: "PH Seismic Frequency & Probability Analyzer",
  description:
    "Statistical seismic analysis dashboard using USGS historical data, Gutenberg-Richter models, trend regression, Poisson probability, and fault-line proximity.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${headingFont.variable} ${bodyFont.variable} antialiased`}>{children}</body>
    </html>
  );
}
