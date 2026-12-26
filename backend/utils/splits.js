function computeSplits({ splitType, amountPaise, memberIds, shares = {} }) {
  const total = Number(amountPaise);
  if (!Number.isInteger(total) || total <= 0) {
    throw new Error('amountPaise must be a positive integer');
  }
  if (!Array.isArray(memberIds) || memberIds.length === 0) {
    throw new Error('At least one member is required');
  }

  const normalizedIds = memberIds.map((id) => Number(id));
  if (normalizedIds.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new Error('memberIds must be positive integers');
  }
  if (new Set(normalizedIds).size !== normalizedIds.length) {
    throw new Error('Duplicate members are not allowed');
  }

  if (splitType === 'EQUAL') {
    const n = normalizedIds.length;
    const base = Math.floor(total / n);
    const remainder = total % n;
    return normalizedIds.map((userId, idx) => ({
      userId,
      sharePaise: base + (idx < remainder ? 1 : 0),
    }));
  }

  if (splitType === 'EXACT') {
    const result = normalizedIds.map((userId) => {
      const sharePaise = Number(shares[userId] ?? 0);
      if (!Number.isInteger(sharePaise) || sharePaise < 0) {
        throw new Error('Exact shares must be non-negative integer paise');
      }
      return { userId, sharePaise };
    });
    const sum = result.reduce((acc, r) => acc + r.sharePaise, 0);
    if (sum !== total) {
      throw new Error(`Exact splits (${sum}) must equal total (${total})`);
    }
    return result;
  }

  if (splitType === 'PERCENTAGE') {
    const pcts = normalizedIds.map((userId) => {
      const pct = Number(shares[userId] ?? 0);
      if (!Number.isFinite(pct) || pct < 0) {
        throw new Error('Percentages must be non-negative numbers');
      }
      return pct;
    });
    const pctSum = pcts.reduce((a, b) => a + b, 0);
    if (Math.abs(pctSum - 100) > 1e-6) {
      throw new Error('Percentages must sum to 100');
    }

    const raw = normalizedIds.map((userId, idx) => {
      // Round slightly to avoid float drift like 1998.9999999999998 -> 1999
      const exact = Number(((total * pcts[idx]) / 100).toFixed(10));
      const floorVal = Math.floor(exact);
      return { userId, idx, floorVal, frac: exact - floorVal };
    });

    const remainder = total - raw.reduce((a, r) => a + r.floorVal, 0);
    const order = [...raw].sort((a, b) => (b.frac - a.frac) || (a.idx - b.idx));
    for (let i = 0; i < remainder; i++) {
      order[i % order.length].floorVal += 1;
    }

    return raw.map((r) => ({ userId: r.userId, sharePaise: r.floorVal }));
  }

  throw new Error('Unsupported splitType');
}

module.exports = { computeSplits };
