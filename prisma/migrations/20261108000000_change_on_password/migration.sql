-- Tokens are now stored hashed and scoped to a purpose.
-- Outstanding tokens (1h lifetime) are invalidated: they were stored in plain text.
DELETE FROM "PasswordResetToken";

ALTER TABLE "PasswordResetToken"
  ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'PASSWORD_RESET';