import type { Metadata } from "next";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { ErrorBoundary } from "@/components/ErrorBoundary";

export const metadata: Metadata = {
  title: "Remix LeadAgent — Real Estate Lead Ecosystem",
  description:
    "AI Lead Agents for Real Estate Brokers: instant WhatsApp replies, lead qualification, property matching, site-visit booking, follow-ups, and owner reports.",
  openGraph: {
    title: "Remix LeadAgent — Real Estate Lead Ecosystem",
    description:
      "AI Lead Agents for Real Estate Brokers: instant WhatsApp replies, lead qualification, property matching, site-visit booking, follow-ups, and owner reports.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F8F9FA] text-[#0F172A] antialiased">
        <ErrorBoundary>
          <StoreProvider>{children}</StoreProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
