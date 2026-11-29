-- 004: store the settings with the same values the code uses (US-E5-07).
-- Run by hand after 003 (see docs/adr/001-database-choice.md). Never edit it after it has been run.
--
-- 002 wrote two values with "_", but the code saves them with "-" ('pad-grid', 'natural-minor').
-- With the same values everywhere, nothing has to translate them between the code and the database.
-- No account had saved settings yet when this was written, so no row needs changing; the UPDATEs are
-- only there in case some row exists.

ALTER TABLE user_settings DROP CONSTRAINT user_settings_layout_check;
UPDATE user_settings SET layout = 'pad-grid' WHERE layout = 'pad_grid';
ALTER TABLE user_settings ADD CONSTRAINT user_settings_layout_check CHECK (layout IN ('pad-grid', 'piano'));

ALTER TABLE user_settings DROP CONSTRAINT user_settings_scale_type_check;
UPDATE user_settings SET scale_type = 'natural-minor' WHERE scale_type = 'natural_minor';
ALTER TABLE user_settings ADD CONSTRAINT user_settings_scale_type_check
  CHECK (scale_type IN ('major', 'natural-minor'));

-- A "real" keeps only about 7 digits, so 0.3 came back as 0.30000001192092896.
-- "double precision" gives back exactly the number JavaScript sent.
ALTER TABLE user_settings ALTER COLUMN sensitivity TYPE double precision;
