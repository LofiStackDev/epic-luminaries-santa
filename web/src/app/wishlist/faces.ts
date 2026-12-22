// Portraits from the main Epic Luminaries site's image host.
const CDN = "https://res.cloudinary.com/dqomhqbxu/image/upload";

export const portrait = (id: string, size: number) => `${CDN}/w_${size},h_${size},c_fill,g_face,f_auto,q_auto/${id}.png`;

export const HOLOGRAMS = [
  { short: "Tagore", name: "Rabindranath Tagore", era: "1861 to 1941", img: "v1773431188/tagore_vraa80" },
  { short: "Einstein", name: "Albert Einstein", era: "1879 to 1955", img: "v1773431165/einstein_gbxzma" },
  { short: "Aurelius", name: "Marcus Aurelius", era: "121 to 180", img: "v1773431166/aurelius_wrsqps" },
  { short: "the Buddha", name: "Buddha", era: "c. 5th century BCE", img: "v1773431171/buddha_xe7pk1" },
];

export const RING = [
  "v1773431188/tagore_vraa80",
  "v1773431165/einstein_gbxzma",
  "v1773431185/rumi_lynshu",
  "v1773431171/buddha_xe7pk1",
  "v1773431173/curie_ubwbtz",
  "v1773431180/nazrul_sqm8nx",
  "v1773431166/aurelius_wrsqps",
  "v1773431170/gandhi_pqbwro",
  "v1773431172/davinci_zxk7fa",
  "v1773431175/lalon_iszx0n",
  "v1773431185/mandela_jnbsss",
  "v1773431180/nightingale_clxf8b",
];
