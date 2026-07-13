import type { NextConfig } from "next";
import { wrapNextjsConfigWithBraintrust } from "braintrust/next";

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
};

export default wrapNextjsConfigWithBraintrust(nextConfig);
