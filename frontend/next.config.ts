import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export so the FastAPI backend can serve the built site at / (see
  // docs/PLAN.md). All data comes from the /api endpoints at runtime.
  output: "export",
  // Remote sprite images are used via plain <img>; disable image optimization
  // (not available in a static export anyway).
  images: { unoptimized: true },
};

export default nextConfig;
