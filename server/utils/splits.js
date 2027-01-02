/**
 * Split-calculation utilities.
 * All monetary values are integer paise (₹1 = 100 paise) so balances always sum to zero.
 */

function assertValidAmount(amountPaise) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new Error('amountPaise must be a positive integer.');
  }
}

function assertUniqueUsers(userIds) {
  if (!Array.isArray(userIds) || userIds.length === 0) {
    throw new Error('At least one participant is required.');
  }
  const unique = new Set(userIds);
  if (unique.size !== userIds.length) {
    throw new Error('Duplicate participants are not allowed.');
  }
}

/**
 * Splits amountPaise equally among userIds.
 * Leftover paise from integer division are distributed +1 paise one by one.
 * Example: 10000 paise among 3 users -> [3334, 3333, 3333].
 */
export function splitEqual(amountPaise, userIds) {
  assertValidAmount(amountPaise);
  assertUniqueUsers(userIds);

  const count = userIds.length;
  const base = Math.floor(amountPaise / count);
  const remainder = amountPaise % count;

  return userIds.map((userId, index) => ({
    user_id: userId,
    owed_paise: base + (index < remainder ? 1 : 0),
  }));
}

/**
 * Validates and normalizes exact paise splits.
 * Each item in shares must be { user_id, owed_paise } with non-negative integer owed_paise,
 * and the sum must equal amountPaise.
 */
export function splitExact(amountPaise, shares) {
  assertValidAmount(amountPaise);
  if (!Array.isArray(shares) || shares.length === 0) {
    throw new Error('At least one participant is required.');
  }
  assertUniqueUsers(shares.map((s) => s.user_id));

  let total = 0;
  const normalized = shares.map((share) => {
    if (!Number.isInteger(share.owed_paise) || share.owed_paise < 0) {
      throw new Error('Each exact share must be a non-negative integer.');
    }
    total += share.owed_paise;
    return {
      user_id: share.user_id,
      owed_paise: share.owed_paise,
    };
  });

  if (total !== amountPaise) {
    throw new Error(`Exact splits sum to ${total} paise, expected ${amountPaise} paise.`);
  }

  return normalized;
}

/**
 * Splits amountPaise by percentages.
 * Each item in shares must be { user_id, percentage } where percentages sum to 100.
 * Floors each share and distributes any leftover paise +1 at a time among non-zero shares.
 */
export function splitPercentage(amountPaise, shares) {
  assertValidAmount(amountPaise);
  if (!Array.isArray(shares) || shares.length === 0) {
    throw new Error('At least one participant is required.');
  }
  assertUniqueUsers(shares.map((s) => s.user_id));

  let totalPct = 0;
  for (const share of shares) {
    if (typeof share.percentage !== 'number' || !Number.isFinite(share.percentage) || share.percentage < 0) {
      throw new Error('Each percentage must be a non-negative number.');
    }
    totalPct += share.percentage;
  }

  if (Math.abs(totalPct - 100) > 0.01) {
    throw new Error(`Percentages must sum to 100 (got ${totalPct}).`);
  }

  const results = shares.map((share) => ({
    user_id: share.user_id,
    percentage: share.percentage,
    owed_paise: Math.floor((amountPaise * share.percentage) / 100),
  }));

  const currentSum = results.reduce((sum, item) => sum + item.owed_paise, 0);
  let remainder = amountPaise - currentSum;

  // Distribute leftover paise only to participants with a positive percentage
  let i = 0;
  while (remainder > 0) {
    if (results[i % results.length].percentage > 0) {
      results[i % results.length].owed_paise += 1;
      remainder -= 1;
    }
    i += 1;
  }

  return results.map(({ user_id, owed_paise }) => ({ user_id, owed_paise }));
}

/**
 * Unified entry point for computing splits based on splitType.
 */
export function calculateSplits(splitType, amountPaise, participants) {
  switch (splitType) {
    case 'equal':
      return splitEqual(amountPaise, participants);
    case 'exact':
      return splitExact(amountPaise, participants);
    case 'percentage':
      return splitPercentage(amountPaise, participants);
    default:
      throw new Error(`Unsupported split_type: ${splitType}`);
  }
}
