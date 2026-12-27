CREATE TABLE split_session (
  digest text PRIMARY KEY,
  subject text NOT NULL,
  display_name text NOT NULL,
  email text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX split_session_expiry ON split_session (expires_at);
