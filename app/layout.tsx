import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Sidebar } from "@/components/sidebar";
import { ensureDataset } from "@/lib/data";

export const metadata: Metadata = {
  title: "Urban Naari — Growth Intelligence",
  description: "AI-powered performance marketing decision engine for Meta Ads + Shopify",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const ds = await ensureDataset();
  // Set data-theme before first paint — avoids dark→light flash on reload.
  const themeBoot = `try{var t=localStorage.getItem("theme");if(t==="light")document.documentElement.dataset.theme="light";}catch(e){}`;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
      </head>
      <body className="min-h-screen">
        <div className="flex min-h-screen">
          <Sidebar source={ds.source} warning={ds.warning} />
          <main className="flex-1 min-w-0 px-8 py-6">{children}</main>
        </div>
      </body>
    </html>
  );
}
