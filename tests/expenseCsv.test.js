import test from 'node:test'
import assert from 'node:assert/strict'
import { expenseCsv } from '../src/expenseCsv.js'

test('exports a single bill with exact paise, IST date and quoted fields', () => {
  const groups = [{ id: 'g', name: 'Mess, A', group_members: [{ user_id: 'a', label: 'You' }] }]
  const bill = { group_id: 'g', created_at: '2026-12-31T20:00:00Z', description: 'Tea "special"',
    paid_by: 'a', amount_paise: 1005, split_type: 'equal', splits: [{ user_id: 'a', amount_paise: 1005 }] }
  const csv = expenseCsv([bill], groups)
  assert.equal(csv.split('\r\n')[1], '"01/01/2027","Mess, A","Tea ""special""","You","10.05","equal","You: 10.05"')
  assert.match(expenseCsv([{ ...bill, description: ' =1+2' }], groups), /"' =1\+2"/)
})
