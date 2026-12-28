import { Router } from 'express';
import { supabase } from '../lib/supabase.js';
import { calculateSplits } from '../utils/splits.js';

const router = Router({ mergeParams: true });

async function getGroupMemberIds(groupId) {
  const { data, error } = await supabase
    .from('group_members')
    .select('user_id')
    .eq('group_id', groupId);

  if (error) throw new Error(error.message);
  return new Set((data || []).map((row) => row.user_id));
}

function validateExpensePayload(body, memberIds) {
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  if (!description) {
    return { error: 'Description is required.' };
  }

  const amountPaise = body?.amount_paise;
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    return { error: 'amount_paise must be a positive integer.' };
  }

  const paidBy = body?.paid_by;
  if (!paidBy || !memberIds.has(paidBy)) {
    return { error: 'paid_by must be a member of this group.' };
  }

  const splitType = body?.split_type;
  const participants = body?.participants;

  let splits;
  try {
    splits = calculateSplits(splitType, amountPaise, participants);
  } catch (err) {
    return { error: err.message };
  }

  for (const split of splits) {
    if (!memberIds.has(split.user_id)) {
      return { error: 'All participants must be members of this group.' };
    }
  }

  return { description, amountPaise, paidBy, splitType, splits };
}

/**
 * POST /groups/:id/expenses
 * Creates an expense and its splits, rolling back the expense if splits fail to save.
 */
router.post('/', async (req, res) => {
  const groupId = req.params.id;

  let memberIds;
  try {
    memberIds = await getGroupMemberIds(groupId);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }

  if (!memberIds.has(req.user.id)) {
    return res.status(403).json({ error: 'You are not a member of this group.' });
  }

  const parsed = validateExpensePayload(req.body, memberIds);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { data: expense, error: expenseError } = await supabase
    .from('expenses')
    .insert({
      group_id: groupId,
      paid_by: parsed.paidBy,
      description: parsed.description,
      amount_paise: parsed.amountPaise,
      split_type: parsed.splitType,
    })
    .select('id, group_id, paid_by, description, amount_paise, split_type, is_deleted, created_at, updated_at')
    .single();

  if (expenseError) {
    return res.status(500).json({ error: expenseError.message });
  }

  const splitRows = parsed.splits.map((s) => ({
    expense_id: expense.id,
    user_id: s.user_id,
    owed_paise: s.owed_paise,
  }));

  const { data: insertedSplits, error: splitsError } = await supabase
    .from('splits')
    .insert(splitRows)
    .select('id, expense_id, user_id, owed_paise');

  if (splitsError) {
    await supabase.from('expenses').delete().eq('id', expense.id);
    return res.status(500).json({ error: splitsError.message });
  }

  return res.status(201).json({
    expense: { ...expense, splits: insertedSplits },
  });
});

/**
 * PUT /groups/:id/expenses/:expenseId
 * Updates an existing expense and replaces its splits.
 */
router.put('/:expenseId', async (req, res) => {
  const { id: groupId, expenseId } = req.params;

  let memberIds;
  try {
    memberIds = await getGroupMemberIds(groupId);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }

  if (!memberIds.has(req.user.id)) {
    return res.status(403).json({ error: 'You are not a member of this group.' });
  }

  const { data: existing, error: existingError } = await supabase
    .from('expenses')
    .select('id')
    .eq('id', expenseId)
    .eq('group_id', groupId)
    .eq('is_deleted', false)
    .maybeSingle();

  if (existingError) {
    return res.status(500).json({ error: existingError.message });
  }
  if (!existing) {
    return res.status(404).json({ error: 'Expense not found.' });
  }

  const parsed = validateExpensePayload(req.body, memberIds);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { data: updatedExpense, error: updateError } = await supabase
    .from('expenses')
    .update({
      paid_by: parsed.paidBy,
      description: parsed.description,
      amount_paise: parsed.amountPaise,
      split_type: parsed.splitType,
      updated_at: new Date().toISOString(),
    })
    .eq('id', expenseId)
    .select('id, group_id, paid_by, description, amount_paise, split_type, is_deleted, created_at, updated_at')
    .single();

  if (updateError) {
    return res.status(500).json({ error: updateError.message });
  }

  const { error: deleteSplitsError } = await supabase
    .from('splits')
    .delete()
    .eq('expense_id', expenseId);

  if (deleteSplitsError) {
    return res.status(500).json({ error: deleteSplitsError.message });
  }

  const splitRows = parsed.splits.map((s) => ({
    expense_id: expenseId,
    user_id: s.user_id,
    owed_paise: s.owed_paise,
  }));

  const { data: insertedSplits, error: insertSplitsError } = await supabase
    .from('splits')
    .insert(splitRows)
    .select('id, expense_id, user_id, owed_paise');

  if (insertSplitsError) {
    return res.status(500).json({ error: insertSplitsError.message });
  }

  return res.json({
    expense: { ...updatedExpense, splits: insertedSplits },
  });
});

/**
 * DELETE /groups/:id/expenses/:expenseId
 * Soft-deletes an expense so it no longer affects balances.
 */
router.delete('/:expenseId', async (req, res) => {
  const { id: groupId, expenseId } = req.params;

  let memberIds;
  try {
    memberIds = await getGroupMemberIds(groupId);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }

  if (!memberIds.has(req.user.id)) {
    return res.status(403).json({ error: 'You are not a member of this group.' });
  }

  const { data, error } = await supabase
    .from('expenses')
    .update({ is_deleted: true, updated_at: new Date().toISOString() })
    .eq('id', expenseId)
    .eq('group_id', groupId)
    .eq('is_deleted', false)
    .select('id')
    .maybeSingle();

  if (error) {
    return res.status(500).json({ error: error.message });
  }
  if (!data) {
    return res.status(404).json({ error: 'Expense not found.' });
  }

  return res.json({ deleted: true, id: expenseId });
});

export default router;
