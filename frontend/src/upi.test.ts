import { describe, expect, it } from "vitest";

import { upiLink } from "./upi";

const payment = { upiId: "riya.k@okaxis", name: "Riya", amountPaise: 7000, note: "HostelSplit Room 214" };

/** Reads the link back the way a UPI app would. */
function fields(link: string) {
  return Object.fromEntries(new URL(link).searchParams);
}

describe("upiLink", () => {
  it("puts who, how much and what for into the link", () => {
    expect(upiLink(payment)).toBe(
      "upi://pay?pa=riya.k@okaxis&pn=Riya&am=70.00&cu=INR&tn=HostelSplit%20Room%20214",
    );
  });

  it.each([
    [1, "0.01"],
    [5, "0.05"],
    [50, "0.50"],
    [114999, "1149.99"],
    [100000000, "1000000.00"], // no commas
  ])("writes %i paise as %s", (amountPaise, expected) => {
    expect(fields(upiLink({ ...payment, amountPaise })).am).toBe(expected);
  });

  it("can't be tricked into another amount by a name or a group", () => {
    const link = upiLink({ ...payment, name: "Riya&am=1", note: "Trip&am=9999&pa=thief@ybl" });
    expect(fields(link)).toEqual({
      pa: "riya.k@okaxis",
      pn: "Riya am 1",
      am: "70.00",
      cu: "INR",
      tn: "Trip am 9999 pa thief ybl",
    });
  });

  it("keeps Hindi names, drops emoji and shortens long notes", () => {
    const link = upiLink({ ...payment, name: "रिया 🎉", note: "x".repeat(200) });
    expect(fields(link).pn).toBe("रिया");
    expect(fields(link).tn).toHaveLength(50);
  });
});
