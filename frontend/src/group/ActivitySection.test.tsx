import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Activity } from "../api/types";
import { saveFile } from "../saveFile";
import { aman, riya } from "../test/renderApp";
import { openRoom214 } from "../test/room214";

vi.mock("../saveFile"); // the pretend browser can't download
beforeEach(() => vi.mocked(saveFile).mockClear());

function added(id: number): Activity {
  return {
    id,
    kind: "expense_added",
    actor_id: riya.id,
    description: `Chai ${id}`,
    amount_paise: 4000,
    old_amount_paise: null,
    payer_id: riya.id,
    person_id: null,
    created_at: "2026-12-24T14:30:00Z",
  };
}

const newestFirst = (count: number) => Array.from({ length: count }, (_, index) => added(count - index));

async function historyLines(): Promise<string[]> {
  const list = await screen.findByRole("list", { name: "Activity" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.firstChild!.textContent!);
}

describe("the history", () => {
  it("shows the newest line first", async () => {
    openRoom214({ "GET /groups/5/activity": { body: newestFirst(2) } });
    expect(await historyLines()).toEqual(['Riya added "Chai 2" (₹40.00)', 'Riya added "Chai 1" (₹40.00)']);
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
  });

  it("shows older lines when asked", async () => {
    const all = newestFirst(12);
    let asked = 0;
    const { user } = openRoom214({
      // 10 lines at first, as many as asked for. The second time all 12, fewer than asked for.
      "GET /groups/5/activity": () => ({ body: asked++ === 0 ? all.slice(0, 10) : all }),
    });
    expect(await historyLines()).toHaveLength(10);
    await user.click(screen.getByRole("button", { name: "Show older" }));
    await waitFor(async () => expect(await historyLines()).toHaveLength(12));
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
  });

  it("gets a new line after a change", async () => {
    let lines = newestFirst(1);
    const expense = {
      id: 11,
      description: "Chai 2",
      amount_paise: 4000,
      paid_by_id: aman.id,
      split_type: "equal",
      splits: [],
      created_by_id: aman.id,
      created_at: "2026-12-24T14:30:00Z",
      updated_at: "2026-12-24T14:30:00Z",
    };
    const { user } = openRoom214({
      "GET /groups/5/activity": () => ({ body: lines }),
      "POST /groups/5/expenses": () => {
        lines = newestFirst(2);
        return { status: 201, body: expense };
      },
    });
    expect(await historyLines()).toHaveLength(1);
    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.type(screen.getByLabelText("What was it for?"), "Chai 2");
    await user.type(screen.getByLabelText("Amount (₹)"), "40");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(async () => expect(await historyLines()).toHaveLength(2));
  });
});

describe("the export", () => {
  it("downloads the file under the group's name, with the login token", async () => {
    const { api, user } = openRoom214({ "GET /groups/5/export.csv": { body: "Date,Type" } });
    await user.click(await screen.findByRole("button", { name: "Download CSV" }));
    await waitFor(() => expect(saveFile).toHaveBeenCalledWith(expect.anything(), "HostelSplit Room 214.csv"));
    const request = api.calls.find((call) => call.path.endsWith("export.csv"))!;
    expect(request.headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("explains when it fails", async () => {
    const { user } = openRoom214({ "GET /groups/5/export.csv": { status: 500, body: null } });
    await user.click(await screen.findByRole("button", { name: "Download CSV" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("error 500");
    expect(saveFile).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeEnabled();
  });
});
