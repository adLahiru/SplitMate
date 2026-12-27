CREATE TABLE IF NOT EXISTS split_trip (
 id uuid PRIMARY KEY, revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);
CREATE TABLE IF NOT EXISTS split_member (
 trip uuid REFERENCES split_trip NOT NULL, id uuid NOT NULL, subject text, active boolean NOT NULL,
 PRIMARY KEY(trip,id), UNIQUE(trip,subject)
);
CREATE INDEX IF NOT EXISTS my_trips ON split_member(subject,trip) WHERE active AND subject IS NOT NULL;
CREATE TABLE IF NOT EXISTS split_event (
 trip uuid REFERENCES split_trip, revision integer CHECK(revision>0), operation uuid UNIQUE NOT NULL,
 actor text NOT NULL, payload jsonb NOT NULL, recorded_at timestamptz DEFAULT now() NOT NULL,
 PRIMARY KEY(trip,revision)
);
CREATE TABLE IF NOT EXISTS split_invite (
 digest text PRIMARY KEY, trip uuid REFERENCES split_trip NOT NULL, issuer uuid NOT NULL,
 guest uuid, expires timestamptz DEFAULT now()+interval '48 hours' NOT NULL,
 FOREIGN KEY(trip,issuer) REFERENCES split_member, FOREIGN KEY(trip,guest) REFERENCES split_member
);
