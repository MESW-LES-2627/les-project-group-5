-- 006: what plays the instrument, the hand or the head (US-E7-03).
-- Run by hand after 005 (see docs/adr/001-database-choice.md). Never edit it after it has been run.
--
-- Accounts that saved settings before head mode existed get 'hand', the default, so they keep playing as before.
ALTER TABLE user_settings
  ADD COLUMN play_with text NOT NULL DEFAULT 'hand'
    CONSTRAINT user_settings_play_with_check CHECK (play_with IN ('hand', 'head'));
