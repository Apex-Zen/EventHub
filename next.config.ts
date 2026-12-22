import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/dashboard", destination: "/admin/dashboard", permanent: true },
      { source: "/packages", destination: "/admin/packages", permanent: true },
      { source: "/users", destination: "/admin/users", permanent: true },
      { source: "/finance", destination: "/admin/finance", permanent: true },
      { source: "/staff", destination: "/admin/staff", permanent: true },
      { source: "/analytics", destination: "/admin/analytics", permanent: true },
      { source: "/reports", destination: "/admin/reports", permanent: true },
      { source: "/disputes", destination: "/admin/disputes", permanent: true },
      { source: "/incidents", destination: "/admin/incidents", permanent: true },
      { source: "/blacklist", destination: "/admin/blacklist", permanent: true },
      { source: "/audit-logs", destination: "/admin/audit-logs", permanent: true },
      { source: "/warroom", destination: "/admin/warroom", permanent: true },
      { source: "/vendors", destination: "/admin/vendors", permanent: true },
    ];
  },
  webpack(config) {
    config.module.rules.push({
      test: /[\\/]app[\\/]globals\.css$/,
      enforce: "pre",
      use: ["@tailwindcss/turbopack"],
    });
    return config;
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        condition: {
          all: [
            { not: "foreign" },
            { path: /(^|\/)app\/globals\.css$/ },
          ],
        },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
