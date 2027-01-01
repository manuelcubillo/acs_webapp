import type { NextConfig } from "next";

/** One entry of the array Next expects from `redirects()`. */
type Redirect = Awaited<ReturnType<NonNullable<NextConfig["redirects"]>>>[number];

/**
 * Old addresses from before cards were renamed to holders, so bookmarks and
 * open tabs keep working. Order matters: the first match wins.
 *
 * Temporary (307) on purpose: browsers cache a permanent redirect, which would
 * strand them on a 404 if this version were ever rolled back.
 *
 * The external API (`/api/cards/*`) is not listed: it is refused in production,
 * so it has no consumers to keep.
 *
 * See ADR docs/context/decisions/2027-01-01-card-to-holder-rename.md.
 */
const LEGACY_REDIRECTS: Redirect[] = [
  // The deep link that preselects a type also carries the old parameter name.
  ...["/cards", "/cards/new"].map((path) => ({
    source: path,
    has: [{ type: "query" as const, key: "cardTypeId", value: "(?<typeId>.+)" }],
    destination: `${path.replace("/cards", "/holders")}?holderTypeId=:typeId`,
    permanent: false,
  })),
  { source: "/cards/:path*", destination: "/holders/:path*", permanent: false },
  { source: "/card-types/:path*", destination: "/holder-types/:path*", permanent: false },
  {
    source: "/api/photos/cards/:path*",
    destination: "/api/photos/holders/:path*",
    permanent: false,
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  // `next dev` would otherwise write an AGENTS.md at the root. This repository
  // already keeps its agent guide in CLAUDE.md.
  agentRules: false,
  allowedDevOrigins: ["127.0.0.1","192.168.1.140"],
  redirects: async () => LEGACY_REDIRECTS,
};

export default nextConfig;
