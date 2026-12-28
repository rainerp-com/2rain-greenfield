-- SCAN-1 (docs/execution/packets/SCAN-1-charter.md): which record a barcode, a QR code or a tag belongs to.
--
-- 1. platform.record_codes, one row for each code that was put on a record: the code as it was read, the key it
--    is compared by, the record, the batch or unit of it where the code names only that, the company (none for a
--    type every company shares), who and when, and who took it off and when. A row is never changed otherwise and
--    never deleted, so a code that was moved keeps its history.
-- 2. A live code names one thing. Two companies may each use the code 1001 on records of their own; a code of a
--    record all companies share is free in none of them.
-- 3. record_code_add, record_code_make and record_code_remove ask for the type's own edit right in the record's
--    company; record_codes_of for its read right. The caller has just read the record as the asking person.
--    record_code_find says only which record a code names: the caller reads that record as the asking person, and
--    says "unknown" when they may not.
-- No role, permission or table grant. Five EXECUTE grants, for the serving login.

-- The one rule by which two codes are the same: letters without their case, no spaces or signs nobody sees, and
-- a 12-digit UPC as the 13-digit number other scanners read from the very same bars.
CREATE FUNCTION north_star_internal.record_code_key(code text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN k ~ '^[0-9]{12}$' THEN '0'||k ELSE k END FROM (SELECT translate(regexp_replace(normalize(code,NFKC),
    '[\u0001-\u0020\u007F-\u00A0\u00AD\u1680\u2000-\u200F\u2028-\u202F\u205F-\u2064\u3000\uFEFF]','','g'),
    'abcdefghijklmnopqrstuvwxyz','ABCDEFGHIJKLMNOPQRSTUVWXYZ') AS k) one
$$;
REVOKE ALL ON FUNCTION north_star_internal.record_code_key(text) FROM PUBLIC;

CREATE TABLE platform.record_codes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, code_id uuid NOT NULL,
  code_key text NOT NULL CHECK (length(code_key) BETWEEN 3 AND 120),
  code_text text NOT NULL CHECK (length(code_text) BETWEEN 3 AND 120),
  -- Made here, and not read from something a thing came with.
  made boolean NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  -- The batch or the unit of the record, by its tracking number (0244); none: the record itself.
  tracking_number text CHECK (btrim(tracking_number)<>''),
  company_id uuid,
  added_by uuid NOT NULL, added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  removed_by uuid, removed_at timestamptz,
  CHECK ((removed_by IS NULL)=(removed_at IS NULL)),
  PRIMARY KEY (tenant_id,environment_id,code_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE UNIQUE INDEX record_codes_live ON platform.record_codes
  (tenant_id,environment_id,code_key,(coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid))) WHERE removed_at IS NULL;
CREATE INDEX record_codes_of_record ON platform.record_codes(tenant_id,environment_id,entity_id,record_id,added_at);
CREATE FUNCTION north_star_internal.record_code_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_OP='UPDATE' AND OLD.removed_at IS NULL AND NEW.removed_at IS NOT NULL
    AND to_jsonb(NEW)-'removed_at'-'removed_by'=to_jsonb(OLD)-'removed_at'-'removed_by' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'recordCode.kept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_code_kept() FROM PUBLIC;
CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE ON platform.record_codes
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.record_code_kept();
CREATE TRIGGER table_kept BEFORE TRUNCATE ON platform.record_codes
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.record_code_kept();
ALTER TABLE platform.record_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_codes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_codes FROM PUBLIC,north_star_runtime;

-- Puts a code on a record. The same code on the same record again is the row that is there.
CREATE FUNCTION platform.record_code_add(permission text,entity text,company uuid,record uuid,tracking text,code text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  k text:=north_star_internal.record_code_key(code); live platform.record_codes; made_id uuid:=gen_random_uuid(); BEGIN
  IF NOT north_star_internal.file_import_reader(permission,entity,company) THEN RAISE EXCEPTION 'recordCode.notAllowed'; END IF;
  IF k IS NULL OR length(k)<3 THEN RAISE EXCEPTION 'recordCode.tooShort'; END IF;
  IF length(k)>120 OR length(btrim(code))>120 THEN RAISE EXCEPTION 'recordCode.tooLong'; END IF;
  -- One at a time for each code, whichever company asks.
  PERFORM pg_advisory_xact_lock(hashtextextended('record_code:'||tn::text||en::text||k,0));
  SELECT * INTO live FROM platform.record_codes c WHERE (c.tenant_id,c.environment_id,c.code_key)=(tn,en,k)
    -- A company's own record beside its own and the shared ones; a shared record beside
    -- shared ones only: no answer here rests on what another company has.
    AND c.removed_at IS NULL AND (c.company_id IS NULL OR c.company_id=company) LIMIT 1;
  IF FOUND THEN
    IF (live.entity_id,live.record_id)=(entity,record) AND live.tracking_number IS NOT DISTINCT FROM tracking THEN
      RETURN live.code_id; END IF;
    RAISE EXCEPTION 'recordCode.taken'; END IF;
  INSERT INTO platform.record_codes(tenant_id,environment_id,code_id,code_key,code_text,made,entity_id,record_id,tracking_number,company_id,added_by)
    VALUES(tn,en,made_id,k,btrim(code),false,entity,record,tracking,company,nullif(current_setting('north_star.principal_id',true),'')::uuid);
  RETURN made_id; END $$;

-- Makes a code for a record: ten letters and digits nobody confuses (no I, L, O or U), 50 random bits.
CREATE FUNCTION platform.record_code_make(permission text,entity text,company uuid,record uuid,tracking text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); k text; BEGIN
  IF NOT north_star_internal.file_import_reader(permission,entity,company) THEN RAISE EXCEPTION 'recordCode.notAllowed'; END IF;
  LOOP
    -- Bytes 6 and 8 of a random UUID also say its version.
    SELECT string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ',(get_byte(b.v,i)&31)+1,1),'' ORDER BY i) INTO k
      FROM (SELECT uuid_send(gen_random_uuid()) AS v OFFSET 0) b, unnest(ARRAY[0,1,2,3,4,5,9,10,11,12]) i;
    PERFORM pg_advisory_xact_lock(hashtextextended('record_code:'||tn::text||en::text||k,0));
    EXIT WHEN NOT EXISTS (SELECT FROM platform.record_codes c WHERE (c.tenant_id,c.environment_id,c.code_key)=(tn,en,k)); END LOOP;
  INSERT INTO platform.record_codes(tenant_id,environment_id,code_id,code_key,code_text,made,entity_id,record_id,tracking_number,company_id,added_by)
    VALUES(tn,en,gen_random_uuid(),k,k,true,entity,record,tracking,company,nullif(current_setting('north_star.principal_id',true),'')::uuid);
  RETURN k; END $$;

-- Takes a code off its record; false when it was off already. It is free again at once.
CREATE FUNCTION platform.record_code_remove(permission text,entity text,company uuid,record uuid,code uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT north_star_internal.file_import_reader(permission,entity,company) THEN RAISE EXCEPTION 'recordCode.notAllowed'; END IF;
  UPDATE platform.record_codes c SET removed_at=clock_timestamp(),removed_by=nullif(current_setting('north_star.principal_id',true),'')::uuid
    WHERE (c.tenant_id,c.environment_id,c.code_id,c.entity_id,c.record_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),code,entity,record)
      AND c.company_id IS NOT DISTINCT FROM company AND c.removed_at IS NULL;
  RETURN FOUND; END $$;

-- The codes of one record, those taken off after the live ones.
CREATE FUNCTION platform.record_codes_of(permission text,entity text,company uuid,record uuid)
RETURNS TABLE(code_id uuid,code text,made boolean,tracking_number text,added_at timestamptz,removed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.code_id,c.code_text,c.made,c.tracking_number,c.added_at,c.removed_at FROM platform.record_codes c
    WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),entity,record)
      AND c.company_id IS NOT DISTINCT FROM company AND north_star_internal.file_import_reader(permission,entity,company)
    ORDER BY c.removed_at DESC NULLS FIRST,c.added_at,c.code_id LIMIT 200
$$;

-- What a code names for a person who works in this company.
CREATE FUNCTION platform.record_code_find(code text,company uuid)
RETURNS TABLE(entity_id text,record_id uuid,tracking_number text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.entity_id,c.record_id,c.tracking_number FROM platform.record_codes c
    WHERE (c.tenant_id,c.environment_id,c.code_key)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),north_star_internal.record_code_key(code))
      AND c.removed_at IS NULL AND (c.company_id IS NULL OR c.company_id=company)
$$;
REVOKE ALL ON FUNCTION platform.record_code_add(text,text,uuid,uuid,text,text),platform.record_code_make(text,text,uuid,uuid,text),
  platform.record_code_remove(text,text,uuid,uuid,uuid),platform.record_codes_of(text,text,uuid,uuid),platform.record_code_find(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_code_add(text,text,uuid,uuid,text,text),platform.record_code_make(text,text,uuid,uuid,text),
  platform.record_code_remove(text,text,uuid,uuid,uuid),platform.record_codes_of(text,text,uuid,uuid),platform.record_code_find(text,uuid) TO north_star_runtime;
