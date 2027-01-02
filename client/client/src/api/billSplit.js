
export function distribute(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (total === 0 || weights.length === 0) return weights.map(() => 0);
  if (sum === 0) return distribute(total, weights.map(() => 1));
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  let left = total - parts.reduce((a, b) => a + b, 0);
  const order = weights
    .map((w, i) => ({ i, frac: (total * w) % sum }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) parts[order[k].i] += 1;
  return parts;
}

const chargeOf = (subtotal, spec) => {
  if (!spec || !spec.value) return 0;
  return spec.mode === "fixed" ? Math.max(0, Math.round(spec.value)) : Math.round((subtotal * spec.value) / 100);
};

export function splitBill({ people, items, tax, tip, taxPercent = 0, tipPercent = 0 }) {
  const taxSpec = tax || { mode: "percent", value: taxPercent, split: "proportional" };
  const tipSpec = tip || { mode: "percent", value: tipPercent, split: "proportional" };

  const own = new Map(people.map((p) => [p.id, 0]));
  let subtotal = 0;
  for (const item of items) {
    const sharers = item.sharedBy.filter((id) => own.has(id));
    if (!item.price || sharers.length === 0) continue;
    const parts = distribute(item.price, sharers.map(() => 1));
    sharers.forEach((id, i) => own.set(id, own.get(id) + parts[i]));
    subtotal += item.price;
  }
  const taxTotal = chargeOf(subtotal, taxSpec);
  const tipTotal = chargeOf(subtotal, tipSpec);
  const ordered = people.map((p) => own.get(p.id));
  const weightsFor = (spec) => (spec.split === "equal" ? people.map(() => 1) : ordered);
  const taxParts = distribute(taxTotal, weightsFor(taxSpec));
  const tipParts = distribute(tipTotal, weightsFor(tipSpec));
  const rows = people.map((p, i) => ({
    id: p.id,
    name: p.name,
    items: ordered[i],
    tax: taxParts[i],
    tip: tipParts[i],
    total: ordered[i] + taxParts[i] + tipParts[i],
  }));
  return { subtotal, tax: taxTotal, tip: tipTotal, total: subtotal + taxTotal + tipTotal, rows };
}