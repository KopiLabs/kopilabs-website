import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "10mb" } }, // customer documents (PDF, PNG, JPG up to 10 MB)
  // One site: the landing page (public/index.html) answers at "/".
  // The dashboard is under /dashboard, /login and /signup; booking pages are /<handle>.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/index.html" }, { source: "/favicon.ico", destination: "/favicon.svg" }], afterFiles: [], fallback: [] };
  },
  // Customers used to live at /dashboard/contacts; keep old bookmarks working.
  async redirects() {
    return [{ source: "/dashboard/contacts/:path*", destination: "/dashboard/customers/:path*", permanent: false }];
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      // No other site may show our pages in a frame (X-Frame-Options is for older browsers). Scripts are not limited here yet.
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
    ] }];
  },
};
export default config;
