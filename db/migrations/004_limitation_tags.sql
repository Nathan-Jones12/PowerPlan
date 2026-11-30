-- Hand-made limitation tags (loaded from db/tags/*.csv by scripts/seed-tags.ts).

-- The warning text shown on a "caution" badge, e.g. "Deep knee bend; try a shallower range".
ALTER TABLE exercise_contraindications ADD COLUMN note TEXT;

-- Whether an exercise has been checked against every limitation:
--   NULL = not tagged yet, 'draft' = tagged but not yet reviewed, 'reviewed' = signed off.
-- Untagged exercises have no contraindication rows, which is NOT the same as "fine for everyone",
-- so the forMe filter can hide them for users with limitations.
ALTER TABLE exercises ADD COLUMN tag_status TEXT CHECK (tag_status IN ('draft','reviewed'));

-- Machine-readable keys so CSVs and code don't depend on display names.
ALTER TABLE limitations ADD COLUMN key TEXT;
UPDATE limitations SET key = CASE name
  WHEN 'knee pain' THEN 'knee'
  WHEN 'lower back pain' THEN 'lower_back'
  WHEN 'shoulder issues' THEN 'shoulder'
  WHEN 'wrist pain' THEN 'wrist'
  WHEN 'pregnancy' THEN 'pregnancy'
  WHEN 'limited mobility / seated only' THEN 'seated'
  WHEN 'high blood pressure or heart condition' THEN 'heart'
  WHEN 'recent surgery' THEN 'surgery'
END;
ALTER TABLE limitations ALTER COLUMN key SET NOT NULL;
ALTER TABLE limitations ADD CONSTRAINT limitations_key_unique UNIQUE (key);

ALTER TABLE exercise_alternatives
  ADD CONSTRAINT exercise_alternatives_reason_check
  CHECK (reason IN ('easier','joint_friendly','no_equipment','seated'));
ALTER TABLE exercise_alternatives
  ADD CONSTRAINT exercise_alternatives_not_self CHECK (exercise_id <> alternative_id);
