-- Reference data: equipment, limitations and goal defaults.
-- Goal defaults are common starting points and must be reviewed by a coach before launch.

INSERT INTO equipment (name) VALUES
  ('bodyweight'),
  ('dumbbells'),
  ('resistance bands'),
  ('kettlebell'),
  ('barbell'),
  ('bench'),
  ('pull-up bar'),
  ('machines'),
  ('cable station'),
  ('cardio machine');

INSERT INTO limitations (name, description, requires_clearance) VALUES
  ('knee pain', 'Pain or discomfort in one or both knees', false),
  ('lower back pain', 'Pain or stiffness in the lower back', false),
  ('shoulder issues', 'Pain, instability or limited range in the shoulder', false),
  ('wrist pain', 'Pain when loading or bending the wrist', false),
  ('pregnancy', 'Currently pregnant', true),
  ('limited mobility / seated only', 'Needs exercises that can be done seated or with limited movement', false),
  ('high blood pressure or heart condition', 'Diagnosed high blood pressure or a heart condition', true),
  ('recent surgery', 'Surgery within the last few months', true);

-- rest_seconds is a single default per goal (the spec's ranges are shown in the UI copy).
INSERT INTO goal_templates
  (goal, sets_min, sets_max, reps_min, reps_max, hold_seconds_min, hold_seconds_max, rest_seconds, cardio_minutes_week)
VALUES
  ('build_muscle', 3, 4,  8, 12, NULL, NULL,  75, NULL),
  ('strength',     3, 5,  3,  6, NULL, NULL, 150, NULL),
  ('lose_fat',     2, 3, 12, 15, NULL, NULL,  45, 150),
  ('endurance',    2, 3, 15, 20, NULL, NULL,  30, 150),
  ('general',      2, 3,  8, 12, NULL, NULL,  60,  75),
  ('mobility',     2, 2, NULL, NULL, 30, 60,  15, NULL);
