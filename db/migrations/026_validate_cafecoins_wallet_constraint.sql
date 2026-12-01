-- Migration 025 widened the existing, previously validated entry-type check
-- without scanning the InstaFlow wallet during its deployment transaction.
-- Validate the superset constraint separately after preserving the old allowed values.
ALTER TABLE metalab_instalab_wallet_entries
  VALIDATE CONSTRAINT metalab_instalab_wallet_entry_type_cafecoins_check;
