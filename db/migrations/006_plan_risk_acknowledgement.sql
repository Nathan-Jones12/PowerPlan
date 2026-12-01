-- When a user activated a plan after accepting the "check with a doctor" notice (clearance
-- pending or a readiness "yes"). Activation is no longer blocked; this records the choice.
ALTER TABLE plans ADD COLUMN risk_acknowledged_at TIMESTAMPTZ;
