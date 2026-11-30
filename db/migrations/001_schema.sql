-- PowerPlan schema v1
-- Based on the project spec (Nov 28, 2026), plus the Phase 0 patches:
--   * user_limitations.clearance_confirmed_at  -- medical clearance before plan activation
--   * profiles.readiness_flagged / readiness_answered_at  -- PAR-Q+ style readiness screen
--   * plan_exercises.duration_seconds_min/max  -- timed holds (mobility) instead of reps
--   * goal_templates.hold_seconds_min/max      -- suggested hold times for mobility
--   * profiles.units constrained to 'lb' | 'kg' (weights are always stored in kg)
-- gen_random_uuid() is built into PostgreSQL 13+, so no extension is needed.

CREATE TYPE goal_type AS ENUM ('build_muscle','strength','lose_fat','endurance','general','mobility');
CREATE TYPE experience_type AS ENUM ('beginner','intermediate','advanced');
CREATE TYPE location_type AS ENUM ('home','gym','outdoors','travel');
CREATE TYPE contra_level AS ENUM ('avoid','caution');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  goal goal_type NOT NULL DEFAULT 'general',
  experience experience_type NOT NULL DEFAULT 'beginner',
  location location_type NOT NULL DEFAULT 'home',
  days_per_week SMALLINT NOT NULL DEFAULT 3 CHECK (days_per_week BETWEEN 1 AND 7),
  session_minutes SMALLINT NOT NULL DEFAULT 45 CHECK (session_minutes BETWEEN 10 AND 240),
  units TEXT NOT NULL DEFAULT 'lb' CHECK (units IN ('lb','kg')),
  readiness_flagged BOOLEAN NOT NULL DEFAULT false,
  readiness_answered_at TIMESTAMPTZ
);

CREATE TABLE equipment (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);

CREATE TABLE user_equipment (
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  equipment_id INT REFERENCES equipment(id),
  PRIMARY KEY (user_id, equipment_id)
);

CREATE TABLE limitations (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  requires_clearance BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE user_limitations (
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  limitation_id INT REFERENCES limitations(id),
  severity SMALLINT CHECK (severity BETWEEN 1 AND 3),
  notes TEXT,
  clearance_confirmed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, limitation_id)
);

CREATE TABLE exercises (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  primary_muscle TEXT NOT NULL,
  secondary_muscles TEXT[] NOT NULL DEFAULT '{}',
  category TEXT NOT NULL,          -- strength, cardio, mobility, stretch
  mechanic TEXT,                   -- compound, isolation
  movement_pattern TEXT,           -- squat, hinge, push, pull, lunge, carry, core
  difficulty SMALLINT NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 3),
  instructions TEXT[] NOT NULL DEFAULT '{}',
  media_url TEXT,
  source TEXT,
  license TEXT
);

CREATE TABLE exercise_equipment (
  exercise_id INT REFERENCES exercises(id) ON DELETE CASCADE,
  equipment_id INT REFERENCES equipment(id),
  PRIMARY KEY (exercise_id, equipment_id)
);

CREATE TABLE exercise_contraindications (
  exercise_id INT REFERENCES exercises(id) ON DELETE CASCADE,
  limitation_id INT REFERENCES limitations(id),
  level contra_level NOT NULL,
  PRIMARY KEY (exercise_id, limitation_id)
);

CREATE TABLE exercise_alternatives (
  exercise_id INT REFERENCES exercises(id) ON DELETE CASCADE,
  alternative_id INT REFERENCES exercises(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,            -- easier, joint_friendly, no_equipment, seated
  limitation_id INT REFERENCES limitations(id),
  PRIMARY KEY (exercise_id, alternative_id, reason)
);

CREATE TABLE goal_templates (
  goal goal_type PRIMARY KEY,
  sets_min SMALLINT, sets_max SMALLINT,
  reps_min SMALLINT, reps_max SMALLINT,
  hold_seconds_min SMALLINT, hold_seconds_max SMALLINT,
  rest_seconds SMALLINT,
  cardio_minutes_week SMALLINT
);

CREATE TABLE plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  goal goal_type NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE plan_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  day_index SMALLINT NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE plan_exercises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_day_id UUID NOT NULL REFERENCES plan_days(id) ON DELETE CASCADE,
  exercise_id INT NOT NULL REFERENCES exercises(id),
  position SMALLINT NOT NULL,
  sets SMALLINT NOT NULL DEFAULT 3,
  reps_min SMALLINT, reps_max SMALLINT,
  duration_seconds_min SMALLINT, duration_seconds_max SMALLINT,
  rest_seconds SMALLINT DEFAULT 90,
  notes TEXT
);

CREATE TABLE workout_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_day_id UUID REFERENCES plan_days(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  effort_rating SMALLINT CHECK (effort_rating BETWEEN 1 AND 10),
  notes TEXT
);

CREATE TABLE set_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  exercise_id INT NOT NULL REFERENCES exercises(id),
  set_number SMALLINT NOT NULL,
  reps SMALLINT,
  weight_kg NUMERIC(6,2),
  duration_seconds INT,
  pain_flag BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE body_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  measured_on DATE NOT NULL,
  weight_kg NUMERIC(5,2),
  body_fat_pct NUMERIC(4,1),
  waist_cm NUMERIC(5,1)
);

CREATE INDEX ON set_logs (exercise_id);
CREATE INDEX ON set_logs (session_id);
CREATE INDEX ON workout_sessions (user_id, started_at);
CREATE INDEX ON plans (user_id);
CREATE INDEX ON plan_days (plan_id);
CREATE INDEX ON plan_exercises (plan_day_id);
CREATE INDEX ON body_metrics (user_id, measured_on);
