import type { NextConfig } from "next";

// Extra hosts allowed to load dev resources when the dev server is opened from another device,
// e.g. DEV_ORIGINS=192.168.0.2,my-pc.local in .env.
const devOrigins = process.env.DEV_ORIGINS?.split(",").map((o) => o.trim()).filter(Boolean);

const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  allowedDevOrigins: devOrigins,
  reactCompiler: true,
  typedRoutes: false,
  serverExternalPackages: ["pg", "@prisma/adapter-pg", "nodemailer", "@react-pdf/renderer", "docx"],
  // Document rendering reads fonts from public/fonts at runtime; ship them with the server functions.
  outputFileTracingIncludes: {
    "/api/documents/**": ["./public/fonts/**"],
    "/p/d/**": ["./public/fonts/**"],
    "/client/documents/**": ["./public/fonts/**"],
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
        ],
      },
    ];
  },
};

export default nextConfig;
