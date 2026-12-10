import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ToilesSpeedInsights } from "./speed-insights";
import "./globals.css";

export const metadata: Metadata = {
  title: "Toiles",
  description: "An ever-growing gallery of paintings from open museum collections.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        {process.env.VERCEL_ENV === "production" && <ToilesSpeedInsights />}
      </body>
    </html>
  );
}
