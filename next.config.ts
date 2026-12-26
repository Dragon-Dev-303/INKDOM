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
};

export default nextConfig;
