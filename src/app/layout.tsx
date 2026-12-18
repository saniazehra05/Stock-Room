import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/ToastProvider";

export const metadata: Metadata = {
  title: "StockRoom — Greenkettle Pharmacy Group",
  description: "Multi-branch pharmacy inventory and stock management platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-[#20272B] antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
