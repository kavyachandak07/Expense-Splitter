-- Existing settlements were recorded before receiver confirmation existed.
-- Preserve them as confirmed so historical balances remain unchanged.
UPDATE "Settlement"
SET "status" = 'CONFIRMED'
WHERE "status" = 'PENDING';
