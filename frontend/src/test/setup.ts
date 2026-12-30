import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

import { noteReply } from "../api/wakeServer";

beforeEach(() => noteReply()); // the server is awake, so no test has to expect a call to /health

afterEach(() => {
  cleanup(); // remove what the test rendered
  vi.unstubAllGlobals(); // put the real fetch back
  localStorage.clear(); // forget any saved login token
});
