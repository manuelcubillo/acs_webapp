import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // `next dev` would otherwise write an AGENTS.md at the root. This repository
  // already keeps its agent guide in CLAUDE.md.
  agentRules: false,
  allowedDevOrigins: ["127.0.0.1","192.168.1.140"],
};

export default nextConfig;
