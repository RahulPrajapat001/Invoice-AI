/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Server-only packages that ship their own files (PGlite's Postgres-in-WebAssembly, pdf.js, Excel):
    // load them from node_modules at runtime instead of bundling, so Vercel includes all their files.
    serverComponentsExternalPackages: ["@electric-sql/pglite", "pg", "unpdf", "exceljs", "imapflow", "mailparser", "nodemailer"],
  },
};
export default nextConfig;
