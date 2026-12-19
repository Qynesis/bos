import type { NextConfig } from "next";

// Extra hosts allowed to load dev resources when the dev server is opened from another device,
// e.g. DEV_ORIGINS=192.168.0.2,my-pc.local in .env.
const devOrigins = process.env.DEV_ORIGINS?.split(",").map((o) => o.trim()).filter(Boolean);

const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // The end-to-end tests run their own dev server (on bos_test) beside the normal one, so it builds elsewhere.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  allowedDevOrigins: devOrigins,
  reactCompiler: true,
  typedRoutes: false,
  serverExternalPackages: ["pg", "@prisma/adapter-pg", "nodemailer", "@react-pdf/renderer", "docx"],
  // Document rendering reads fonts from public/fonts at runtime; ship them with the server functions.
  outputFileTracingIncludes: {
    "/api/documents/**": ["./public/fonts/**"],
    "/p/d/**": ["./public/fonts/**"],
    "/client/documents/**": ["./public/fonts/**"],
    "/api/research/**": ["./public/fonts/**"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Internal system: never indexed, even if a link leaks.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // Directives that need no script nonces: no framing by other sites, no plugins, no <base> or form hijacking.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ],
      },
    ];
  },
};

export default nextConfig;
