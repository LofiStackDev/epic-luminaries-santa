import { Caveat, Cormorant_Garamond, Hind_Siliguri, Manrope } from "next/font/google";

const display = Cormorant_Garamond({ variable: "--font-cormorant", subsets: ["latin"], weight: ["500", "600"], style: ["normal", "italic"] });
const hand = Caveat({ variable: "--font-caveat", subsets: ["latin"] });
const body = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
// Bengali letters only; the browser fetches it when a page shows some.
const bengali = Hind_Siliguri({ variable: "--font-hind", subsets: ["bengali"], weight: ["400", "500", "600"], preload: false });

/** Class names that make the Christmas fonts available as CSS variables. */
export const christmasFonts = [display, hand, body, bengali].map((f) => f.variable).join(" ");
