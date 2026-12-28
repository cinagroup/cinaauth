-- Run only on the isolated CinaAuth PostgreSQL database after its plugin migrations.
CREATE SCHEMA IF NOT EXISTS cinashop_staff;
REVOKE ALL ON SCHEMA cinashop_staff FROM public;
CREATE TABLE IF NOT EXISTS cinashop_staff.proof (
  nonce text PRIMARY KEY CHECK (nonce ~ '^[A-Za-z0-9_-]{43}$'),
  client text NOT NULL CHECK (client IN ('cinashop-kefu','cinashop-supplier','cinashop-admin')),
  subject text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  factor_id text NOT NULL REFERENCES public."twoFactor"(id) ON DELETE CASCADE,
  challenge text NOT NULL UNIQUE,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sid text UNIQUE REFERENCES public."session"(id) ON DELETE CASCADE,
  verified_at timestamptz,
  used_at timestamptz,
  CHECK ((verified_at IS NULL) = (sid IS NULL)),
  CHECK (used_at IS NULL OR verified_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS proof_expiry ON cinashop_staff.proof(started_at);

-- Re-enrollment can update the same factor row in place. Such an update must
-- invalidate old evidence even if the new factor is subsequently verified.
CREATE OR REPLACE FUNCTION cinashop_staff.invalidate_factor() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM cinashop_staff.proof WHERE factor_id=OLD.id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cinashop_invalidate_factor ON public."twoFactor";
CREATE TRIGGER cinashop_invalidate_factor AFTER UPDATE OF secret, verified, "userId" ON public."twoFactor"
FOR EACH ROW WHEN (OLD.secret IS DISTINCT FROM NEW.secret
  OR OLD.verified IS DISTINCT FROM NEW.verified OR OLD."userId" IS DISTINCT FROM NEW."userId")
EXECUTE FUNCTION cinashop_staff.invalidate_factor();

-- Once suspended or withdrawn, a proof cannot become valid again.
CREATE INDEX IF NOT EXISTS proof_subject ON cinashop_staff.proof(subject, client);
CREATE OR REPLACE FUNCTION cinashop_staff.invalidate_access() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'user' THEN
    DELETE FROM cinashop_staff.proof WHERE subject=OLD.id;
  ELSIF TG_TABLE_NAME = 'oauthConsent' THEN
    DELETE FROM cinashop_staff.proof WHERE subject=OLD."userId" AND client=OLD."clientId";
  ELSE
    DELETE FROM cinashop_staff.proof WHERE client=OLD."clientId";
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS cinashop_invalidate_user ON public."user";
CREATE TRIGGER cinashop_invalidate_user AFTER UPDATE OF "twoFactorEnabled","emailVerified",email,banned,"isAnonymous" ON public."user"
FOR EACH ROW WHEN (NEW."twoFactorEnabled" IS NOT TRUE OR NEW."emailVerified" IS NOT TRUE
  OR OLD.email IS DISTINCT FROM NEW.email OR NEW.banned IS TRUE OR NEW."isAnonymous" IS TRUE)
EXECUTE FUNCTION cinashop_staff.invalidate_access();
DROP TRIGGER IF EXISTS cinashop_invalidate_consent ON public."oauthConsent";
CREATE TRIGGER cinashop_invalidate_consent AFTER DELETE OR UPDATE OF "userId","clientId","referenceId",scopes ON public."oauthConsent"
FOR EACH ROW WHEN (OLD."clientId" IN ('cinashop-kefu','cinashop-supplier','cinashop-admin'))
EXECUTE FUNCTION cinashop_staff.invalidate_access();
DROP TRIGGER IF EXISTS cinashop_invalidate_client ON public."oauthClient";
CREATE TRIGGER cinashop_invalidate_client AFTER DELETE OR UPDATE OF "clientId",disabled ON public."oauthClient"
FOR EACH ROW WHEN (OLD."clientId" IN ('cinashop-kefu','cinashop-supplier','cinashop-admin'))
EXECUTE FUNCTION cinashop_staff.invalidate_access();
