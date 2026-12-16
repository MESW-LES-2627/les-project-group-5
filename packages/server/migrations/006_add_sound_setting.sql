-- 006: save the player's chosen sound with their account settings.
-- Existing rows receive the default sound, Soft.
ALTER TABLE user_settings
  ADD COLUMN sound text NOT NULL DEFAULT 'soft'
  CHECK (sound IN ('soft', 'piano', 'guitar', 'flute', 'strings'));
