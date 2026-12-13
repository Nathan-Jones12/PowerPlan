-- Body weight tracking and BMI.
--   * profiles.height_cm: optional, asked in the questionnaire; with the latest weigh-in it gives BMI.
--   * body_metrics: one weigh-in per user per day, so logging again the same day updates it.
--     Nothing wrote to body_metrics before this migration, but duplicates are removed (keeping one
--     row per day) so the unique constraint can always be added.
ALTER TABLE profiles
  ADD COLUMN height_cm NUMERIC(4,1) CHECK (height_cm BETWEEN 90 AND 250);

DELETE FROM body_metrics a USING body_metrics b
WHERE a.user_id = b.user_id AND a.measured_on = b.measured_on AND a.id < b.id;

ALTER TABLE body_metrics
  ADD CONSTRAINT body_metrics_user_day UNIQUE (user_id, measured_on),
  ADD CONSTRAINT body_metrics_weight_range CHECK (weight_kg IS NULL OR weight_kg BETWEEN 20 AND 400);
