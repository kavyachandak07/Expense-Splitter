import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SlowServerHint } from "./SlowServerHint";

beforeEach(() => vi.useFakeTimers()); // the test moves the clock, so nobody waits five seconds
afterEach(() => vi.useRealTimers());

it("says nothing at first, and explains the wait after five seconds", () => {
  render(<SlowServerHint />);
  act(() => vi.advanceTimersByTime(4900));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(200));
  expect(screen.getByRole("status")).toHaveTextContent("waking up");
});
