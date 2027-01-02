const INR_INT_FORMATTER = new Intl.NumberFormat("en-IN");
const DECIMAL_INPUT_REGEX = /^\d+(\.\d{1,2})?$/;
export const MAX_EXPENSE_PAISE = 100_000_000;

function parseRawPaise(input) {
  const trimmed = String(input ?? "").trim();
  if (!trimmed || !DECIMAL_INPUT_REGEX.test(trimmed)) {
    return null;
  }
  const [wholeStr, fracStr = ""] = trimmed.split(".");
  const whole = Number(wholeStr);
  const frac = Number(fracStr.padEnd(2, "0"));
  const paise = whole * 100 + frac;
  return Number.isSafeInteger(paise) ? paise : null;
}

export function parseRupeesToPaise(input, { allowZero = false } = {}) {
  const paise = parseRawPaise(input);
  if (paise === null || paise > MAX_EXPENSE_PAISE) {
    return null;
  }
  if (!allowZero && paise <= 0) {
    return null;
  }
  return paise;
}

export function getAmountValidationError(input) {
  const trimmed = String(input ?? "").trim();
  if (!trimmed) {
    return "";
  }
  const paise = parseRawPaise(trimmed);
  if (paise === null || paise <= 0) {
    return "Enter a positive amount with up to 2 decimals.";
  }
  if (paise > MAX_EXPENSE_PAISE) {
    return "Amount cannot exceed ₹10,00,000.00";
  }
  return "";
}

export function paiseToInputString(paise) {
  const abs = Math.abs(Math.trunc(paise));
  const whole = Math.trunc(abs / 100);
  const rem = abs % 100;
  return `${whole}.${String(rem).padStart(2, "0")}`;
}

export function parsePercentageToBps(input) {
  const trimmed = String(input ?? "").trim();
  if (!trimmed || !DECIMAL_INPUT_REGEX.test(trimmed)) {
    return null;
  }
  const [wholeStr, fracStr = ""] = trimmed.split(".");
  const bps = Number(wholeStr) * 100 + Number(fracStr.padEnd(2, "0"));

  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10000) {
    return null;
  }
  return bps;
}

export function bpsToInputString(bps) {
  const whole = Math.trunc(bps / 100);
  const frac = bps % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0")}`;
}

export function splitEvenBps(userIds) {
  if (!userIds || userIds.length === 0) {
    return {};
  }
  const sorted = [...userIds].sort((a, b) => a - b);
  const base = Math.trunc(10000 / sorted.length);
  const rem = 10000 % sorted.length;
  const result = {};
  sorted.forEach((uid, idx) => {
    result[uid] = bpsToInputString(base + (idx < rem ? 1 : 0));
  });
  return result;
}

export function deriveBpsFromSplits(totalPaise, splits) {
  if (!totalPaise || totalPaise <= 0 || !splits || splits.length === 0) {
    return {};
  }
  const allocations = splits.map((s) => {
    const numerator = s.owed_paise * 10000;
    return {
      user_id: s.user_id,
      bps: Math.trunc(numerator / totalPaise),
      rem: numerator % totalPaise,
    };
  });
  const totalFloored = allocations.reduce((acc, row) => acc + row.bps, 0);
  let leftover = 10000 - totalFloored;

  allocations.sort((a, b) => b.rem - a.rem || a.user_id - b.user_id);
  for (let i = 0; i < leftover && i < allocations.length; i += 1) {
    allocations[i].bps += 1;
  }

  const out = {};
  allocations.forEach((row) => {
    out[row.user_id] = bpsToInputString(row.bps);
  });
  return out;
}

export function formatPaise(paise, { showSign = false } = {}) {
  const safePaise = Math.trunc(Number(paise) || 0);
  const abs = Math.abs(safePaise);
  const rupees = Math.trunc(abs / 100);
  const rem = abs % 100;
  const formatted = `${INR_INT_FORMATTER.format(rupees)}.${String(rem).padStart(2, "0")}`;

  if (safePaise < 0) {
    return `-₹${formatted}`;
  }
  if (safePaise > 0 && showSign) {
    return `+₹${formatted}`;
  }
  return `₹${formatted}`;
}

/**
 * Mirrors backend/app/services/splits.py for live UI preview only.
 * Backend remains the source of truth when creating or editing expenses.
 */
export function previewSplits(totalPaise, splitType, rows) {
  const sharesByUserId = {};
  const hasValidTotal = Number.isSafeInteger(totalPaise) && totalPaise > 0;

  if (splitType === "equal") {
    const includedIds = rows
      .filter((r) => r.included)
      .map((r) => r.user_id)
      .sort((a, b) => a - b);

    if (includedIds.length === 0) {
      return {
        valid: false,
        sharesByUserId,
        error: "Select at least one participant.",
        assignedPaise: 0,
        deltaPaise: hasValidTotal ? totalPaise : 0,
        totalBps: 0,
      };
    }

    if (!hasValidTotal) {
      return {
        valid: false,
        sharesByUserId,
        error: "",
        assignedPaise: 0,
        deltaPaise: 0,
        totalBps: 0,
      };
    }

    const base = Math.trunc(totalPaise / includedIds.length);
    const rem = totalPaise % includedIds.length;
    includedIds.forEach((uid, idx) => {
      sharesByUserId[uid] = base + (idx < rem ? 1 : 0);
    });

    return {
      valid: true,
      sharesByUserId,
      error: "",
      assignedPaise: totalPaise,
      deltaPaise: 0,
      totalBps: 0,
    };
  }

  if (splitType === "exact") {
    let assignedPaise = 0;
    let invalidInput = false;

    rows.forEach((row) => {
      const raw = String(row.amountInput ?? "").trim();
      if (!raw) {
        sharesByUserId[row.user_id] = 0;
        return;
      }
      const parsed = parseRupeesToPaise(raw, { allowZero: true });
      if (parsed === null) {
        invalidInput = true;
        sharesByUserId[row.user_id] = 0;
        return;
      }
      sharesByUserId[row.user_id] = parsed;
      assignedPaise += parsed;
    });

    const deltaPaise = hasValidTotal ? totalPaise - assignedPaise : 0;
    if (invalidInput) {
      return {
        valid: false,
        sharesByUserId,
        error: "Enter valid non-negative rupee amounts (up to 2 decimals).",
        assignedPaise,
        deltaPaise,
        totalBps: 0,
      };
    }

    return {
      valid: hasValidTotal && deltaPaise === 0,
      sharesByUserId,
      error: "",
      assignedPaise,
      deltaPaise,
      totalBps: 0,
    };
  }

  // splitType === "percentage"
  let totalBps = 0;
  let invalidPct = false;
  const entries = rows.map((row) => {
    const raw = String(row.percentageInput ?? "").trim();
    if (!raw) {
      return { user_id: row.user_id, bps: 0 };
    }
    const parsed = parsePercentageToBps(raw);
    if (parsed === null) {
      invalidPct = true;
      return { user_id: row.user_id, bps: 0 };
    }
    totalBps += parsed;
    return { user_id: row.user_id, bps: parsed };
  });

  if (invalidPct) {
    return {
      valid: false,
      sharesByUserId,
      error: "Enter valid percentages between 0 and 100 (up to 2 decimals).",
      assignedPaise: 0,
      deltaPaise: 0,
      totalBps,
    };
  }

  if (hasValidTotal && totalBps === 10000) {
    const allocations = entries.map((entry) => {
      const numerator = totalPaise * entry.bps;
      return {
        user_id: entry.user_id,
        share: Math.trunc(numerator / 10000),
        rem: numerator % 10000,
      };
    });
    const flooredSum = allocations.reduce((acc, a) => acc + a.share, 0);
    const leftover = totalPaise - flooredSum;

    // Largest Remainder Method (tie-break by ascending user_id) matching backend.
    allocations.sort((a, b) => b.rem - a.rem || a.user_id - b.user_id);
    for (let i = 0; i < leftover; i += 1) {
      allocations[i].share += 1;
    }
    allocations.forEach((a) => {
      sharesByUserId[a.user_id] = a.share;
    });
  }

  return {
    valid: hasValidTotal && totalBps === 10000,
    sharesByUserId,
    error: "",
    assignedPaise: hasValidTotal && totalBps === 10000 ? totalPaise : 0,
    deltaPaise: 0,
    totalBps,
  };
}
