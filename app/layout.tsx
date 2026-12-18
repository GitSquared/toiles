import type { Metadata } from "next";
import type { ReactNode } from "react";
import { GALLERY_DESCRIPTION, GALLERY_TITLE, TOILES_ORIGIN } from "../lib/share-metadata";
import { ToilesSpeedInsights } from "./speed-insights";
import { TrameMark } from "./trame-mark";
import { ToilesWebAnalytics } from "./web-analytics";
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
          <div><a href="/" className="site-footer-brand"><TrameMark className="today-mark" />Toiles</a><p>Source and credit accompany every painting.</p></div>
          <div>
            <p>Made in Paris by <a href="https://gaby.dev">gaby</a></p>
            <p>See on <a href="https://github.com/GitSquared/toiles">GitHub</a></p>
          </div>
        </footer>
        {process.env.VERCEL_ENV === "production" && (
          <>
            <ToilesSpeedInsights />
            <ToilesWebAnalytics />
          </>
        )}
      </body>
    </html>
  );
}
