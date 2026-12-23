import type { Metadata, Viewport } from "next";
import { Cinzel, Instrument_Serif, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

// Not preloaded: the Christmas pages show neither until a chat opens, and the film needs the line first.
const sans = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin"], preload: false });
const serif = Instrument_Serif({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  preload: false,
});
const engrave = Cinzel({ variable: "--font-engrave", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Epic Luminaries",
  description: "Talk with AI personas by text and voice.",
};

// Pages reach under a phone's notch and keep clear of it with safe-area insets.
export const viewport: Viewport = { viewportFit: "cover" };

const fonts = [sans, serif, engrave, mono].map((f) => f.variable).join(" ");

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fonts} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
