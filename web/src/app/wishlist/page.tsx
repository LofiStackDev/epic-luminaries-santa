import type { Metadata } from "next";
import Wishlist from "./Wishlist";

export const metadata: Metadata = {
  title: "Join the wishlist · Epic Luminaries",
  description:
    "Talk with history's greatest minds, read the holy books of four faiths, and keep someone you have lost a little closer. Join the Epic Luminaries wishlist.",
};

export default function WishlistPage() {
  return <Wishlist />;
}
