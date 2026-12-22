import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";
import { HERO_WIDTHS } from "./lib/image-variants";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/share/**": ["./assets/fonts/SourceSerif4-Regular.otf"],
  },
  images: {
    // Only stored, same-origin artwork is eligible. The endpoint still checks
    // catalog membership and reads its private Blob with server credentials.
    remotePatterns: [],
    localPatterns: [{ pathname: "/api/art/*", search: "" }, { pathname: "/api/art/*/*", search: "" }],
    deviceSizes: [...HERO_WIDTHS],
    imageSizes: [],
    qualities: [75],
    formats: ["image/webp"],
    // Source URLs are revisioned. Keep bounded responsive widths and one
    // format; see docs/operations.md for withdrawing optimized variants.
    minimumCacheTTL: 7 * 24 * 60 * 60,
  },
};

export default withWorkflow(nextConfig);
