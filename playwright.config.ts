import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  use: { channel: "chrome" },
  webServer: {
    command: "npx vite preview --port 4191",
    url: "http://localhost:4191",
    reuseExistingServer: !process.env.CI,
  },
});
