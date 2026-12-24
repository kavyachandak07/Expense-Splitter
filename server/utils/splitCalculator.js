class SplitValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SplitValidationError';
    this.statusCode = 400;
  }
}

const VALID_SPLIT_TYPES = new Set(['EQUAL', 'EXACT', 'PERCENTAGE']);

/**
 * Parses a positive rupee value (number or string with up to 2 decimals) into integer paise.
 */
function rupeesToPaise(value) {
  const str = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new SplitValidationError('Amount must be a positive number with at most 2 decimal places');
  }
  const [whole, frac = ''] = str.split('.');
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise <= 0) {
    throw new SplitValidationError('Amount must be greater than zero');
  }
  return paise;
}

/**
 * Parses a non-negative integer paise value.
 */
function parseNonNegativePaise(value, label = 'Share amount') {
  if (!Number.isInteger(value) || value < 0) {
    throw new SplitValidationError(`${label} must be a non-negative integer in paise`);
  }
  return value;
}

function parsePercentageToBasisPoints(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new SplitValidationError('Each percentage must be between 0 and 100');
  }
  const basisPoints = Math.round(num * 100);
  if (Math.abs(num * 100 - basisPoints) > 1e-6) {
    throw new SplitValidationError('Percentages can have at most 2 decimal places');
  }
  return basisPoints;
}

function assertUniqueUserIds(entries, getUserId) {
  const seen = new Set();
  for (const entry of entries) {
    const userId = Number(getUserId(entry));
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new SplitValidationError('Invalid participant user ID');
    }
    if (seen.has(userId)) {
      throw new SplitValidationError('Duplicate participant in split');
    }
    seen.add(userId);
  }
}

/**
 * Computes deterministic integer-paise splits for EQUAL, EXACT, and PERCENTAGE modes.
 *
 * @param {object} params
 * @param {number} params.totalPaise - Positive integer total amount in paise.
 * @param {'EQUAL'|'EXACT'|'PERCENTAGE'} params.splitType
 * @param {number[]} [params.participants] - Required for EQUAL.
 * @param {Array<{userId: number, amountPaise: number}>} [params.exactShares] - Required for EXACT.
 * @param {Array<{userId: number, percentage: number}>} [params.percentages] - Required for PERCENTAGE.
 * @returns {Array<{userId: number, amountPaise: number, percentage: number|null}>}
 */
function computeSplits({
  totalPaise,
  splitType,
  participants = [],
  exactShares = [],
  percentages = [],
}) {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
    throw new SplitValidationError('Total amount must be a positive integer in paise');
  }
  if (!VALID_SPLIT_TYPES.has(splitType)) {
    throw new SplitValidationError('splitType must be EQUAL, EXACT, or PERCENTAGE');
  }

  if (splitType === 'EQUAL') {
    if (!Array.isArray(participants) || participants.length === 0) {
      throw new SplitValidationError('Select at least one participant for an equal split');
    }
    assertUniqueUserIds(participants, (id) => id);

    const sortedIds = participants.map(Number).sort((a, b) => a - b);
    const base = Math.floor(totalPaise / sortedIds.length);
    const remainder = totalPaise % sortedIds.length;

    return sortedIds.map((userId, index) => ({
      userId,
      amountPaise: base + (index < remainder ? 1 : 0),
      percentage: null,
    }));
  }

  if (splitType === 'EXACT') {
    if (!Array.isArray(exactShares) || exactShares.length === 0) {
      throw new SplitValidationError('Provide exact shares for at least one participant');
    }
    assertUniqueUserIds(exactShares, (entry) => entry?.userId);

    const normalized = exactShares
      .map((entry) => ({
        userId: Number(entry.userId),
        amountPaise: parseNonNegativePaise(entry.amountPaise, 'Exact share'),
        percentage: null,
      }))
      .sort((a, b) => a.userId - b.userId);

    const sum = normalized.reduce((acc, item) => acc + item.amountPaise, 0);
    if (sum !== totalPaise) {
      throw new SplitValidationError(
        `Exact shares (${sum} paise) must sum to the expense total (${totalPaise} paise)`
      );
    }
    return normalized;
  }

  // PERCENTAGE
  if (!Array.isArray(percentages) || percentages.length === 0) {
    throw new SplitValidationError('Provide percentage shares for at least one participant');
  }
  assertUniqueUserIds(percentages, (entry) => entry?.userId);

  const items = percentages
    .map((entry) => {
      const basisPoints = parsePercentageToBasisPoints(entry.percentage);
      const raw = totalPaise * basisPoints;
      return {
        userId: Number(entry.userId),
        basisPoints,
        floorPaise: Math.floor(raw / 10000),
        fracRemainder: raw % 10000,
      };
    })
    .sort((a, b) => a.userId - b.userId);

  const totalBasisPoints = items.reduce((acc, item) => acc + item.basisPoints, 0);
  if (totalBasisPoints !== 10000) {
    throw new SplitValidationError('Percentages must sum to exactly 100%');
  }

  const floorSum = items.reduce((acc, item) => acc + item.floorPaise, 0);
  let leftover = totalPaise - floorSum;

  // Distribute remaining paise deterministically to largest fractional remainders (tie-break by ascending userId)
  const byRemainder = [...items].sort((a, b) => {
    if (b.fracRemainder !== a.fracRemainder) {
      return b.fracRemainder - a.fracRemainder;
    }
    return a.userId - b.userId;
  });

  const extraByUser = new Map();
  for (let i = 0; i < leftover; i += 1) {
    const target = byRemainder[i];
    extraByUser.set(target.userId, (extraByUser.get(target.userId) || 0) + 1);
  }

  return items.map((item) => ({
    userId: item.userId,
    amountPaise: item.floorPaise + (extraByUser.get(item.userId) || 0),
    percentage: Number((item.basisPoints / 100).toFixed(2)),
  }));
}

module.exports = {
  SplitValidationError,
  rupeesToPaise,
  computeSplits,
};
