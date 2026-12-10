import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Shell } from "@/components/shell";
import { THEME_SCRIPT } from "@/components/theme-toggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "Atlas · App portfolio",
  description: "A 360° view of the application portfolio: apps, people, technology and live signals.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Light by default (also without JavaScript). suppressHydrationWarning: THEME_SCRIPT may switch
    // data-theme to the saved choice before React loads.
    <html lang="en" data-theme="light" className={`${GeistSans.variable} ${GeistMono.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
