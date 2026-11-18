ALTER TABLE admin_accounts ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT -1;
CREATE TABLE security_rate_limits (
 scope TEXT NOT NULL,
 key_digest TEXT NOT NULL,
 window_start TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(scope,key_digest)
);
