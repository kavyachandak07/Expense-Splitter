import { Router } from 'express';
import { supabase } from '../lib/supabase.js';
import { computeBalances } from '../utils/balances.js';

const router = Router();

/**
 * GET /groups
 * Returns all groups that the authenticated user is a member of.
 */
router.get('/', async (req, res) => {
  const { data, error } = await supabase
    .from('group_members')
    .select('groups ( id, name, invite_code, created_by, created_at )')
    .eq('user_id', req.user.id);

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  const groups = (data || [])
    .map((row) => row.groups)
    .filter(Boolean)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  return res.json({ groups });
});

/**
 * POST /groups
 * Creates a new group and adds the creator as its first member.
 */
router.post('/', async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

  if (!name) {
    return res.status(400).json({ error: 'Group name is required.' });
  }

  const { data: group, error: groupError } = await supabase
    .from('groups')
    .insert({ name, created_by: req.user.id })
    .select('id, name, invite_code, created_by, created_at')
    .single();

  if (groupError) {
    return res.status(500).json({ error: groupError.message });
  }

  const { error: memberError } = await supabase
    .from('group_members')
    .insert({ group_id: group.id, user_id: req.user.id });

  if (memberError) {
    // Roll back the group row if adding the creator as a member failed
    await supabase.from('groups').delete().eq('id', group.id);
    return res.status(500).json({ error: memberError.message });
  }

  return res.status(201).json({ group });
});

/**
 * POST /groups/join
 * Joins an existing group using its 6-character invite_code.
 */
router.post('/join', async (req, res) => {
  const inviteCode =
    typeof req.body?.invite_code === 'string' ? req.body.invite_code.trim().toUpperCase() : '';

  if (!inviteCode) {
    return res.status(400).json({ error: 'Invite code is required.' });
  }

  const { data: group, error: findError } = await supabase
    .from('groups')
    .select('id, name, invite_code, created_by, created_at')
    .eq('invite_code', inviteCode)
    .maybeSingle();

  if (findError) {
    return res.status(500).json({ error: findError.message });
  }

  if (!group) {
    return res.status(404).json({ error: 'No group found with that invite code.' });
  }

  const { error: joinError } = await supabase
    .from('group_members')
    .upsert(
      { group_id: group.id, user_id: req.user.id },
      { onConflict: 'group_id,user_id', ignoreDuplicates: true }
    );

  if (joinError) {
    return res.status(500).json({ error: joinError.message });
  }

  return res.json({ group });
});

/**
 * GET /groups/:id
 * Returns group details, members, active expenses with splits, and live net balances.
 */
router.get('/:id', async (req, res) => {
  const groupId = req.params.id;

  const { data: group, error: groupError } = await supabase
    .from('groups')
    .select('id, name, invite_code, created_by, created_at')
    .eq('id', groupId)
    .maybeSingle();

  if (groupError) {
    return res.status(500).json({ error: groupError.message });
  }
  if (!group) {
    return res.status(404).json({ error: 'Group not found.' });
  }

  const { data: memberRows, error: membersError } = await supabase
    .from('group_members')
    .select('users ( id, name, email, upi_id )')
    .eq('group_id', groupId);

  if (membersError) {
    return res.status(500).json({ error: membersError.message });
  }

  const members = (memberRows || []).map((row) => row.users).filter(Boolean);
  const isMember = members.some((m) => m.id === req.user.id);
  if (!isMember) {
    return res.status(403).json({ error: 'You are not a member of this group.' });
  }

  const { data: expenses, error: expensesError } = await supabase
    .from('expenses')
    .select(
      'id, group_id, paid_by, description, amount_paise, split_type, is_deleted, created_at, updated_at, splits ( id, user_id, owed_paise )'
    )
    .eq('group_id', groupId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false });

  if (expensesError) {
    return res.status(500).json({ error: expensesError.message });
  }

  const { data: settlements, error: settlementsError } = await supabase
    .from('settlements')
    .select('id, from_user, to_user, amount_paise, is_deleted, created_at')
    .eq('group_id', groupId)
    .eq('is_deleted', false);

  if (settlementsError) {
    return res.status(500).json({ error: settlementsError.message });
  }

  const balances = computeBalances(members, expenses || [], settlements || []);

  return res.json({
    group,
    members,
    expenses: expenses || [],
    balances,
  });
});

export default router;
