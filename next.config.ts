import type { NextConfig } from "next";

const envAllowedDevOrigins =
  process.env.NEXT_ALLOWED_DEV_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean) ?? [];

const nextConfig: NextConfig = {
  // Allow LAN access to dev assets (/_next/*) from configured origins.
  allowedDevOrigins: ["192.168.254.116", ...envAllowedDevOrigins],
};

export default nextConfig;
