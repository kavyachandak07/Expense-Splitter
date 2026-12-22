import { describe, expect, it } from "vitest";

import { aman, karan, riya } from "../test/renderApp";
import { capitalised, makeNameOf } from "./names";

describe("makeNameOf", () => {
  it("calls me 'you' and everyone else by name", () => {
    const nameOf = makeNameOf([aman, riya], aman.id);
    expect(capitalised(nameOf(aman.id))).toBe("You");
    expect(nameOf(riya.id)).toBe("Riya");
  });

  it("adds the email when two people share a name", () => {
    const otherRiya = { id: 9, name: "Riya", email: "riya2@example.com" };
    const nameOf = makeNameOf([aman, riya, otherRiya], aman.id);
    expect(nameOf(9)).toBe("Riya (riya2@example.com)");
    expect(nameOf(riya.id)).toBe("Riya (riya@example.com)");
  });

  it("copes with someone who joined after the page was loaded", () => {
    expect(makeNameOf([aman], aman.id)(karan.id)).toBe("a new member");
  });
});
