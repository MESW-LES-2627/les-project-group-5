-- 007: the sound the player chose in Settings (US-E7-04).
-- Run by hand after 006 (see docs/adr/001-database-choice.md). Never edit it after it has been run.
--
-- The values are the fixed ids of SoundPreset (domain). Accounts that saved settings before the Sound option
-- existed get 'soft', the default, so they keep the sound they had.
ALTER TABLE user_settings
  ADD COLUMN sound text NOT NULL DEFAULT 'soft'
    CONSTRAINT user_settings_sound_check CHECK (sound IN ('soft', 'piano', 'guitar', 'flute', 'strings'));
