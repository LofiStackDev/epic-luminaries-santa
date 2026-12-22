import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // There is no home page: the site's address opens Santa. Not permanent, so
  // browsers don't remember it if another start page comes later.
  async redirects() {
    return [{ source: "/", destination: "/chat/santa", permanent: false }];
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
