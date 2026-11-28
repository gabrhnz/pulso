import type { Metadata } from "next";
import { IBM_Plex_Mono, Outfit } from "next/font/google";
import { OnboardRoot } from "@/components/onboard-dialog";
import { Providers } from "@/components/providers";
import "./globals.css";

const sans = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pulso",
  description: "Libro de órdenes en vivo para mercados de predicción en Solana devnet.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${sans.variable} ${mono.variable}`}>
      <body className={sans.className}>
        <Providers>
          {children}
          <OnboardRoot />
        </Providers>
      </body>
    </html>
  );
}
