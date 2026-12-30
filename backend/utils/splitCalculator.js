const MAX_PAISE = Number.MAX_SAFE_INTEGER;

/**
 * Parses a decimal rupee amount (number or numeric string with up to 2 decimals)
 * into exact integer paise without floating-point rounding drift.
 * Example: "19.99" -> 1999, 100 -> 10000.
 */
function rupeesToPaise(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) {
      throw new Error('Amount must be a non-negative finite number.');
    }
    input = String(input);
  }
  if (typeof input !== 'string') {
    throw new Error('Amount must be a number or numeric string.');
  }

  const trimmed = input.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    throw new Error('Amount must be a valid non-negative number with at most 2 decimal places.');
  }

  const rupees = Number(match[1]);
  const paisePart = Number((match[2] || '').padEnd(2, '0'));
  const total = rupees * 100 + paisePart;

  if (!Number.isSafeInteger(total) || total > MAX_PAISE) {
    throw new Error('Amount exceeds supported range.');
  }
  return total;
}

/**
 * Parses a percentage (0 to 100, up to 2 decimal places) into integer basis points
 * where 100.00% = 10000 bps.
 */
function percentToBps(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) {
      throw new Error('Percentage must be a non-negative finite number.');
    }
    input = String(input);
  }
  if (typeof input !== 'string') {
    throw new Error('Percentage must be a number or numeric string.');
  }

  const trimmed = input.trim();
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    throw new Error('Percentage must be a valid number with at most 2 decimal places.');
  }

  const whole = Number(match[1]);
  const frac = Number((match[2] || '').padEnd(2, '0'));
  const bps = whole * 100 + frac;

  if (bps < 0 || bps > 10000) {
    throw new Error('Percentage must be between 0 and 100.');
  }
  return bps;
}

function createBadRequestError(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

/**
 * Computes validated integer-paise expense splits for EQUAL, EXACT, or PERCENTAGE modes.
 * Guarantees SUM(share_paise) === amountPaise.
 *
 * @param {object} params
 * @param {number} params.amountPaise - Total expense in integer paise (> 0)
 * @param {'EQUAL'|'EXACT'|'PERCENTAGE'} params.splitType
 * @param {number[]} [params.participantIds] - Used for EQUAL splits
 * @param {Array<{user_id:number, amount_paise?:number, percentage?:number|string, percentage_bps?:number}>} [params.splits]
 * @param {Set<number>} params.validMemberIds - Set of user IDs belonging to the group
 * @returns {Array<{user_id: number, share_paise: number, percentage_bps: number|null}>}
 */
function calculateSplits({ amountPaise, splitType, participantIds, splits, validMemberIds }) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw createBadRequestError('Total amount_paise must be a positive integer.');
  }

  if (!['EQUAL', 'EXACT', 'PERCENTAGE'].includes(splitType)) {
    throw createBadRequestError('split_type must be EQUAL, EXACT, or PERCENTAGE.');
  }

  if (splitType === 'EQUAL') {
    const rawIds =
      Array.isArray(participantIds) && participantIds.length > 0
        ? participantIds
        : Array.isArray(splits)
          ? splits.map((s) => s.user_id)
          : [];

    if (rawIds.length === 0) {
      throw createBadRequestError('At least one participant is required for an EQUAL split.');
    }

    const seen = new Set();
    const uniqueIds = [];
    for (const rawId of rawIds) {
      const userId = Number(rawId);
      if (!Number.isInteger(userId) || userId <= 0) {
        throw createBadRequestError('Participant user_id must be a positive integer.');
      }
      if (!validMemberIds.has(userId)) {
        throw createBadRequestError(`User ${userId} is not a member of this group.`);
      }
      if (seen.has(userId)) {
        throw createBadRequestError('Duplicate participant user_id in split.');
      }
      seen.add(userId);
      uniqueIds.push(userId);
    }

    const count = uniqueIds.length;
    const baseShare = Math.floor(amountPaise / count);
    const remainder = amountPaise % count;

    return uniqueIds.map((userId, index) => ({
      user_id: userId,
      share_paise: baseShare + (index < remainder ? 1 : 0),
      percentage_bps: null,
    }));
  }

  if (!Array.isArray(splits) || splits.length === 0) {
    throw createBadRequestError(`splits array is required for ${splitType} split.`);
  }

  const seen = new Set();
  for (const item of splits) {
    const userId = Number(item && item.user_id);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw createBadRequestError('Each split entry must have a valid user_id.');
    }
    if (!validMemberIds.has(userId)) {
      throw createBadRequestError(`User ${userId} is not a member of this group.`);
    }
    if (seen.has(userId)) {
      throw createBadRequestError('Duplicate user_id found in splits.');
    }
    seen.add(userId);
  }

  if (splitType === 'EXACT') {
    let sum = 0;
    const normalized = splits.map((item) => {
      const userId = Number(item.user_id);
      const sharePaise = Number(item.amount_paise ?? item.share_paise);
      if (!Number.isSafeInteger(sharePaise) || sharePaise < 0) {
        throw createBadRequestError('Exact split share must be a non-negative integer in paise.');
      }
      sum += sharePaise;
      return {
        user_id: userId,
        share_paise: sharePaise,
        percentage_bps: null,
      };
    });

    if (sum !== amountPaise) {
      throw createBadRequestError(
        `Exact splits sum (${sum} paise) must equal total amount (${amountPaise} paise).`
      );
    }

    return normalized;
  }

  // PERCENTAGE: validate total bps === 10000 and distribute rounding remainder via Largest Remainder Method
  // Use BigInt for intermediate products so large safe-integer amounts never overflow.
  let totalBps = 0;
  const amountBig = BigInt(amountPaise);
  const entries = splits.map((item, index) => {
    const userId = Number(item.user_id);
    let bps;
    if (item.percentage_bps !== undefined && item.percentage_bps !== null) {
      bps = Number(item.percentage_bps);
      if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
        throw createBadRequestError('percentage_bps must be an integer between 0 and 10000.');
      }
    } else if (item.percentage !== undefined && item.percentage !== null) {
      try {
        bps = percentToBps(item.percentage);
      } catch (err) {
        throw createBadRequestError(err.message);
      }
    } else {
      throw createBadRequestError('Each percentage split must provide percentage or percentage_bps.');
    }

    totalBps += bps;
    const numerator = amountBig * BigInt(bps);
    const baseShare = Number(numerator / 10000n);
    const remainder = numerator % 10000n;

    return {
      index,
      user_id: userId,
      percentage_bps: bps,
      share_paise: baseShare,
      remainder,
    };
  });

  if (totalBps !== 10000) {
    throw createBadRequestError(
      `Percentage splits must total 100% (currently ${(totalBps / 100).toFixed(2)}%).`
    );
  }

  const allocated = entries.reduce((acc, e) => acc + e.share_paise, 0);
  const remainingPaise = amountPaise - allocated;

  if (remainingPaise > 0) {
    const byLargestRemainder = [...entries].sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder > a.remainder ? 1 : -1;
      return a.index - b.index;
    });
    for (let i = 0; i < remainingPaise; i += 1) {
      byLargestRemainder[i].share_paise += 1;
    }
  }

  return entries.map(({ user_id, share_paise, percentage_bps }) => ({
    user_id,
    share_paise,
    percentage_bps,
  }));
}

module.exports = {
  rupeesToPaise,
  percentToBps,
  calculateSplits,
};
