-- 006: allow every scale type supported by the domain model.
ALTER TABLE user_settings DROP CONSTRAINT user_settings_scale_type_check;
ALTER TABLE user_settings ADD CONSTRAINT user_settings_scale_type_check
  CHECK (scale_type IN (
    'major',
    'natural-minor',
    'dorian',
    'phrygian',
    'lydian',
    'mixolydian',
    'locrian',
    'harmonic-minor',
    'melodic-minor',
    'major-pentatonic',
    'minor-pentatonic',
    'blues'
  ));
