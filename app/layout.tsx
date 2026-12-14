import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { GALLERY_DESCRIPTION, GALLERY_TITLE, TOILES_ORIGIN } from "../lib/share-metadata";
import { ToilesSpeedInsights } from "./speed-insights";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(TOILES_ORIGIN),
  title: GALLERY_TITLE,
  description: GALLERY_DESCRIPTION,
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <footer className="shell footer site-footer">
          <div><Link href="/" className="site-footer-brand">Toiles</Link><p>Source and credit accompany every painting.</p></div>
          <p>Made in Paris by <a href="https://gaby.dev">gaby</a></p>
        </footer>
        {process.env.VERCEL_ENV === "production" && <ToilesSpeedInsights />}
      </body>
    </html>
  );
}
