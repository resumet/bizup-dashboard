import path from "node:path";
import type { NextConfig } from "next";
import { dashboardOrigin } from "./backend";

const config: NextConfig = {
  // Keep sharing tags in the initial head for clients that do not process streamed metadata.
  htmlLimitedBots: /.*/,
  turbopack: { root: path.resolve(__dirname, "../..") },
  async rewrites() {
    return ["/api/public/ad-landings/:courseId/:variant/metrics", "/api/public/attendance/:bookId", "/api/public/warmup/:path*", "/api/kakao/callback"].map(source => ({
      source, destination: dashboardOrigin + source,
    }));
  },
};
export default config;
