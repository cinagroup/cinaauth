-- Optional, isolated CinaAuth database only. Install after the OAuth migrations,
-- before the first shop grant. No FK to a user or consent that may disappear.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '3s';
LOCK TABLE public."user", public."oauthConsent" IN SHARE ROW EXCLUSIVE MODE;
CREATE SCHEMA IF NOT EXISTS cinashop_buyer;
REVOKE ALL ON SCHEMA cinashop_buyer FROM PUBLIC;
CREATE TABLE IF NOT EXISTS cinashop_buyer.watch (
  subject_hash text PRIMARY KEY CHECK (subject_hash ~ '^[A-Za-z0-9_-]{43}$'),
  event uuid UNIQUE,
  held_at timestamptz,
  lease uuid,
  lease_until timestamptz,
  acknowledged_at timestamptz,
  CHECK ((event IS NULL) = (held_at IS NULL)),
  CHECK ((lease IS NULL) = (lease_until IS NULL)),
  CHECK (lease IS NULL OR (event IS NOT NULL AND acknowledged_at IS NULL)),
  CHECK (acknowledged_at IS NULL OR event IS NOT NULL)
);
REVOKE ALL ON cinashop_buyer.watch FROM PUBLIC;
CREATE INDEX IF NOT EXISTS pending_holds ON cinashop_buyer.watch((coalesce(lease_until, held_at)), event)
  WHERE held_at IS NOT NULL AND acknowledged_at IS NULL;

CREATE OR REPLACE FUNCTION cinashop_buyer.subject(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT translate(rtrim(encode(sha256(convert_to(value,'UTF8')),'base64'),'='),'+/','-_')
$$;

CREATE OR REPLACE FUNCTION cinashop_buyer.observe_consent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE suspended boolean;
BEGIN
  -- Serialize first consent with account changes. A pre-existing hold wins,
  -- even if the same id is later recreated or the user grants consent again.
  SELECT banned INTO STRICT suspended FROM public."user" WHERE id=NEW."userId" FOR SHARE;
  INSERT INTO cinashop_buyer.watch(subject_hash, event, held_at)
    VALUES (cinashop_buyer.subject(NEW."userId"), CASE WHEN suspended THEN gen_random_uuid() END,
            CASE WHEN suspended THEN clock_timestamp() END)
    ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION cinashop_buyer.hold_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  UPDATE cinashop_buyer.watch SET event=gen_random_uuid(), held_at=clock_timestamp()
    WHERE subject_hash=cinashop_buyer.subject(OLD.id) AND held_at IS NULL;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION cinashop_buyer.subject(text), cinashop_buyer.observe_consent(),
  cinashop_buyer.hold_account() FROM PUBLIC;

CREATE OR REPLACE TRIGGER cinashop_buyer_observe
  AFTER INSERT OR UPDATE OF "userId","clientId","referenceId" ON public."oauthConsent"
  FOR EACH ROW WHEN (NEW."clientId" IN ('cinashop-pc','cinashop-h5')
    AND NEW."referenceId" IS NULL AND NEW."userId" IS NOT NULL)
  EXECUTE FUNCTION cinashop_buyer.observe_consent();
CREATE OR REPLACE TRIGGER cinashop_buyer_ban
  AFTER UPDATE OF banned ON public."user" FOR EACH ROW WHEN (NEW.banned IS TRUE)
  EXECUTE FUNCTION cinashop_buyer.hold_account();
CREATE OR REPLACE TRIGGER cinashop_buyer_delete
  AFTER DELETE ON public."user" FOR EACH ROW EXECUTE FUNCTION cinashop_buyer.hold_account();

INSERT INTO cinashop_buyer.watch(subject_hash, event, held_at)
  SELECT cinashop_buyer.subject(u.id), CASE WHEN u.banned THEN gen_random_uuid() END,
    CASE WHEN u.banned THEN clock_timestamp() END
  FROM public."user" u WHERE EXISTS (
    SELECT FROM public."oauthConsent" a WHERE a."userId"=u.id
      AND a."clientId" IN ('cinashop-pc','cinashop-h5') AND a."referenceId" IS NULL
  ) ON CONFLICT DO NOTHING;

-- One generation per buyer and client. It survives row deletion, so restoring
-- the same OAuth consent id, scopes and sid cannot restore an earlier session.
-- Allocate the start of a flow and any subsequent withdrawal on one clock.
-- Gaps on rollback are harmless. Do not preallocate across connections.
CREATE SEQUENCE IF NOT EXISTS cinashop_buyer.consent_order AS bigint CACHE 1 NO CYCLE;
REVOKE ALL ON SEQUENCE cinashop_buyer.consent_order FROM PUBLIC;
CREATE TABLE IF NOT EXISTS cinashop_buyer.consent_version (
  subject_hash text NOT NULL REFERENCES cinashop_buyer.watch(subject_hash),
  client text NOT NULL CHECK (client IN ('cinashop-pc','cinashop-h5')),
  epoch uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  withdrawn_order bigint,
  PRIMARY KEY (subject_hash,client)
);
CREATE TABLE IF NOT EXISTS cinashop_buyer.withdrawal (
  event uuid PRIMARY KEY,
  subject_hash text NOT NULL,
  client text NOT NULL,
  held_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease uuid,
  lease_until timestamptz,
  acknowledged_at timestamptz,
  FOREIGN KEY(subject_hash,client) REFERENCES cinashop_buyer.consent_version(subject_hash,client),
  CHECK ((lease IS NULL) = (lease_until IS NULL)),
  CHECK (lease IS NULL OR acknowledged_at IS NULL)
);
REVOKE ALL ON cinashop_buyer.consent_version, cinashop_buyer.withdrawal FROM PUBLIC;
CREATE INDEX IF NOT EXISTS pending_withdrawals ON cinashop_buyer.withdrawal((coalesce(lease_until, held_at)), event)
  WHERE acknowledged_at IS NULL;

INSERT INTO cinashop_buyer.consent_version(subject_hash,client)
  SELECT cinashop_buyer.subject(a."userId"),a."clientId" FROM public."oauthConsent" a
  WHERE a."clientId" IN ('cinashop-pc','cinashop-h5') AND a."userId" IS NOT NULL AND a."referenceId" IS NULL
  ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION cinashop_buyer.track_grant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  subject text;
  retired uuid;
BEGIN
  IF TG_OP<>'INSERT' AND OLD."clientId" IN ('cinashop-pc','cinashop-h5')
     AND OLD."referenceId" IS NULL AND OLD."userId" IS NOT NULL
     AND OLD.scopes::jsonb @> '["openid","email"]'::jsonb
     AND (TG_OP='DELETE' OR OLD."userId" IS DISTINCT FROM NEW."userId"
       OR OLD."clientId" IS DISTINCT FROM NEW."clientId" OR NEW."referenceId" IS NOT NULL
       OR (NEW.scopes::jsonb @> '["openid","email"]'::jsonb) IS NOT TRUE) THEN
    subject:=cinashop_buyer.subject(OLD."userId");
    SELECT epoch INTO STRICT retired FROM cinashop_buyer.consent_version
      WHERE subject_hash=subject AND client=OLD."clientId" FOR UPDATE;
    INSERT INTO cinashop_buyer.withdrawal(event,subject_hash,client)
      VALUES (retired,subject,OLD."clientId");
    UPDATE cinashop_buyer.consent_version SET epoch=gen_random_uuid(), withdrawn_order=nextval('cinashop_buyer.consent_order')
      WHERE subject_hash=subject AND client=OLD."clientId";
  END IF;
  -- The observe trigger has already established the account watch.
  IF TG_OP<>'DELETE' AND NEW."clientId" IN ('cinashop-pc','cinashop-h5')
     AND NEW."referenceId" IS NULL AND NEW."userId" IS NOT NULL THEN
    INSERT INTO cinashop_buyer.consent_version(subject_hash,client)
      VALUES (cinashop_buyer.subject(NEW."userId"),NEW."clientId") ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION cinashop_buyer.track_grant() FROM PUBLIC;
CREATE OR REPLACE TRIGGER cinashop_buyer_track
  AFTER INSERT OR DELETE OR UPDATE OF "userId","clientId","referenceId",scopes ON public."oauthConsent"
  FOR EACH ROW EXECUTE FUNCTION cinashop_buyer.track_grant();
COMMIT;
