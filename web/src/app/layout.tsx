import type { Metadata } from "next";
import { Cinzel, Instrument_Serif, JetBrains_Mono, Mountains_of_Christmas, Space_Grotesk } from "next/font/google";
import "./globals.css";
import "../themes/christmas/christmas.css";

const sans = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-instrument", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });
const engrave = Cinzel({ variable: "--font-engrave", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });
// Only the Christmas theme uses this one, so don't preload it on every page.
const festive = Mountains_of_Christmas({ variable: "--font-festive", subsets: ["latin"], weight: "700", preload: false });

export const metadata: Metadata = {
  title: "Epic Luminaries",
  description: "Talk with AI personas by text and voice.",
};

const fonts = [sans, serif, engrave, mono, festive].map((f) => f.variable).join(" ");

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fonts} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
