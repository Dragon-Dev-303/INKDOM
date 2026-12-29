import { hostname, networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/** This computer's own names on the network, so others can open the development server too. */
const ownAddresses = () => [
  hostname(),
  `${hostname()}.local`,
  ...Object.values(networkInterfaces()).flatMap((list) => (list ?? []).filter((a) => a.family === "IPv4" && !a.internal).map((a) => a.address)),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Development only: without this, other computers get 403 for fonts and live reload.
  allowedDevOrigins: ownAddresses(),
  // The film and the loading picture are large and rarely change: a returning player has them at once.
  headers: async () => [{ source: "/intro/:file", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=2592000" }] }],
};

export default nextConfig;
