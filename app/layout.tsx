import type { Metadata } from "next";
import "@fontsource-variable/manrope/index.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
export const metadata: Metadata = {
  title: "FCM Broadcast",
  description:
    "Send and schedule Firebase Cloud Messaging pushes across every app you manage, from one place.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
