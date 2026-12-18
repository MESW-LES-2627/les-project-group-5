-- 008: save the player's chosen sound with their account settings (US-E6-02).
-- Run by hand after 007 (see docs/adr/001-database-choice.md). Never edit it after it has been run.
--
-- Existing rows receive the default sound, Soft.
ALTER TABLE user_settings
  ADD COLUMN sound text NOT NULL DEFAULT 'soft'
  CHECK (sound IN ('soft', 'piano', 'guitar', 'flute', 'strings'));
