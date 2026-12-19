import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "10mb" } }, // customer documents (PDF, PNG, JPG up to 10 MB)
  // One site: the landing page (public/landing.html, copied from KopiLabs/kopilabs-website) answers at "/".
  // The dashboard is under /dashboard, /login and /signup; booking pages are /<handle>.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/landing.html" }, { source: "/favicon.ico", destination: "/favicon.svg" }], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] }];
  },
};
export default config;
