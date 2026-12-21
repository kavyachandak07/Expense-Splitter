/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173 }, // the port the backend's CORS_ORIGINS allows by default
  test: {
    environment: "jsdom", // a fake browser page, so components can render inside Node
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
