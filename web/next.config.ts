import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // There is no home page: the site's address shows Santa, with no /chat/santa
  // in the address bar. Old links to /chat/santa come back to the address. Not
  // permanent, so browsers don't remember it if another start page comes later.
  async rewrites() {
    return [{ source: "/", destination: "/chat/santa" }];
  },
  async redirects() {
    return [{ source: "/chat/santa", destination: "/", permanent: false }];
  },
  // The film is large and hardly ever changes: let browsers keep it for a month.
  async headers() {
    return [
      {
        source: "/themes/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
