/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [{ source: '/stocks/dashboard', destination: '/stocks', permanent: true }];
  },
  async rewrites() {
    const upstream = process.env.LOCAL_API_PROXY_URL;
    if (!upstream) return [];
    return [{
      source: '/backend/api/:path*',
      destination: new URL('/api/:path*', upstream).href,
    }];
  },
  // A custom build directory also supports workspaces with old root-owned output.
  distDir: process.env.NEXT_BUILD_DIR || (process.env.VERCEL ? '.next' : '.next-build'),
};
export default nextConfig;
