import type { NextConfig } from "next";

// A GitHub Pages *project* site is served from https://<user>.github.io/<repo>/,
// so assets need that prefix. Leave BASE_PATH unset for local dev and for
// single-server mode, where FastAPI serves the build from the domain root.
//
//   local dev  ->  npm run dev
//   Pages      ->  BASE_PATH=/projetpika NEXT_PUBLIC_API_URL=https://... npm run build
const basePath = process.env.BASE_PATH ?? "";

const nextConfig: NextConfig = {
  // Static export so the FastAPI backend can serve the built site at / (see
  // docs/PLAN.md), or any static host can. All data comes from /api at runtime.
  output: "export",
  basePath,
  // Remote sprite images are used via plain <img>; disable image optimization
  // (not available in a static export anyway).
  images: { unoptimized: true },
  // Directory-style URLs, so a static host resolves them without rewrites.
  trailingSlash: true,
};

export default nextConfig;
