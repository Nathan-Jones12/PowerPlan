-- Sign-up records that the user accepted the "not medical advice" notice.
ALTER TABLE users ADD COLUMN disclaimer_accepted_at TIMESTAMPTZ;

-- Emails are stored lower-cased by the API; enforce it so lookups can't miss.
ALTER TABLE users ADD CONSTRAINT users_email_lowercase CHECK (email = lower(email));
