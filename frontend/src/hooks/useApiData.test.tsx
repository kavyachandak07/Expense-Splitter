import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useApiData } from "./useApiData";

/** A `load` whose replies the test sends by hand, in any order. */
function slowLoad() {
  const waiting: ((data: string) => void)[] = [];
  const load = () => new Promise<string>((resolve) => waiting.push(resolve));
  return { load, reply: (request: number, data: string) => act(async () => waiting[request]!(data)) };
}

describe("useApiData", () => {
  it("keeps the old data, marked as outdated, while it loads again", async () => {
    const { load, reply } = slowLoad();
    const { result } = renderHook(() => useApiData(load));
    expect(result.current[0]).toEqual({ status: "loading" });
    await reply(0, "old");
    expect(result.current[0]).toEqual({ status: "ready", data: "old" });

    act(() => result.current[2]());
    expect(result.current[0]).toEqual({ status: "ready", data: "old", outdated: true });
    await reply(1, "new");
    expect(result.current[0]).toEqual({ status: "ready", data: "new" });
  });

  it("ignores a slow old reply that arrives after a newer one", async () => {
    const { load, reply } = slowLoad();
    const { result } = renderHook(() => useApiData(load));
    act(() => result.current[2]());
    await reply(1, "new");
    await reply(0, "old");
    await waitFor(() => expect(result.current[0]).toEqual({ status: "ready", data: "new" }));
  });
});
