BEGIN;

CREATE TABLE IF NOT EXISTS lm_uploads (
    id uuid PRIMARY KEY,
    owner uuid NOT NULL,
    image bytea NOT NULL,
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
    check_config text,
    drawing_check jsonb
);

CREATE INDEX IF NOT EXISTS lm_uploads_expiry ON lm_uploads (expires_at);

CREATE TABLE IF NOT EXISTS lm_generation_access (
    user_id uuid PRIMARY KEY,
    code_hash text UNIQUE NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS lm_generation_control (
    id integer PRIMARY KEY CHECK (id = 1),
    enabled boolean NOT NULL DEFAULT false,
    cooldown_until timestamptz NOT NULL DEFAULT '1970-01-01 UTC'
);

INSERT INTO lm_generation_control (id) VALUES (1) ON CONFLICT DO NOTHING;

-- Keep the spend ledger after users delete their images. It contains no image bytes or prompts.
CREATE TABLE IF NOT EXISTS lm_generation_requests (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES lm_generation_access (user_id),
    upload_id uuid NOT NULL,
    template_id text NOT NULL,
    product_id text NOT NULL,
    status text NOT NULL CHECK (status IN ('pending', 'ready', 'failed', 'rate_limited')),
    micros integer NOT NULL CHECK (micros >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    lease_until timestamptz NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS lm_generation_deduplicate
    ON lm_generation_requests (upload_id, product_id)
    WHERE status <> 'rate_limited';

CREATE TABLE IF NOT EXISTS lm_artwork (
    request_id uuid PRIMARY KEY REFERENCES lm_generation_requests (id),
    upload_id uuid NOT NULL REFERENCES lm_uploads (id) ON DELETE CASCADE,
    image bytea NOT NULL
);

COMMIT;
