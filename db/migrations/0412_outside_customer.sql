-- OUTSIDE-1, the customer (docs/design-notes/OUTSIDE-1-WINDOW.md, sections 3, 4,
-- 7, 9 and 10): a login for a company's customers, who sees whose records, and the
-- same one reader of records with one condition more. Nothing here opens
-- anything: the login has no password, no process uses it, no login may let
-- somebody in or begin a session, and what goes out is still only what
-- `outside_out` (outside_door) says.

-- 1. The login, as the visitor's (outside_visitor): in no group, no table, no
-- special power. What holds is the number of connections, the temporary files
-- and the job at the end of this file.
CREATE ROLE north_star_customer LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT 6;
GRANT USAGE ON SCHEMA platform TO north_star_customer;
ALTER ROLE north_star_customer SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_customer SET log_parameter_max_length = 0;
ALTER ROLE north_star_customer SET log_error_verbosity = 'terse';
ALTER ROLE north_star_customer SET statement_timeout = '2s';
ALTER ROLE north_star_customer SET lock_timeout = '1s';
ALTER ROLE north_star_customer SET idle_in_transaction_session_timeout = '10s';
ALTER ROLE north_star_customer SET default_transaction_read_only = on;
ALTER ROLE north_star_customer SET temp_file_limit = '64MB';

-- 2. Who was let in, for which customer of one company, by whom; and when and
-- why that ended. An access that ended is never live again: staff decide anew.
CREATE TABLE platform.outside_accesses (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  access_id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  customer_type text NOT NULL, customer_id uuid NOT NULL,
  restore_generation uuid NOT NULL,
  given_by uuid NOT NULL, given_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz, ended_by uuid,
  -- `archived`: the contact or the customer was archived or merged. `moved`: the
  -- contact belongs to another customer.
  end_reason text CHECK (end_reason IN ('staff','archived','moved')),
  PRIMARY KEY (tenant_id, environment_id, company_id, access_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.contact_accounts,
  FOREIGN KEY (tenant_id, environment_id, given_by) REFERENCES platform.staff_accounts,
  CONSTRAINT outside_accesses_ended CHECK ((ended_at IS NULL) = (end_reason IS NULL)
    AND (ended_by IS NOT NULL) = (end_reason IS NOT NULL AND end_reason = 'staff'))
);
CREATE UNIQUE INDEX outside_accesses_one_live ON platform.outside_accesses
  (tenant_id, environment_id, company_id, account_id) WHERE ended_at IS NULL;
CREATE INDEX outside_accesses_of_customer ON platform.outside_accesses
  (tenant_id, environment_id, (customer_id::text)) WHERE ended_at IS NULL;
CREATE INDEX contact_accounts_of_contact ON platform.contact_accounts (tenant_id, environment_id, (contact_id::text));

-- Of a session only the digest of its key is kept.
CREATE TABLE platform.outside_sessions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  key_digest bytea PRIMARY KEY CHECK (octet_length(key_digest) = 32),
  access_id uuid NOT NULL,
  credential_id text NOT NULL REFERENCES platform.contact_credentials (credential_id),
  restore_generation uuid NOT NULL,
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_visit timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz,
  FOREIGN KEY (tenant_id, environment_id, company_id, access_id) REFERENCES platform.outside_accesses
);
ALTER TABLE platform.outside_accesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_accesses FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_sessions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.outside_accesses, platform.outside_sessions FROM PUBLIC;

-- 3. Whose customer somebody is. Where a release keeps the customers' own
-- records; null where it has none.
CREATE FUNCTION north_star_internal.outside_customer_place(storage jsonb, customer_type text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('type', customer_type, 'table', x->'physicalTableName', 'id', x #> '{recordIdentity,column}',
      -- Null: a type that all companies of the tenant share.
      'archived', x #> '{archive,archivedAtColumn}', 'company', x #> '{legalEntity,column}')
    FROM jsonb_array_elements(storage->'entities') x
   WHERE x->>'entityId' = customer_type AND x->>'lifecycle' = 'active' AND x->>'storageClass' = 'dedicatedTable'
$$;
-- The one place that says which customer a contact belongs to now; null: none, or
-- the contact or the customer is archived or merged. Today the contact's record
-- IS the customer. A link that a design declares from a contact to its customer
-- is followed here and nowhere else. `hold`: it stays so until this commit.
CREATE FUNCTION north_star_internal.outside_customer_now(kept jsonb, t uuid, e uuid, company uuid, contact_type text, contact uuid, hold boolean)
RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE customer uuid; BEGIN
  IF kept IS NULL OR company IS NULL OR contact_type IS DISTINCT FROM kept->>'type' THEN RETURN NULL; END IF;
  EXECUTE format('SELECT r.%1$I FROM north_star_module.%2$I r WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.%1$I = $3 AND r.%3$I IS NULL %4$s %5$s',
      kept->>'id', kept->>'table', kept->>'archived', CASE WHEN kept->>'company' IS NULL THEN '' ELSE format('AND r.%I = $4', kept->>'company') END,
      CASE WHEN hold THEN 'FOR SHARE' ELSE '' END)
    INTO customer USING t, e, contact, company;
  RETURN customer; END $$;

-- Where customers are kept now, worked out once in a transaction for a tenant, an
-- environment and a type, for one change can touch thousands of accesses. The
-- release stands in the key, as for a booked stock plan (booked_unit_stock), so
-- another design in the same transaction is asked anew. It only says whether the
-- end of an access is stored: a read asks its own plan (outside_customer).
CREATE FUNCTION north_star_internal.outside_customer_place_once(t uuid, e uuid, customer_type text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE known jsonb := coalesce(nullif(current_setting('north_star.outside_customer_places', true), '')::jsonb, '{}'); at text; BEGIN
  at := concat_ws(' ', t, e, (SELECT p.release_id FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e)), customer_type);
  IF NOT known ? at THEN
    known := known || jsonb_build_object(at, north_star_internal.outside_customer_place(platform.document_storage(t, e), customer_type));
    PERFORM set_config('north_star.outside_customer_places', known::text, true); END IF;
  RETURN nullif(known->at, 'null'); END $$;

-- An access is written down only for the customer the contact belongs to at that
-- commit, and then only ends. A session only goes on, and ends once.
CREATE FUNCTION north_star_internal.outside_access_only_ends() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.contact_accounts; BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO c FROM platform.contact_accounts x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.account_id) FOR SHARE;
    IF NEW.ended_at IS NOT NULL OR north_star_internal.outside_customer_now(north_star_internal.outside_customer_place(
        platform.document_storage(NEW.tenant_id, NEW.environment_id), NEW.customer_type), NEW.tenant_id, NEW.environment_id, NEW.company_id,
        c.contact_type, c.contact_id, true) IS DISTINCT FROM NEW.customer_id THEN RAISE EXCEPTION 'outside.notTheirCustomer'; END IF;
    RETURN NEW; END IF;
  IF TG_OP <> 'UPDATE' OR OLD.ended_at IS NOT NULL OR to_jsonb(NEW) - '{ended_at,ended_by,end_reason}'::text[]
      IS DISTINCT FROM to_jsonb(OLD) - '{ended_at,ended_by,end_reason}'::text[] THEN RAISE EXCEPTION 'outside.onlyEnds'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER outside_access_only_ends BEFORE INSERT OR UPDATE OR DELETE ON platform.outside_accesses
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_access_only_ends();
CREATE TRIGGER outside_accesses_no_truncate BEFORE TRUNCATE ON platform.outside_accesses
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE FUNCTION north_star_internal.outside_session_only_ends() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF OLD.ended_at IS NOT NULL OR NEW.last_visit < OLD.last_visit
    OR to_jsonb(NEW) - '{ended_at,last_visit}'::text[] IS DISTINCT FROM to_jsonb(OLD) - '{ended_at,last_visit}'::text[] THEN
    RAISE EXCEPTION 'outside.onlyEnds'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER outside_session_only_ends BEFORE UPDATE ON platform.outside_sessions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_session_only_ends();

-- When the contact or the customer changes, an access that does not fit any more
-- ends with that commit, so that changing it back gives nothing back. The change
-- document of a write names its record, as for a company that is archived
-- (outside_suspend_archived); no record type is named here.
CREATE FUNCTION north_star_internal.outside_access_lapsed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE changed text; a record; customer uuid; BEGIN
  IF TG_TABLE_NAME = 'contact_accounts' THEN changed := NEW.contact_id::text; ELSE changed := NEW.record_id; END IF;
  -- Two look-ups, each by its index: the customer of an access, and the contact
  -- of an account. For almost every change both are empty, and that is all.
  FOR a IN SELECT o.*, c.contact_type, c.contact_id FROM platform.outside_accesses o
        JOIN platform.contact_accounts c USING (tenant_id, environment_id, company_id, account_id)
        WHERE (o.tenant_id, o.environment_id, o.customer_id::text) = (NEW.tenant_id, NEW.environment_id, changed) AND o.ended_at IS NULL
      UNION SELECT o.*, c.contact_type, c.contact_id FROM platform.contact_accounts c
        JOIN platform.outside_accesses o USING (tenant_id, environment_id, company_id, account_id)
        WHERE (c.tenant_id, c.environment_id, c.contact_id::text) = (NEW.tenant_id, NEW.environment_id, changed) AND o.ended_at IS NULL
      ORDER BY access_id LOOP
    customer := north_star_internal.outside_customer_now(north_star_internal.outside_customer_place_once(a.tenant_id, a.environment_id, a.customer_type),
      a.tenant_id, a.environment_id, a.company_id, a.contact_type, a.contact_id, false);
    IF customer IS DISTINCT FROM a.customer_id THEN
      UPDATE platform.outside_accesses x SET ended_at = clock_timestamp(), end_reason = CASE WHEN customer IS NULL THEN 'archived' ELSE 'moved' END
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.access_id) = (a.tenant_id, a.environment_id, a.company_id, a.access_id) AND x.ended_at IS NULL; END IF; END LOOP;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER outside_access_lapsed AFTER INSERT ON platform.trust_business_change_documents
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_access_lapsed();
CREATE CONSTRAINT TRIGGER outside_access_lapsed AFTER UPDATE ON platform.contact_accounts
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((OLD.contact_type, OLD.contact_id) IS DISTINCT FROM (NEW.contact_type, NEW.contact_id))
  EXECUTE FUNCTION north_star_internal.outside_access_lapsed();

-- 4. The access of whoever holds this passkey, while it is the account's own one
-- now (a new one, or one taken back, leaves another generation), under the
-- restore number of today.
CREATE FUNCTION north_star_internal.outside_access_by(credential text) RETURNS SETOF platform.outside_accesses
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.* FROM platform.contact_credentials k
    JOIN platform.contact_accounts c USING (tenant_id, environment_id, company_id, account_id)
    JOIN platform.contact_realms r USING (tenant_id, environment_id)
    JOIN platform.outside_accesses a USING (tenant_id, environment_id, company_id, account_id)
   WHERE k.credential_id = credential
     AND c.generation = k.generation
     AND r.restore_generation = ALL (ARRAY[k.restore_generation, a.restore_generation])
     AND a.ended_at IS NULL
$$;
-- And of whoever holds the key of a session: made for that same access, not
-- ended, and visited in the last 30 days.
CREATE FUNCTION north_star_internal.outside_access_of(session bytea) RETURNS SETOF platform.outside_accesses
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.* FROM platform.outside_sessions s CROSS JOIN LATERAL north_star_internal.outside_access_by(s.credential_id) a
   WHERE s.key_digest = sha256(session) AND a.access_id = s.access_id
     AND s.ended_at IS NULL
     AND clock_timestamp() < s.last_visit + interval '30 days'
     AND s.restore_generation = (SELECT r.restore_generation FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id) = (s.tenant_id, s.environment_id))
$$;
-- The customer whose records the holder of this key may read by this door now;
-- null: none. `kept`: where the plan of the door says those customers stand.
CREATE FUNCTION north_star_internal.outside_customer(session bytea, d platform.outside_doors, kept jsonb) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.outside_accesses; customer uuid; BEGIN
  SELECT * INTO a FROM north_star_internal.outside_access_of(session);
  IF a.access_id IS NULL OR (a.tenant_id, a.environment_id) IS DISTINCT FROM (d.tenant_id, d.environment_id)
    OR a.company_id IS DISTINCT FROM d.company_id
    OR a.customer_type IS DISTINCT FROM kept->>'type' THEN RETURN NULL; END IF;
  SELECT north_star_internal.outside_customer_now(kept, a.tenant_id, a.environment_id, a.company_id, c.contact_type, c.contact_id, false) INTO customer
    FROM platform.contact_accounts c WHERE (c.tenant_id, c.environment_id, c.company_id, c.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id);
  RETURN CASE WHEN customer = a.customer_id THEN customer END;
-- The words of an error can hold a name; its number cannot.
EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END $$;

-- 5. Beginning a session, going on with it and ending it. Nothing uses them and
-- NO login may run them: the sign-in that proves the passkey first comes with a
-- yes of its own. The key is made here, given once and kept only as its digest.
CREATE FUNCTION platform.customer_session_start(credential text) RETURNS bytea
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.outside_accesses; key bytea := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())); BEGIN
  SELECT * INTO a FROM north_star_internal.outside_access_by(credential);
  IF a.access_id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO platform.outside_sessions (tenant_id, environment_id, company_id, key_digest, access_id, credential_id, restore_generation)
    VALUES (a.tenant_id, a.environment_id, a.company_id, sha256(key), a.access_id, credential, a.restore_generation);
  RETURN key; END $$;
-- A read writes nothing. Whoever serves the pages says once in a while that
-- somebody was here; it is written at most once a day. Whether it still stands.
CREATE FUNCTION platform.customer_session_seen(session bytea) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.outside_access_of(session)) THEN RETURN false; END IF;
  UPDATE platform.outside_sessions s SET last_visit = clock_timestamp()
    WHERE s.key_digest = sha256(session) AND s.ended_at IS NULL AND s.last_visit < clock_timestamp() - interval '1 day';
  RETURN true; END $$;
CREATE FUNCTION platform.customer_session_end(session bytea) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.outside_sessions s SET ended_at = clock_timestamp() WHERE s.key_digest = sha256(session) AND s.ended_at IS NULL
$$;

-- 6. Where the reader looks. outside_pictures whole, but that a view for customers
-- needs no stage and no yes: whose a record is says which ones.
CREATE OR REPLACE FUNCTION north_star_internal.outside_reads(items jsonb, storage jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH kept AS MATERIALIZED (
    SELECT i.key AS item, i.value AS v, x.value AS entity,
        (SELECT jsonb_object_agg(c->>'canonicalFieldId', jsonb_build_object('column', c->>'physicalName', 'kind', c #>> '{fieldContract,fieldKind}'))
          FROM jsonb_array_elements(x.value->'columns') c) AS columns
      FROM jsonb_each(items) i
      JOIN jsonb_array_elements(storage->'entities') x ON x.value->>'entityId' = i.value->>'entityId'
        AND x.value->>'lifecycle' = 'active' AND x.value->>'storageClass' = 'dedicatedTable'
     WHERE i.value->>'kind' = 'view'
  ), placed AS (
    SELECT k.*, k.columns #>> ARRAY[v->>'onlyField', 'column'] AS only_column, coalesce(k.columns #>> ARRAY[v->>'stateField', 'column'],
        (SELECT s->>'physicalName' FROM jsonb_array_elements(k.entity->'derivedStateFields') s WHERE s->>'fieldId' = v->>'stateField')) AS state_column
      FROM kept k)
  SELECT coalesce(jsonb_object_agg(p.item, jsonb_build_object('label', p.v->'label', 'entity', p.v->'entityId', 'table', p.entity->'physicalTableName',
      'id', p.entity #> '{recordIdentity,column}', 'archived', p.entity #> '{archive,archivedAtColumn}',
      -- Null: a type that all companies of the tenant share.
      'company', p.entity #> '{legalEntity,column}', 'only', p.only_column, 'state', p.state_column,
      'stages', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', s.key, 'of', s.value->'of') ORDER BY s.key), '[]')
        FROM jsonb_each(items) s WHERE s.value->>'above' = p.item AND s.value->>'kind' = 'stage'),
      -- With the files the design takes there, and by a name that is no ID of
      -- the design: such an ID keeps words a field had before.
      'pictures', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', f.key, 'label', f.value->'label', 'field', f.value->'fieldId',
            'name', left(encode(sha256(convert_to(f.value->>'fieldId', 'UTF8')), 'hex'), 32), 'files', f.value->'files') ORDER BY (f.value->>'at')::integer, f.key), '[]')
        FROM jsonb_each(items) f WHERE f.value->>'above' = p.item AND f.value->>'kind' = 'picture' AND f.value ? 'files'),
      'fields', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', f.key, 'label', f.value->'label', 'unit', f.value->'unit',
            'unitColumn', CASE WHEN f.value ? 'unitField' THEN coalesce(p.columns #>> ARRAY[f.value->>'unitField', 'column'], '') END,
            'column', p.columns #> ARRAY[f.value->>'fieldId', 'column'], 'kind', p.columns #> ARRAY[f.value->>'fieldId', 'kind'],
            'choices', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', c.key, 'of', c.value->'of', 'label', c.value->'label') ORDER BY c.key), '[]')
              FROM jsonb_each(items) c WHERE c.value->>'above' = f.key AND c.value->>'kind' = 'choice')) ORDER BY (f.value->>'at')::integer, f.key), '[]')
        FROM jsonb_each(items) f WHERE f.value->>'above' = p.item AND f.value->>'kind' = 'field'))), '{}')
    FROM placed p
   WHERE p.v ?| ARRAY['onlyField', 'stateField', 'ofLink'] AND (p.v ? 'onlyField') = (p.only_column IS NOT NULL)
     AND (p.v ? 'stateField') = (p.state_column IS NOT NULL)
$$;
-- outside_lines whole, with the link that says whose a record is, and with those
-- by which a linked record or a line says it.
CREATE OR REPLACE FUNCTION north_star_internal.outside_reads_beside(items jsonb, storage jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH types AS MATERIALIZED (
    SELECT x.value->>'entityId' AS entity, jsonb_build_object('table', x.value->'physicalTableName', 'id', x.value #> '{recordIdentity,column}',
        'archived', x.value #> '{archive,archivedAtColumn}',
        -- Null: a type that all companies of the tenant share.
        'company', x.value #> '{legalEntity,column}') AS place,
        (SELECT jsonb_object_agg(c->>'canonicalFieldId', jsonb_build_object('column', c->>'physicalName', 'kind', c #>> '{fieldContract,fieldKind}'))
          FROM jsonb_array_elements(x.value->'columns') c) AS columns
      FROM jsonb_array_elements(storage->'entities') x
     WHERE x.value->>'lifecycle' = 'active' AND x.value->>'storageClass' = 'dedicatedTable'
       AND x.value->>'entityId' IN (SELECT i.value->>'entityId' FROM jsonb_each(items) i)
  ), links AS MATERIALIZED (
    SELECT l->>'relationId' AS relation, l->>'sourceEntityId' AS source, l->>'targetEntityId' AS target, l #>> '{relationColumn,physicalName}' AS by
      FROM jsonb_array_elements(storage->'relations') l
  ), parts AS MATERIALIZED (
    SELECT i.key, i.value->>'above' AS above, i.value->>'kind' AS kind, (i.value->>'at')::integer AS at,
        jsonb_build_object('item', i.key, 'label', i.value->'label', 'unit', i.value->'unit',
          'column', f.columns #> ARRAY[i.value->>'fieldId', 'column'], 'kind', f.columns #> ARRAY[i.value->>'fieldId', 'kind'],
          -- The currency of a line can stand on its record.
          'unitColumn', CASE WHEN i.value ? 'unitField' THEN coalesce((SELECT u.columns #>> ARRAY[i.value->>'unitField', 'column'] FROM types u
            WHERE u.entity = coalesce(i.value->>'unitOf', f.entity)), '') END, 'unitAbove', i.value ? 'unitOf',
          'link', CASE WHEN i.value->>'kind' = 'linked' THEN f.place || jsonb_build_object('by', k.by)
            -- Of a page for customers: by which columns that record names one, or
            -- that it is one itself. None that can be asked: it fits nobody.
            || CASE WHEN NOT i.value ? 'theirs' THEN '{}' ELSE jsonb_build_object('whose', CASE WHEN i.value->>'theirs' = 'itself' THEN i.value->'theirs'
              ELSE (SELECT CASE WHEN count(w.by) = count(*) THEN coalesce(jsonb_agg(w.by ORDER BY w.by), '[]') ELSE '[]' END
                FROM jsonb_array_elements_text(CASE jsonb_typeof(i.value->'theirs') WHEN 'array' THEN i.value->'theirs' ELSE '[]' END) n
                LEFT JOIN links w ON (w.relation, w.source) = (n, i.value->>'entityId')) END) END END,
          'choices', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', c.key, 'of', c.value->'of', 'label', c.value->'label') ORDER BY c.key), '[]')
            FROM jsonb_each(items) c WHERE c.value->>'above' = i.key AND c.value->>'kind' = 'choice')) AS part
      FROM jsonb_each(items) i JOIN jsonb_each(items) up ON up.key = i.value->>'above' AND up.value->>'kind' IN ('view','lines')
      LEFT JOIN links k ON i.value->>'kind' = 'linked' AND (k.relation, k.source, k.target) = (i.value->>'relationId', up.value->>'entityId', i.value->>'entityId')
      JOIN types f ON f.entity = CASE i.value->>'kind' WHEN 'linked' THEN i.value->>'entityId' ELSE up.value->>'entityId' END
     WHERE i.value->>'kind' IN ('field','linked') AND f.columns ? (i.value->>'fieldId') AND (i.value->>'kind' = 'field' OR k.by IS NOT NULL))
  SELECT coalesce(jsonb_object_agg(v.key, coalesce((SELECT jsonb_build_object('customer', c || jsonb_build_object('by', k.by))
        FROM links k, north_star_internal.outside_customer_place(storage, v.value->>'ofType') c
       WHERE (k.relation, k.source, k.target) = (v.value->>'ofLink', v.value->>'entityId', v.value->>'ofType') AND k.by IS NOT NULL AND c IS NOT NULL), '{}') || jsonb_build_object(
      'order', (SELECT coalesce(jsonb_object_agg(p.key, p.at), '{}') FROM parts p WHERE p.above = v.key),
      'linked', (SELECT coalesce(jsonb_agg(p.part ORDER BY p.at, p.key), '[]') FROM parts p WHERE p.above = v.key AND p.kind = 'linked'),
      'lines', (SELECT t.place || jsonb_build_object('item', l.key, 'label', l.value->'label', 'parent', k.by,
            'number', t.columns #> ARRAY[l.value->>'numberField', 'column'],
            'fields', (SELECT coalesce(jsonb_agg(p.part ORDER BY p.at, p.key), '[]') FROM parts p WHERE p.above = l.key))
            -- By which columns a line names customers, its own ID where it is one
            -- itself. One that cannot be asked: none, and then no line goes out.
            || CASE WHEN NOT l.value ? 'theirs' THEN '{}' ELSE jsonb_build_object('whose', (
              SELECT CASE WHEN count(w.by) = count(*) THEN coalesce(jsonb_agg(w.by ORDER BY w.by), '[]') ELSE '[]' END
                FROM jsonb_array_elements_text(l.value->'theirs') n LEFT JOIN LATERAL (
                  SELECT t.place->>'id' AS by WHERE n = 'itself'
                  UNION ALL SELECT o.by FROM links o WHERE (o.relation, o.source) = (n, l.value->>'entityId')) w ON true)) END
          FROM jsonb_each(items) l JOIN types t ON t.entity = l.value->>'entityId'
          JOIN links k ON (k.relation, k.source, k.target) = (l.value->>'relationId', l.value->>'entityId', v.value->>'entityId') AND k.by IS NOT NULL
         WHERE l.value->>'above' = v.key AND l.value->>'kind' = 'lines'))), '{}')
    FROM jsonb_each(items) v WHERE v.value->>'kind' = 'view'
$$;

-- 7. The one statement that reads record tables: outside_lines whole, and for a
-- customer one condition more on the record, on each line and on each linked
-- record. A line that is left out is told as one more than are shown. For
-- everyone the statement is letter for letter what it was.
DROP FUNCTION north_star_internal.outside_read(uuid, uuid, uuid, jsonb, uuid, uuid, boolean);
CREATE FUNCTION north_star_internal.outside_read(t uuid, e uuid, company uuid, place jsonb, after uuid, one uuid, counting boolean, whose uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = on SET "TimeZone" = 'UTC' SET "DateStyle" = 'ISO, YMD' AS $$
DECLARE at_most constant integer := 24; lines_at_most constant integer := 100; found_rows text;
  own text; own_links text; of_lines text; line_links text; line_company text; line_fits text; lines jsonb := CASE WHEN one IS NOT NULL THEN nullif(place->'lines', 'null') END; answer jsonb; BEGIN
  -- Never every record there is; and none without a customer where the view is
  -- for customers, nor for a customer where it says nothing of whose they are.
  IF t IS NULL OR e IS NULL OR company IS NULL OR (place->>'only' IS NULL AND place->>'state' IS NULL AND place->'customer' IS NULL)
    OR (place->'customer' IS NULL) <> (whose IS NULL) THEN RETURN NULL; END IF;
  found_rows := format('FROM north_star_module.%I r WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.%I IS NULL', place->>'table', place->>'archived')
    || CASE WHEN place->>'company' IS NULL THEN '' ELSE format(' AND r.%I = $3', place->>'company') END
    || CASE WHEN place->>'only' IS NULL THEN '' ELSE format(' AND r.%I IS TRUE', place->>'only') END
    || CASE WHEN place->>'state' IS NULL THEN '' ELSE format(' AND r.%I = ANY($4)', place->>'state') END
    || CASE WHEN place->'customer' IS NULL THEN '' ELSE format(' AND r.%I = $7', place #>> '{customer,by}') END;
  IF counting THEN
    EXECUTE 'SELECT to_jsonb(count(*)) ' || found_rows INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), after, one, whose;
    RETURN answer; END IF;
  -- A choice nobody signed, a kind of field nobody named here and an amount
  -- whose currency the record does not say in plain letters are left out; an
  -- empty field that is known to be empty says so. A linked record that may not
  -- be shown says one thing, whatever the reason, and so does a link that names
  -- none: `x` is not there then.
  WITH parts AS (
    SELECT false AS line, coalesce((place->'order'->>(f.value->>'item'))::bigint, f.ordinality) AS at, f.value AS f
      FROM jsonb_array_elements((place->'fields') || coalesce(place->'linked', '[]')) WITH ORDINALITY f
    UNION ALL SELECT true, f.ordinality, f.value FROM jsonb_array_elements(lines->'fields') WITH ORDINALITY f
  ), placed AS (
    SELECT p.line, p.at, p.f, p.f #>> '{link,by}' AS x, coalesce(p.f #>> '{link,by}', CASE WHEN p.line THEN 'l' ELSE 'r' END) AS t,
        CASE WHEN p.line AND NOT coalesce((p.f->>'unitAbove')::boolean, false) THEN 'l' ELSE 'r' END AS u,
        jsonb_strip_nulls(jsonb_build_object('label', p.f->'label', 'unit', p.f->'unit', 'kind', regexp_replace(p.f->>'kind', 'FieldType$', ''))) AS said
      FROM parts p
  ), written AS (
    SELECT w.line, w.at, w.f, w.x, CASE
      WHEN w.f->>'unitColumn' = '' THEN NULL
      WHEN w.f->>'unitColumn' IS NOT NULL THEN format('CASE WHEN %5$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' WHEN %4$I.%3$I::text ~ ''^[A-Z]{3}$''
          THEN %2$L::jsonb || jsonb_build_object(''value'', %5$I.%1$I::text, ''unit'', %4$I.%3$I::text) END', w.f->>'column', w.said, w.f->>'unitColumn', w.u, w.t)
      WHEN w.f->>'kind' = 'enumFieldType' THEN format('CASE WHEN %4$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' WHEN %3$L::jsonb ? %4$I.%1$I::text
          THEN %2$L::jsonb || jsonb_build_object(''value'', %3$L::jsonb->%4$I.%1$I::text) END', w.f->>'column', w.said, w.f->'choices', w.t)
      -- A quantity whose unit has no name is no known quantity, and a text that
      -- is nothing but an ID of a record or of a design tells no name.
      WHEN w.f->>'kind' = 'quantityFieldType' AND w.f->>'unit' IS NULL THEN NULL
      WHEN w.f->>'kind' = 'textFieldType' THEN format('CASE WHEN %4$I.%1$I IS NULL OR %4$I.%1$I::text !~ %3$L THEN %2$L::jsonb || jsonb_build_object(''value'', %4$I.%1$I::text) END',
        w.f->>'column', w.said, '^([0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}|[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*([._-][a-z0-9]+)*)$', w.t)
      WHEN w.f->>'kind' IN ('booleanFieldType','dateTimeFieldType') THEN format('%2$L::jsonb || jsonb_build_object(''value'', %3$I.%1$I)', w.f->>'column', w.said, w.t)
      WHEN w.f->>'kind' IN ('integerFieldType','exactDecimalFieldType','moneyFieldType','dateFieldType','timeFieldType','quantityFieldType')
        THEN format('%2$L::jsonb || jsonb_build_object(''value'', %3$I.%1$I::text)', w.f->>'column', w.said, w.t) END AS value
      FROM placed w
  ), values_ AS (
    SELECT w.line, string_agg(CASE WHEN w.x IS NULL THEN w.value
        ELSE format('CASE WHEN %1$I.%2$I IS NULL THEN %3$L::jsonb ELSE %4$s END', w.x, w.f #>> '{link,id}',
          jsonb_build_object('label', w.f->'label', 'notAvailable', true), w.value) END, ', ' ORDER BY w.at) AS said
      FROM written w WHERE w.value IS NOT NULL GROUP BY w.line
  -- Each link is followed once, however many of its fields are shown.
  ), joined AS (
    SELECT o.line, string_agg(format(' LEFT JOIN north_star_module.%1$I %2$I ON %2$I.tenant_id = $1 AND %2$I.environment_id = $2 AND %2$I.%3$I = %4$s.%2$I AND %2$I.%5$I IS NULL',
          o.link->>'table', o.link->>'by', o.link->>'id', CASE WHEN o.line THEN 'l' ELSE 'r' END, o.link->>'archived')
        || CASE WHEN o.link->>'company' IS NULL THEN '' ELSE format(' AND %I.%I = $3', o.link->>'by', o.link->>'company') END
        -- One that is a customer must be this one. One that names customers: each
        -- link that is filled names this one, and one is filled.
        || CASE WHEN o.link->'whose' IS NULL THEN '' WHEN o.link->>'whose' = 'itself' THEN format(' AND %I.%I = $7', o.link->>'by', o.link->>'id')
          ELSE coalesce((SELECT string_agg(format(' AND coalesce(%I.%I = $7, true)', o.link->>'by', n), '')
              || format(' AND num_nonnulls(%s) > 0', string_agg(format('%I.%I', o.link->>'by', n), ', '))
            FROM jsonb_array_elements_text(o.link->'whose') n), ' AND false') END, '') AS tables
      FROM (SELECT DISTINCT w.line, w.f->'link' AS link FROM written w WHERE w.x IS NOT NULL AND w.value IS NOT NULL) o GROUP BY o.line)
  SELECT (SELECT v.said FROM values_ v WHERE NOT v.line), (SELECT j.tables FROM joined j WHERE NOT j.line),
         (SELECT v.said FROM values_ v WHERE v.line), (SELECT j.tables FROM joined j WHERE j.line)
    INTO own, own_links, of_lines, line_links;
  line_company := CASE WHEN lines->>'company' IS NULL THEN '' ELSE format('AND l.%I = $3', lines->>'company') END;
  -- Of a kind of lines that can name customers: each link is empty, for the
  -- record says whose it is, or names this one.
  IF lines ? 'whose' THEN
    SELECT coalesce(string_agg(format('(l.%1$I IS NULL OR l.%1$I = $7)', n), ' AND '), 'false') INTO line_fits FROM jsonb_array_elements_text(lines->'whose') n; END IF;
  EXECUTE format('SELECT jsonb_build_object(''records'', coalesce(jsonb_agg(jsonb_build_object(''id'', r.%1$I, ''fields'',
        (SELECT coalesce(jsonb_agg(v ORDER BY n) FILTER (WHERE v IS NOT NULL), ''[]'') FROM unnest(ARRAY[%2$s]::jsonb[]) WITH ORDINALITY x(v, n))) %6$s
        ORDER BY r.%1$I) FILTER (WHERE r.place <= %3$s), ''[]''), ''more'', count(*) > %3$s)
      FROM (SELECT r.*, row_number() OVER (ORDER BY r.%1$I) AS place FROM (SELECT r.* %4$s %5$s ORDER BY r.%1$I LIMIT %3$s + 1) r) r %7$s',
      place->>'id', coalesce(own, 'NULL::jsonb'), at_most, found_rows,
      CASE WHEN after IS NULL THEN '' ELSE format('AND r.%I > $5 ', place->>'id') END
        || CASE WHEN one IS NULL THEN '' ELSE format('AND r.%I = $6', place->>'id') END,
      CASE WHEN of_lines IS NULL THEN '' ELSE format('|| jsonb_build_object(''lines'', (SELECT jsonb_build_object(''label'', %1$L::text, ''lines'',
            coalesce(jsonb_agg(jsonb_build_object(''fields'', (SELECT coalesce(jsonb_agg(v ORDER BY n) FILTER (WHERE v IS NOT NULL), ''[]'')
              FROM unnest(ARRAY[%2$s]::jsonb[]) WITH ORDINALITY x(v, n))) ORDER BY l.place) FILTER (WHERE l.place <= %3$s), ''[]''), ''more'', count(*) > %3$s%11$s)
          FROM (SELECT l.*, row_number() OVER (ORDER BY %4$s) AS place FROM (SELECT l.* FROM north_star_module.%5$I l
            WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.%6$I = r.%7$I AND l.%8$I IS NULL %9$s ORDER BY %4$s LIMIT %3$s + 1) l) l %10$s))',
          lines->>'label', of_lines, lines_at_most, CASE WHEN lines->>'number' IS NULL THEN '' ELSE format('l.%I, ', lines->>'number') END || format('l.%I', lines->>'id'),
          lines->>'table', lines->>'parent', place->>'id', lines->>'archived',
          line_company || coalesce(' AND ' || line_fits, ''), line_links,
          CASE WHEN line_fits IS NULL THEN '' ELSE format(' OR EXISTS (SELECT FROM north_star_module.%1$I l WHERE l.tenant_id = $1 AND l.environment_id = $2
              AND l.%2$I = r.%3$I AND l.%4$I IS NULL %5$s AND (%6$s) IS NOT TRUE)', lines->>'table', lines->>'parent', place->>'id', lines->>'archived',
            line_company, line_fits) END) END, own_links)
    INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), after, one, whose;
  RETURN answer; END $$;
ALTER FUNCTION north_star_internal.outside_read(uuid, uuid, uuid, jsonb, uuid, uuid, boolean, uuid) OWNER TO north_star_outside_reader;

-- 8. The one window: outside_pictures whole, and for customers whose the session
-- is, before the door and again after the read.
DROP FUNCTION north_star_internal.outside_window(uuid, text, uuid, uuid);
CREATE FUNCTION north_star_internal.outside_window(door uuid, view text, after uuid, one uuid, for_audience text DEFAULT 'everyone', session bytea DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; goes jsonb; kept jsonb; place jsonb; answer jsonb; whose uuid; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'outside.requiresReadCommitted'; END IF;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door AND x.audience = for_audience;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  SELECT x.reads INTO kept FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  IF for_audience <> 'everyone' THEN
    whose := north_star_internal.outside_customer(session, d, kept #> ARRAY['view ' || view, 'customer']);
    IF whose IS NULL THEN RETURN NULL; END IF; END IF;
  goes := north_star_internal.outside_out(d);
  place := north_star_internal.outside_place(goes, kept, 'view ' || view);
  IF place IS NULL THEN RETURN NULL; END IF; BEGIN
    answer := north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, place, after, one, false, whose);
    answer := north_star_internal.outside_picture_marks(d.tenant_id, d.environment_id, d.company_id, place, answer);
  -- The words of an error can hold a value; its number cannot.
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans x
      WHERE (x.tenant_id, x.environment_id, x.door_id, x.reads) = (d.tenant_id, d.environment_id, d.door_id, kept))
    OR (for_audience <> 'everyone' AND north_star_internal.outside_customer(session, d, place->'customer') IS DISTINCT FROM whose) THEN RETURN NULL; END IF;
  RETURN answer; END $$;
-- What a customer may ask: a page of one view, one record with its lines, and
-- one picture of a record (below).
-- Only door, session, view, record and where to go on; never whose or of which
-- company. One answer for every reason: none.
CREATE FUNCTION platform.customer_records(door uuid, session bytea, view text, after uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT north_star_internal.outside_window(door, view, after, NULL, 'customer', session)
$$;
CREATE FUNCTION platform.customer_record(door uuid, session bytea, view text, record uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT CASE WHEN record IS NOT NULL THEN north_star_internal.outside_window(door, view, NULL, record, 'customer', session) #> '{records,0}' END
$$;

-- 9. A customer's pictures. The one window of a picture: outside_pictures whole,
-- and for customers whose the session is, before the door and again after the
-- read, by the same condition of the same reader. A picture of a linked record
-- or of a line is none of this record, and is not found.
DROP FUNCTION north_star_internal.outside_picture_window(uuid, text, uuid, text);
CREATE FUNCTION north_star_internal.outside_picture_window(door uuid, view text, one uuid, wanted text, for_audience text DEFAULT 'everyone', session bytea DEFAULT NULL) RETURNS bytea
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; goes jsonb; kept jsonb; place jsonb; bare jsonb; picture jsonb; answer bytea; whose uuid; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'outside.requiresReadCommitted'; END IF;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door AND x.audience = for_audience;
  IF NOT FOUND OR one IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  SELECT x.reads INTO kept FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  IF for_audience <> 'everyone' THEN
    whose := north_star_internal.outside_customer(session, d, kept #> ARRAY['view ' || view, 'customer']);
    IF whose IS NULL THEN RETURN NULL; END IF; END IF;
  goes := north_star_internal.outside_out(d);
  place := north_star_internal.outside_place(goes, kept, 'view ' || view);
  SELECT p INTO picture FROM jsonb_array_elements(place->'pictures') p WHERE p->>'name' = wanted;
  IF picture IS NULL THEN RETURN NULL; END IF; BEGIN
    bare := place || '{"fields":[],"lines":null,"linked":[]}';
    IF north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, bare, NULL, one, false, whose) #> '{records,0}' IS NULL THEN RETURN NULL; END IF;
    SELECT c.copy INTO answer FROM north_star_internal.outside_copies(d.tenant_id, d.environment_id, d.company_id, place, picture, ARRAY[one]) c;
    -- The record can go to somebody else between these two, and get a new picture.
    IF north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, bare, NULL, one, false, whose) #> '{records,0}' IS NULL THEN RETURN NULL; END IF;
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans x
      WHERE (x.tenant_id, x.environment_id, x.door_id, x.reads) = (d.tenant_id, d.environment_id, d.door_id, kept))
    OR (for_audience <> 'everyone' AND north_star_internal.outside_customer(session, d, place->'customer') IS DISTINCT FROM whose) THEN RETURN NULL; END IF;
  RETURN answer; END $$;
CREATE FUNCTION platform.customer_picture(door uuid, session bytea, view text, record uuid, mark text) RETURNS bytea
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT north_star_internal.outside_picture_window(door, view, record, mark, 'customer', session)
$$;
-- Which of these records a view shows, for the worker alone: letter for letter
-- the condition of `outside_read` above, but that of a view for customers it
-- asks for any of several customers. Change both or neither.
DROP FUNCTION north_star_internal.outside_which(uuid, uuid, uuid, jsonb, uuid[]);
CREATE FUNCTION north_star_internal.outside_which(t uuid, e uuid, company uuid, place jsonb, records uuid[], whose uuid[] DEFAULT NULL)
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = on AS $$
DECLARE found_rows text; answer uuid[]; BEGIN
  IF t IS NULL OR e IS NULL OR company IS NULL OR (place->>'only' IS NULL AND place->>'state' IS NULL AND place->'customer' IS NULL)
    OR (place->'customer' IS NULL) <> (whose IS NULL) THEN RETURN '{}'; END IF;
  found_rows := format('FROM north_star_module.%I r WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.%I IS NULL', place->>'table', place->>'archived')
    || CASE WHEN place->>'company' IS NULL THEN '' ELSE format(' AND r.%I = $3', place->>'company') END
    || CASE WHEN place->>'only' IS NULL THEN '' ELSE format(' AND r.%I IS TRUE', place->>'only') END
    || CASE WHEN place->>'state' IS NULL THEN '' ELSE format(' AND r.%I = ANY($4)', place->>'state') END
    || CASE WHEN place->'customer' IS NULL THEN '' ELSE format(' AND r.%I = ANY($7)', place #>> '{customer,by}') END;
  EXECUTE format('SELECT coalesce(array_agg(r.%I), ''{}'') ', place->>'id') || found_rows || format(' AND r.%I = ANY($5)', place->>'id')
    INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), records, NULL::uuid, whose;
  RETURN answer; END $$;
ALTER FUNCTION north_star_internal.outside_which(uuid, uuid, uuid, jsonb, uuid[], uuid[]) OWNER TO north_star_outside_reader;
-- The customers of one type for whom somebody is let in at the company of this
-- door now. Only their pictures get a small copy: nobody could ask for another,
-- so the worker reads no such file, and a copy goes when nobody is left. It does
-- not hang on a session.
CREATE FUNCTION north_star_internal.outside_customers_in(d platform.outside_doors, customer_type text) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT a.customer_id), '{}') FROM platform.outside_accesses a JOIN platform.contact_realms r USING (tenant_id, environment_id)
   WHERE (a.tenant_id, a.environment_id, a.company_id, a.customer_type) = (d.tenant_id, d.environment_id, d.company_id, $2)
     AND a.ended_at IS NULL AND a.restore_generation = r.restore_generation
$$;
-- outside_pictures whole, but for a door for customers as well.
CREATE OR REPLACE FUNCTION north_star_internal.outside_picture_door(d platform.outside_doors) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.state = 'live' OR d.state = 'prepared' AND d.prepared_at > clock_timestamp() - interval '1 hour'
$$;
-- outside_pictures whole, and before the yes too with the link that says whose a
-- record is, as the plan has it.
CREATE OR REPLACE FUNCTION north_star_internal.outside_picture_places(d platform.outside_doors) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE goes jsonb; kept jsonb; storage jsonb; beside jsonb; BEGIN
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  IF d.state = 'live' THEN
    goes := north_star_internal.outside_out(d);
    IF goes IS NULL AND north_star_internal.outside_dark(d) = 'checking' THEN RETURN NULL; END IF;
    SELECT x.reads INTO kept FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  ELSE
    storage := platform.document_storage(d.tenant_id, d.environment_id);
    goes := CASE WHEN north_star_internal.outside_word(d.tenant_id, d.environment_id) AND north_star_internal.outside_holder_lapse(d) IS NULL
      AND EXISTS (SELECT FROM platform.active_release_pointers a WHERE (a.tenant_id, a.environment_id, a.release_id, a.fence)
        = (d.tenant_id, d.environment_id, d.release_id, d.fence))
      AND north_star_internal.outside_company_live(north_star_internal.outside_company(storage), d.tenant_id, d.environment_id, d.company_id, false) THEN d.signed END;
    IF goes IS NOT NULL THEN
      beside := north_star_internal.outside_reads_beside(goes, storage);
      kept := (SELECT jsonb_object_agg(v.key, v.value || (beside->v.key)) FROM jsonb_each(north_star_internal.outside_reads(goes, storage)) v); END IF; END IF;
  IF goes IS NULL OR kept IS NULL THEN RETURN '[]'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('place', p.place, 'picture', f.value) ORDER BY k, f.ordinality), '[]')
    FROM jsonb_object_keys(kept) k CROSS JOIN LATERAL (SELECT north_star_internal.outside_place(goes, kept, k) AS place OFFSET 0) p
      CROSS JOIN LATERAL jsonb_array_elements(p.place->'pictures') WITH ORDINALITY f WHERE p.place IS NOT NULL); END $$;
-- outside_pictures whole, and by a door for customers only of those let in. By
-- the door and not by the place: a place that says nothing of whose its records
-- are has none.
CREATE OR REPLACE FUNCTION north_star_internal.outside_pictures_wanted(d platform.outside_doors, places jsonb, field text, records uuid[])
RETURNS TABLE (record uuid, original text) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT o.record, o.original FROM jsonb_array_elements(places) x
    CROSS JOIN LATERAL north_star_internal.outside_originals(d.tenant_id, d.environment_id, d.company_id, x.value->'place', x.value->'picture',
      north_star_internal.outside_which(d.tenant_id, d.environment_id, d.company_id, x.value->'place', records,
        CASE WHEN d.audience <> 'everyone' THEN north_star_internal.outside_customers_in(d, x.value #>> '{place,customer,type}') END)) o
   WHERE x.value #>> '{picture,field}' = field
$$;

-- 10. The words an owner signs: outside_lines whole, and of a view for customers
-- who sees what; and of each address who can read it.
CREATE OR REPLACE FUNCTION north_star_internal.outside_said_beside(items jsonb, above text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH parts AS MATERIALIZED (
    SELECT p.value->>'above' AS above, p.value->>'kind' AS kind, string_agg((p.value->>'label') || coalesce(' (' || (SELECT string_agg(o.value->>'label', ', ' ORDER BY o.key)
          FROM jsonb_each(items) o WHERE o.value->>'above' = p.key) || ')', ''), ', ' ORDER BY p.key) AS said
      FROM jsonb_each(items) p WHERE p.value->>'kind' IN ('field','linked') GROUP BY 1, 2)
  SELECT coalesce((SELECT ', from the linked record: ' || p.said FROM parts p WHERE p.above = $2 AND p.kind = 'linked'), '')
      || coalesce((SELECT string_agg(', and the lines of each record, “' || (l.value->>'label') || '”, with ' || coalesce((SELECT p.said FROM parts p WHERE p.above = l.key AND p.kind = 'field'), 'nothing')
            || coalesce(', from the linked record: ' || (SELECT p.said FROM parts p WHERE p.above = l.key AND p.kind = 'linked'), ''), '' ORDER BY l.key)
          FROM jsonb_each(items) l WHERE l.value->>'above' = $2 AND l.value->>'kind' = 'lines'), '')
      || CASE WHEN NOT items->$2 ? 'ofLink' THEN '' ELSE '. Each customer sees only the records whose link “' || (items #>> ARRAY[$2, 'whose']) || '” names them'
        || coalesce((SELECT CASE WHEN NOT l.value ? 'theirs' THEN ', with their lines'
            WHEN l.value->'theirs' = '[]' THEN '. No list says which customer a line names, so no line is shown, and the customer reads that there are more lines'
            ELSE ', with their lines. A line that names another customer is left out, and the customer reads that there are more lines' END
          FROM jsonb_each(items) l WHERE l.value->>'above' = $2 AND l.value->>'kind' = 'lines'), '')
        || CASE WHEN EXISTS (SELECT FROM jsonb_each(items) l WHERE l.value->>'above' = $2 AND l.value->>'kind' = 'lines' AND l.value ? 'theirs')
            AND EXISTS (SELECT FROM jsonb_each(items) f WHERE f.value->>'above' = $2 AND f.value ? 'total')
          THEN '. The total also counts lines that this customer does not see' ELSE '' END
        || CASE WHEN EXISTS (SELECT FROM parts p WHERE p.kind = 'linked' AND (p.above = $2 OR items #>> ARRAY[p.above, 'above'] = $2))
          THEN '. Of a linked record that names a customer, or is one, these fields go only to that same customer; one of a kind that names no customer goes along as it is. Else it reads “not available”' ELSE '' END END
      -- By the kind of the field; of a line and through a link too.
      || coalesce((SELECT string_agg('. “' || (a.value->>'label') || '” is an address. '
              || CASE WHEN items->$2 ? 'ofLink' THEN 'The customer can read it' ELSE 'Everybody who opens the page can read it' END, '' ORDER BY a.key)
          FROM jsonb_each(items) a WHERE a.value ? 'isAddress' AND $2 IN (a.value->>'above', items #>> ARRAY[a.value->>'above', 'above'])), '')
$$;

-- 11. Identity: outside_lines whole, and for a door for customers which parts stay
-- off. How many records go out is told for everyone's pages alone: no customer
-- sees the sum of all customers' records, it would count those nobody was let in
-- for, and the reader would have to read without a customer.
CREATE OR REPLACE FUNCTION platform.outside_door_counted(t uuid, e uuid, identity_key bytea, company uuid, door uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.staff_sessions := north_star_internal.staff_decision_session(t, e, identity_key); d platform.outside_doors; stay_off text[]; views jsonb; BEGIN
  SELECT x.* INTO d FROM platform.outside_doors x JOIN platform.active_release_pointers a USING (tenant_id, environment_id, release_id, fence)
    WHERE (x.tenant_id, x.environment_id, x.door_id, x.state) = (t, e, door, 'prepared')
      AND (x.company_id, x.holder_principal_id) = (company, s.principal_id)
      AND (t, e) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id());
  IF d.door_id IS NULL OR NOT north_star_internal.outside_word(t, e) OR north_star_internal.outside_holder_lapse(d) IS NOT NULL THEN RETURN NULL; END IF;
  stay_off := north_star_internal.outside_unheld(d, (SELECT coalesce(jsonb_object_agg(i.key, i.value->'asks'), '{}') FROM jsonb_each(d.signed) i WHERE i.value ? 'asks')); BEGIN
    views := CASE WHEN d.audience <> 'everyone' THEN '[]' ELSE north_star_internal.outside_counted(t, e, d.company_id, d.signed,
      north_star_internal.outside_reads(d.signed, platform.document_storage(t, e))) END;
  EXCEPTION WHEN lock_not_available THEN views := NULL; END;
  -- What stands on a part that stays off is not named again.
  RETURN jsonb_build_object('views', views, 'off', (SELECT coalesce(jsonb_agg((i.value->>'label') || ' in “' || (d.signed #>> ARRAY[i.value->>'above', 'label']) || '”' ORDER BY i.key), '[]')
    FROM jsonb_each(d.signed) i WHERE i.key = ANY (stay_off) AND (i.value->>'above') <> ALL (stay_off))); END $$;

-- 12. The same job ends sessions of both logins for people outside.
GRANT north_star_customer TO north_star_visitor_sessions WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;
CREATE OR REPLACE FUNCTION platform.outside_sessions_end() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*) FILTER (WHERE pg_terminate_backend(a.pid))::integer FROM pg_stat_activity a
   WHERE a.usename IN ('north_star_visitor', 'north_star_customer') AND a.backend_type = 'client backend'
     AND (a.backend_start < clock_timestamp() - interval '5 minutes'
       OR a.state LIKE 'idle in transaction%' AND a.state_change < clock_timestamp() - interval '10 seconds'
       OR a.state NOT LIKE 'idle%' AND a.query_start < clock_timestamp() - interval '5 seconds')
$$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'north_star_internal'::regnamespace
        AND p.proname IN ('outside_customer_place','outside_customer_place_once','outside_customer_now','outside_access_only_ends','outside_session_only_ends','outside_access_lapsed',
          'outside_access_by','outside_access_of','outside_customer','outside_read','outside_window',
          'outside_picture_window','outside_which','outside_customers_in')
      OR p.pronamespace = 'platform'::regnamespace AND p.proname IN ('customer_session_start','customer_session_seen','customer_session_end',
          'customer_records','customer_record','customer_picture') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.customer_records(uuid, bytea, text, uuid), platform.customer_record(uuid, bytea, text, uuid),
  platform.customer_picture(uuid, bytea, text, uuid, text) TO north_star_customer;
