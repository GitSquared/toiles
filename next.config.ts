import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/share/**": ["./assets/fonts/SourceSerif4-Regular.otf"],
  },
  images: {
    // Only stored, same-origin artwork is eligible. The endpoint still checks
    // catalog membership and reads its private Blob with server credentials.
    remotePatterns: [],
    localPatterns: [{ pathname: "/api/art/*", search: "" }, { pathname: "/api/art/*/*", search: "" }],
    deviceSizes: [384, 512, 768, 1024],
    imageSizes: [],
    qualities: [75],
    formats: ["image/webp"],
    minimumCacheTTL: 300,
  },
};

export default withWorkflow(nextConfig);
