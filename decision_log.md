# Expense Splitter | Decision log

- Stored money as integer paise to avoid floating-point errors.
- Used composite foreign keys so the payer, receiver and every sharer must belong to the same group.
- Added `UNIQUE (expense_id, group_id)` on expenses as the target for the shares' composite foreign key, blocking cross-group references.
- Separated `payer_id` from `created_by` so one member can log a bill another paid.
- Used `left_at` instead of deleting members, preserving their history.
- Soft-deleted expenses and payments with `deleted_at`, and excluded them from balances.
- Derived balances from expenses, shares and repayments, so there's no stored total to drift.
- Stored each final share in paise, so equal, exact and percentage splits use one balance query.
- Added `CHECK` constraints for positive amounts, non-negative shares and `payer_id <> receiver_id`.
- Indexed the foreign keys used by balance queries, verified with `EXPLAIN ANALYZE`.
