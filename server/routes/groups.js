import { Router } from 'express';
import { supabase } from '../lib/supabase.js';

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

export default router;
