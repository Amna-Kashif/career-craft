import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Automated browser tests set NEXT_DIST_DIR so they get their own build folder and dev lock,
  // and never collide with a `next dev` you have running for yourself.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Every authenticated route reads the session and per-user data at request time,
  // so the app uses classic dynamic rendering rather than Cache Components.
  serverExternalPackages: ["@electric-sql/pglite", "mammoth", "cloudinary", "unpdf", "pdf-lib"],
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
