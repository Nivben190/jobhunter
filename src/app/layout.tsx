import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Job Hunt", template: "%s · Job Hunt" },
  description: "Your job search in one place",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Job Hunt", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fafafa" }, { media: "(prefers-color-scheme: dark)", color: "#09090b" }],
};

// No saved choice yet: follow the OS setting (and remember it so the server renders it next time).
const themeScript = `try{if(!document.cookie.includes('theme=')&&matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.classList.add('dark');document.cookie='theme=dark;path=/;max-age=31536000'}}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The theme lives in a cookie so the server renders the right class (no flash, survives hydration).
  const theme = (await cookies()).get("theme")?.value;
  return (
    <html lang="en" className={theme === "dark" ? "dark" : undefined} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
