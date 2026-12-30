import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ErrorBoundary } from "./ErrorBoundary";

afterEach(() => vi.restoreAllMocks());

function Broken(): never {
  throw new Error("a bug");
}

it("shows a message instead of a white page when a component crashes", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {}); // React reports the crash too
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Something broke on this page");
  expect(screen.getByRole("button", { name: "Start again" })).toBeInTheDocument();
  expect(log).toHaveBeenCalledWith("The page crashed:", expect.any(Error), expect.any(String));
});

it("stays out of the way when nothing is wrong", () => {
  render(<ErrorBoundary>All fine</ErrorBoundary>);
  expect(screen.getByText("All fine")).toBeInTheDocument();
});
