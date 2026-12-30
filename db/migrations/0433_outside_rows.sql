-- BANK-LINK-1: a connection brings rows for a source.
--
-- WHAT IS GENERAL. A connection (0150) of a registered service brings rows: a number that
-- never changes, a day, an amount or a quantity, words, pending or settled. They are kept
-- here with every form they had. Which source they fill says a small register of takers;
-- lines of accounts with statements (0426) are the first. A source without a taker of its
-- own is the list of these rows itself. No service, bank or country stands here.
--
-- ONLY READING. Nothing here writes an entry, a match or a payment. A row that is pending
-- is never a line. A line that is matched, on a reconciliation or in closed books, and a
-- line that came by a file, is never changed from outside: the row waits for a person.
--
-- NOTHING LOST IN SILENCE. Every settled row from the first day on stands on a line that
-- stands, or waits, or was left by a person by name. One trigger on the lines holds that,
-- whoever makes a line go.
--
-- ONCE ONLY. One ticket is one page of one asking. The page, its rows, its lines and the
-- bookmark are kept in one transaction, or none of it.
--
-- Lock order: company; the account (bank_account_lock); the connection's row; the
-- reconciliation. Whoever only begins, ends or words a connection takes its row alone.
CREATE ROLE north_star_rows_worker LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
-- What it is handed holds words of bank lines: an answer the database cannot read is written to the
-- server's log without them (0047, 0116).
ALTER ROLE north_star_rows_worker SET log_error_verbosity = 'terse';
ALTER ROLE north_star_rows_worker SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_rows_worker SET log_parameter_max_length = 0;
GRANT USAGE ON SCHEMA platform TO north_star_rows_worker;

-- The registered services: each has a connector ID of its own, so the transport refuses
-- the key of one for another. None ships: an adapter brings its row.
CREATE TABLE platform.outside_services (
  connector_id text PRIMARY KEY CHECK (connector_id ~ '^[a-z][a-z0-9-]{1,47}$'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 100),
  brings text NOT NULL CHECK (brings IN ('money','quantity')),
  -- Where a person takes the key away at the service. Text, never a link.
  key_ends text NOT NULL CHECK (char_length(key_ends) BETWEEN 1 AND 300)
);
-- Who takes rows of a kind. The functions are north_star_internal's, by name.
CREATE TABLE platform.outside_takers (
  source_id text PRIMARY KEY,
  brings text NOT NULL CHECK (brings IN ('money','quantity')),
  -- What the person who makes the connection has to hold beside the owner's seat.
  permission_id text, resource_id text,
  -- (company, account) holds what the rows go into; (company, account) why it takes none now;
  -- (connection, asking) takes them; (company, release, fence) who reads them; (company)
  -- shows what a row stands on or may be: key, day, amount, words. The act by which a person
  -- answers a row is a button, so it is registered beside the buttons (registerRowsTaker).
  hold_function text, ready_function text, take_function text, read_function text, show_function text,
  CHECK ((permission_id IS NULL) = (resource_id IS NULL)),
  CHECK (num_nulls(hold_function, ready_function, take_function, read_function, show_function) IN (0, 5))
);
INSERT INTO platform.outside_takers VALUES
  ('northstar.bank:source.lines','money','northstar.ledger:permission.bank_reconcile','northstar.ledger:capability.bank',
    'bank_rows_hold','bank_rows_ready','bank_rows_take','bank_lines_may','bank_rows_shown'),
  ('northstar.outside:source.rows','quantity',NULL,NULL,NULL,NULL,NULL,NULL,NULL);

CREATE TABLE platform.outside_feeds (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  connector_id text NOT NULL REFERENCES platform.outside_services,
  source_id text NOT NULL REFERENCES platform.outside_takers,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 100),
  account_there text NOT NULL CHECK (char_length(account_there) BETWEEN 1 AND 100 AND account_there !~ '[[:cntrl:]]'),
  account_id uuid, currency_code text REFERENCES platform.ledger_currencies (currency_code),
  first_day date NOT NULL CHECK (isfinite(first_day)),
  made_by uuid NOT NULL,
  -- One value of one parameter; it is never an address.
  bookmark text CHECK (char_length(bookmark) <= 2000),
  next_at timestamptz NOT NULL DEFAULT clock_timestamp(), asked_at timestamptz, tries integer NOT NULL DEFAULT 0,
  -- A balance that did not fit is asked once more, from the first day on.
  ask_all boolean NOT NULL DEFAULT false, asked_all boolean NOT NULL DEFAULT false,
  last_good_at timestamptz,
  broken_since timestamptz,
  broken_why text CHECK (broken_why IN ('keyRefused','lapsed','notReached','busy','contract','otherAccount','otherCurrency','personLeft','accountTakesNone','companyEnded','endless')),
  broken_detail text CHECK (char_length(broken_detail) <= 100),
  -- The balance less all settled rows, as the first finished asking had it, and what the last one lacks.
  balance_start numeric, balance_lacks numeric, balance_since timestamptz,
  ended_at timestamptz,
  -- A key that still works at the service, until a person says it is taken away there.
  key_left_since timestamptz, key_gone_by uuid, key_gone_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, connection_id), UNIQUE (connection_id),
  CHECK ((broken_since IS NULL) = (broken_why IS NULL)),
  CHECK ((account_id IS NULL) = (currency_code IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections,
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts
);
CREATE UNIQUE INDEX outside_feeds_account_once ON platform.outside_feeds
  (tenant_id, environment_id, company_id, account_id, currency_code) WHERE ended_at IS NULL AND account_id IS NOT NULL;
-- Inside one customer only: a typed account proves nothing about another customer's.
CREATE UNIQUE INDEX outside_feeds_there_once ON platform.outside_feeds
  (tenant_id, environment_id, connector_id, lower(account_there)) WHERE ended_at IS NULL;
CREATE INDEX outside_feeds_due ON platform.outside_feeds (next_at) WHERE ended_at IS NULL;

CREATE TABLE platform.outside_fetches (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  fetch_id uuid NOT NULL DEFAULT gen_random_uuid(),
  from_day date NOT NULL, bookmark_first text,
  state text NOT NULL DEFAULT 'asking' CHECK (state IN ('asking','finished','failed')),
  why text, pages integer NOT NULL DEFAULT 0 CHECK (pages >= 0), rows_came integer NOT NULL DEFAULT 0,
  ticket uuid UNIQUE, ticket_until timestamptz,
  whole_first date, whole_last date, balance numeric,
  begun_at timestamptz NOT NULL DEFAULT clock_timestamp(), ended_at timestamptz,
  -- Since when page follows page. A stop of an hour, ours or the service's, begins it anew.
  going_since timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, fetch_id),
  CHECK ((ticket IS NULL) = (ticket_until IS NULL)), CHECK ((state = 'asking') = (ended_at IS NULL)),
  CHECK (state = 'asking' OR ticket IS NULL),
  CHECK ((whole_first IS NULL) = (whole_last IS NULL) AND whole_last >= whole_first AND (whole_first IS NULL OR state = 'finished')),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.outside_feeds
);
CREATE UNIQUE INDEX outside_fetches_one_asking ON platform.outside_fetches (connection_id) WHERE state = 'asking';
CREATE INDEX outside_fetches_of ON platform.outside_fetches (tenant_id, environment_id, connection_id, begun_at);

CREATE TABLE platform.outside_rows (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  -- The service's own number. It is never the bank's number of a line.
  number text NOT NULL CHECK (char_length(number) BETWEEN 1 AND 200),
  row_id uuid NOT NULL DEFAULT gen_random_uuid(),
  day date NOT NULL CHECK (isfinite(day)),
  amount bigint, quantity numeric, unit text CHECK (char_length(unit) BETWEEN 1 AND 40),
  words text NOT NULL CHECK (char_length(words) <= 500),
  bank_number text CHECK (char_length(bank_number) BETWEEN 1 AND 200),
  state text NOT NULL CHECK (state IN ('pending','settled','gone')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  taken_version integer NOT NULL DEFAULT 0,
  -- What became of it. `stands`: on what the taker made or found, by its key (stands_on). `waits`: for a person, or (`new`) for
  -- the last page. `left`: a person said so. `kept`: the source has no taker of its own.
  stand text NOT NULL CHECK (stand IN ('pending','gone','early','none','kept','stands','waits','left')),
  why text CHECK (why IN ('new','ahead','alike','changed','held','closed','many','file','gone')),
  stands_on uuid,
  -- What it may be, where nobody can tell.
  may_be uuid,
  left_by uuid, left_at timestamptz,
  seen_in uuid NOT NULL, not_shown boolean NOT NULL DEFAULT false,
  first_seen timestamptz NOT NULL DEFAULT clock_timestamp(), changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, connection_id, number), UNIQUE (row_id),
  CHECK (num_nonnulls(amount, quantity) = 1 AND (quantity IS NULL) = (unit IS NULL)),
  CHECK ((stand = 'waits') = (why IS NOT NULL)),
  CHECK ((stand = 'left') = (left_by IS NOT NULL) AND (left_by IS NULL) = (left_at IS NULL)),
  CHECK (stand <> 'stands' OR stands_on IS NOT NULL),
  CHECK (stands_on IS NULL OR stand IN ('stands','waits','left')),
  -- A settled row stands on a line, waits, or was left; or it is none that is asked for.
  CHECK (CASE state WHEN 'settled' THEN stand NOT IN ('pending','gone') WHEN 'pending' THEN stand IN ('pending','waits','left')
    ELSE stand IN ('gone','waits','left') END),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.outside_feeds
);
CREATE UNIQUE INDEX outside_rows_once ON platform.outside_rows (connection_id, stands_on) WHERE stands_on IS NOT NULL;
CREATE INDEX outside_rows_stand_on ON platform.outside_rows (tenant_id, environment_id, stands_on) WHERE stands_on IS NOT NULL;
CREATE INDEX outside_rows_by_day ON platform.outside_rows (tenant_id, environment_id, connection_id, day);
CREATE TABLE platform.outside_row_versions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  number text NOT NULL, version integer NOT NULL, fetch_id uuid NOT NULL,
  day date NOT NULL, amount bigint, quantity numeric, unit text, words text NOT NULL, bank_number text, state text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, connection_id, number, version),
  FOREIGN KEY (tenant_id, environment_id, connection_id, number) REFERENCES platform.outside_rows,
  FOREIGN KEY (tenant_id, environment_id, fetch_id) REFERENCES platform.outside_fetches
);
DO $walls$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['outside_services','outside_takers','outside_feeds','outside_fetches','outside_rows','outside_row_versions'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', name);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE OR TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.bank_rows_frozen()', name || '_no_delete', name); END LOOP;
  CREATE TRIGGER outside_row_versions_frozen BEFORE UPDATE ON platform.outside_row_versions FOR EACH STATEMENT
    EXECUTE FUNCTION north_star_internal.bank_rows_frozen(); END $walls$;

-- A coming-in by a connection.
ALTER TABLE platform.bank_imports ADD COLUMN connection_id uuid REFERENCES platform.connections (connection_id),
  DROP CONSTRAINT bank_imports_way_check,
  ADD CONSTRAINT bank_imports_way_check CHECK (way IN ('file','read','statement','connection')),
  ADD CONSTRAINT bank_imports_by_connection CHECK ((way = 'connection') = (connection_id IS NOT NULL));
CREATE INDEX bank_imports_of_connection ON platform.bank_imports (tenant_id, environment_id, connection_id) WHERE connection_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Whose keys, and who may change such a connection: as MAIL-1 has it, by its names.
-- Whoever joins the two makes one list and keeps one guard.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.connection_key_logins() RETURNS TABLE (connector_id text, key_login name)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.connector_id, 'north_star_rows_worker'::name FROM platform.outside_services s $$;
CREATE FUNCTION north_star_internal.connection_key_login(connector text) RETURNS name
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT k.key_login FROM north_star_internal.connection_key_logins() k WHERE k.connector_id = connector),
    'north_star_connector_worker'::name) $$;
CREATE OR REPLACE FUNCTION platform.connection_secret_read(scope_company uuid, scope_connection uuid, scope_slot text)
RETURNS TABLE (version integer, kek_id text, nonce bytea, ciphertext bytea, aad text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF session_user <> 'north_star_rows_worker' THEN
    PERFORM north_star_internal.connection_guard(scope_company,'worker'); END IF;
  RETURN QUERY SELECT o.version,o.kek_id,o.nonce,o.ciphertext,o.aad FROM platform.connection_secret_slots o
    JOIN platform.connections oc USING (tenant_id,environment_id,company_id,connection_id)
   WHERE (o.tenant_id,o.environment_id,o.company_id,o.connection_id,o.slot) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_connection,scope_slot)
     AND north_star_internal.connection_key_login(oc.connector_id) = session_user
     AND o.retired_at IS NULL AND oc.status IN ('draft','active','paused'); END $$;
CREATE FUNCTION north_star_internal.connection_kind_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE kind text; person uuid := north_star_internal.connection_principal(); BEGIN
  IF TG_TABLE_NAME = 'connections' THEN
    kind := NEW.connector_id;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.enabled_by IS NOT NULL AND NEW.enabled_by IS DISTINCT FROM OLD.enabled_by THEN
        SELECT d.principal_id INTO person FROM platform.staff_decision_proofs d
          WHERE (d.tenant_id,d.environment_id,d.proof_id)=(NEW.tenant_id,NEW.environment_id,NEW.enabled_by); END IF; END IF;
  ELSE SELECT c.connector_id INTO kind FROM platform.connections c WHERE c.connection_id = NEW.connection_id; END IF;
  IF session_user = 'north_star_connector_worker' OR EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.key_login = session_user) THEN
    IF north_star_internal.connection_key_login(kind) <> session_user THEN
      RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501'; END IF;
  ELSIF session_user <> (SELECT pg_get_userbyid(r.relowner) FROM pg_class r WHERE r.oid = TG_RELID)
     AND EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.connector_id = kind)
     AND NOT coalesce(north_star_internal.standing_is_owner(NEW.tenant_id,NEW.environment_id,person),false) THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE='42501'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER kind_guard BEFORE INSERT OR UPDATE ON platform.connections
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.connection_kind_guard();
CREATE TRIGGER kind_guard BEFORE INSERT OR UPDATE ON platform.connection_secret_slots
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.connection_kind_guard();

-- Whether this person may have such a connection: the owner's seat, and what the taker names.
CREATE FUNCTION north_star_internal.outside_person(company uuid, source text, person uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(north_star_internal.standing_is_owner(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $3), false)
    AND EXISTS (SELECT FROM platform.outside_takers k WHERE k.source_id = $2 AND (k.permission_id IS NULL OR EXISTS (SELECT FROM
      north_star_internal.standing_live_grants(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $3, $1, k.permission_id, k.resource_id))))
$$;
CREATE FUNCTION north_star_internal.outside_call(name text, company uuid, account uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE said text; BEGIN
  IF name IS NOT NULL THEN EXECUTE format('SELECT north_star_internal.%I($1,$2)::text', name) INTO said USING company, account; END IF;
  RETURN nullif(said, ''); END $$;

-- The passkey that switches it on: 0150's decision. The general functions keep their
-- bodies; a connection that brings rows is asked apart.
ALTER FUNCTION north_star_internal.connection_staff_authority(uuid,uuid,uuid,uuid,text,text,uuid[]) RENAME TO connection_staff_authority_general;
ALTER FUNCTION north_star_internal.connection_staff_terms(uuid,uuid,uuid,uuid,text,text,uuid) RENAME TO connection_staff_terms_general;
CREATE FUNCTION north_star_internal.connection_staff_authority(t uuid,e uuid,p uuid,c uuid,kind text,answer text,ids uuid[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN EXISTS (SELECT FROM platform.connections x JOIN north_star_internal.connection_key_logins() k USING (connector_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c) AND x.connection_id = ANY(ids))
    THEN coalesce(north_star_internal.standing_is_owner(t,e,p),false)
    ELSE north_star_internal.connection_staff_authority_general(t,e,p,c,kind,answer,ids) END $$;
CREATE FUNCTION north_star_internal.connection_staff_terms(t uuid,e uuid,p uuid,c uuid,kind text,answer text,target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE facts jsonb := north_star_internal.connection_staff_terms_general(t,e,p,c,kind,answer,target); f platform.outside_feeds; BEGIN
  IF facts IS NULL OR NOT EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.connector_id = facts->>'connector') THEN RETURN facts; END IF;
  SELECT * INTO f FROM platform.outside_feeds x WHERE (x.tenant_id,x.environment_id,x.company_id,x.connection_id)=(t,e,c,target) AND x.ended_at IS NULL;
  -- The person who filled it in signs it, and nobody for them.
  IF f.connection_id IS NULL OR f.made_by IS DISTINCT FROM p THEN RETURN NULL; END IF;
  RETURN facts || jsonb_strip_nulls(jsonb_build_object('label', 'Read all movements'||CASE WHEN f.currency_code IS NULL THEN '' ELSE ' and the balance' END
      ||' of '||f.account_there||' at '||(SELECT s.label FROM platform.outside_services s WHERE s.connector_id = f.connector_id)||' from '||to_char(f.first_day,'YYYY-MM-DD')||' on. It only reads. '
      ||CASE WHEN f.account_id IS NULL THEN 'Owners of this company see them.' ELSE 'Everybody who may match the lines of this account sees them.' END,
    'account', f.account_there, 'fills', (SELECT a.account_code||' '||a.label FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,f.account_id)),
    'currency', f.currency_code, 'from', to_char(f.first_day,'YYYY-MM-DD'))); END $$;

-- ---------------------------------------------------------------------------
-- From 0426 and 0427, each said anew with one thing more.
-- ---------------------------------------------------------------------------
-- From 0427: a row of a connection that has its line names it (`lineId`), so a second equal
-- payment is new and not the first one again. No file can send that word (bank_came).
CREATE OR REPLACE FUNCTION north_star_internal.bank_lines_plan(company uuid, account uuid, currency text, lines jsonb,
  first date, last date, whole boolean, says jsonb, starting uuid)
RETURNS TABLE (n integer, day date, amount bigint, words text, bank_number text, verdict text, line_id uuid, late boolean)
-- Nothing tells the planner how long a list is, so it takes each for a short one and goes
-- through them pair by pair, 7 s for 5,000 lines. Hashed, as the reports of 0404.
LANGUAGE plpgsql STABLE ROWS 5000 SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY
  WITH came AS MATERIALIZED (SELECT x.n::integer AS n, (l->>'date')::date AS day, (l->>'amount')::bigint AS amount,
        l->>'description' AS words, nullif(l->>'number', '') AS num, (l->>'lineId')::uuid AS tied,
        lower(btrim(regexp_replace(l->>'description', '\s+', ' ', 'g'))) AS alike
      FROM jsonb_array_elements($4) WITH ORDINALITY AS x(l, n)),
    stands AS MATERIALIZED (SELECT s.line_id, s.day, s.amount, s.words, s.bank_number AS num,
        lower(btrim(regexp_replace(s.words, '\s+', ' ', 'g'))) AS alike, i.recorded_at, s.place,
        b.line_id IS NOT NULL OR coalesce(k.matched, 0) <> 0 AS held
      FROM platform.bank_lines s JOIN platform.bank_imports i
        ON (i.tenant_id, i.environment_id, i.import_id) = (s.tenant_id, s.environment_id, s.import_id)
      LEFT JOIN platform.bank_statement_lines b ON (b.tenant_id, b.environment_id, b.line_id) = (s.tenant_id, s.environment_id, s.line_id) AND b.held
      LEFT JOIN platform.bank_line_totals k ON (k.tenant_id, k.environment_id, k.line_id) = (s.tenant_id, s.environment_id, s.line_id)
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.account_id, s.currency_code) = (t, e, $1, $2, $3) AND s.live
        AND (s.day BETWEEN $5 AND $6 OR s.bank_number IN (SELECT c.num FROM came c WHERE c.num IS NOT NULL))),
    -- The bank's number proves the same line only with the same day and amount.
    by_number AS MATERIALIZED (SELECT c.n, s.line_id FROM came c JOIN stands s ON s.line_id = c.tied
      UNION ALL (SELECT DISTINCT ON (c.n) c.n, s.line_id FROM came c JOIN stands s ON (s.num, s.day, s.amount) = (c.num, c.day, c.amount)
        WHERE c.tied IS NULL AND NOT EXISTS (SELECT FROM came y WHERE y.tied = s.line_id)
      ORDER BY c.n, s.recorded_at, s.place, s.line_id)),
    came_1 AS MATERIALIZED (SELECT * FROM came c WHERE NOT EXISTS (SELECT FROM by_number x WHERE x.n = c.n)),
    stands_1 AS MATERIALIZED (SELECT * FROM stands s WHERE NOT EXISTS (SELECT FROM by_number x WHERE x.line_id = s.line_id)),
    -- Neither has a number: counted by day, amount and words.
    counted AS MATERIALIZED (SELECT c.n, s.line_id
      FROM (SELECT x.*, row_number() OVER (PARTITION BY x.day, x.amount, x.alike ORDER BY x.n) AS nth FROM came_1 x WHERE x.num IS NULL) c
      JOIN (SELECT x.*, row_number() OVER (PARTITION BY x.day, x.amount, x.alike ORDER BY x.recorded_at, x.place, x.line_id) AS nth
          FROM stands_1 x WHERE x.num IS NULL) s ON (s.day, s.amount, s.alike, s.nth) = (c.day, c.amount, c.alike, c.nth)),
    came_2 AS MATERIALIZED (SELECT * FROM came_1 c WHERE NOT EXISTS (SELECT FROM counted x WHERE x.n = c.n)),
    stands_2 AS MATERIALIZED (SELECT * FROM stands_1 s WHERE NOT EXISTS (SELECT FROM counted x WHERE x.line_id = s.line_id)),
    -- The day and amount of a line that this list does not show by its own number: other
    -- words, another number, or a number on one side only. Counted too.
    near AS MATERIALIZED (SELECT c.n, s.line_id
      FROM (SELECT x.*, row_number() OVER (PARTITION BY x.day, x.amount ORDER BY x.n) AS nth FROM came_2 x) c
      JOIN (SELECT x.*, row_number() OVER (PARTITION BY x.day, x.amount ORDER BY x.recorded_at, x.place, x.line_id) AS nth FROM stands_2 x) s
        ON (s.day, s.amount, s.nth) = (c.day, c.amount, c.nth)),
    came_3 AS MATERIALIZED (SELECT * FROM came_2 c WHERE NOT EXISTS (SELECT FROM near x WHERE x.n = c.n)),
    stands_3 AS MATERIALIZED (SELECT s.*, ($7 OR (s.day > $5 AND s.day < $6)) AND s.day BETWEEN $5 AND $6 AS shown
      FROM stands_2 s WHERE NOT EXISTS (SELECT FROM near x WHERE x.line_id = s.line_id)),
    -- The same number with another day or amount. A number that several lines here have, as
    -- the reference of a contract, says nothing.
    renumbered AS MATERIALIZED (SELECT c.n, s.line_id, s.held FROM came_3 c JOIN stands_3 s ON s.num = c.num
      WHERE (SELECT count(*) FROM stands x WHERE x.num = c.num) = 1),
    -- The same words and amount, on a day this list shows whole and without it: it moved.
    moved AS MATERIALIZED (SELECT c.n, s.line_id, s.held
      FROM (SELECT x.*, row_number() OVER (PARTITION BY x.amount, x.alike ORDER BY x.day, x.n) AS nth
          FROM came_3 x WHERE NOT EXISTS (SELECT FROM renumbered y WHERE y.n = x.n)) c
      JOIN (SELECT x.*, row_number() OVER (PARTITION BY x.amount, x.alike ORDER BY x.day, x.recorded_at, x.place, x.line_id) AS nth
          FROM stands_3 x WHERE x.shown AND NOT x.held AND NOT EXISTS (SELECT FROM renumbered y WHERE y.line_id = x.line_id)) s
        ON (s.amount, s.alike, s.nth) = (c.amount, c.alike, c.nth) AND abs(c.day - s.day) <= 7),
    other AS MATERIALIZED (SELECT * FROM renumbered UNION ALL SELECT * FROM moved),
    missing AS MATERIALIZED (SELECT s.* FROM stands_3 s WHERE s.shown AND NOT s.held AND NOT EXISTS (SELECT FROM other x WHERE x.line_id = s.line_id)),
    edges AS MATERIALIZED (SELECT d.day FROM (VALUES ($5), ($6)) d(day)
      WHERE NOT $7
        AND EXISTS (SELECT FROM platform.bank_imports i
          WHERE (i.tenant_id, i.environment_id, i.company_id, i.account_id, i.currency_code, i.state) = (t, e, $1, $2, $3, 'stands')
            AND (d.day = $5 AND i.last_day = d.day OR d.day = $6 AND i.first_day = d.day))
        AND NOT EXISTS (SELECT FROM platform.bank_imports i
          WHERE (i.tenant_id, i.environment_id, i.company_id, i.account_id, i.currency_code, i.state) = (t, e, $1, $2, $3, 'stands')
            AND (d.day > i.first_day AND d.day < i.last_day OR i.whole AND d.day BETWEEN i.first_day AND i.last_day)))
  SELECT q.n, q.day, q.amount, q.words, q.num, q.verdict, CASE WHEN q.verdict <> 'new' THEN q.found END,
      q.verdict IN ('new', 'changed') AND EXISTS (SELECT FROM platform.bank_reconciliations r
        WHERE (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code) = (t, e, $1, $2, $3)
          AND r.state <> 'discarded' AND r.reconciliation_id IS DISTINCT FROM $9 AND q.day BETWEEN r.period_start AND r.period_end)
    FROM (
      SELECT c.n, c.day, c.amount, c.words, c.num, coalesce(x.line_id, k.line_id, w.line_id, o.line_id) AS found, CASE
          WHEN x.line_id IS NOT NULL THEN 'here'
          WHEN k.line_id IS NOT NULL AND NOT EXISTS (SELECT FROM edges g WHERE g.day = c.day) THEN 'here'
          WHEN coalesce(k.line_id, w.line_id) IS NOT NULL THEN CASE north_star_internal.bank_said($8, 'again', c.n::text)
            WHEN 'same' THEN 'here' WHEN 'other' THEN 'new' ELSE 'askAgain' END
          WHEN o.line_id IS NOT NULL THEN CASE north_star_internal.bank_said($8, 'changed', c.n::text)
            WHEN 'changed' THEN CASE WHEN o.held THEN 'bound' ELSE 'changed' END WHEN 'other' THEN 'new' ELSE 'askChanged' END
          ELSE 'new' END AS verdict
        FROM came c LEFT JOIN by_number x ON x.n = c.n LEFT JOIN counted k ON k.n = c.n LEFT JOIN near w ON w.n = c.n
        LEFT JOIN other o ON o.n = c.n
      UNION ALL
      SELECT NULL, s.day, s.amount, s.words, s.num, s.line_id, coalesce(north_star_internal.bank_said($8, 'missing', s.line_id::text), 'askMissing')
        FROM missing s) q
    ORDER BY q.n NULLS LAST, q.day, q.found; END $$;
-- From 0426: what came by a connection is called so.
CREATE OR REPLACE FUNCTION north_star_internal.bank_import_name(i platform.bank_imports) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce($1.file_name, CASE WHEN $1.way = 'connection' THEN 'By the connection, ' || to_char(north_star_internal.ledger_business_day($1.company_id, $1.recorded_at), 'YYYY-MM-DD') END, 'Typed ' || to_char($1.first_day, 'YYYY-MM-DD') || ' to ' || to_char($1.last_day, 'YYYY-MM-DD'))
$$;
-- From 0426: a connection's rows wait by themselves when their line goes, so it is not named
-- among the statements that have to come in again.
CREATE OR REPLACE FUNCTION north_star_internal.bank_counted_since(coming uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(north_star_internal.bank_import_name(x) ORDER BY x.recorded_at, x.import_id), '[]')
    FROM platform.bank_imports x JOIN platform.bank_imports i
      ON (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code) = (i.tenant_id, i.environment_id, i.company_id, i.account_id, i.currency_code)
    WHERE (i.tenant_id, i.environment_id, i.import_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND x.state = 'stands' AND x.recorded_at > i.recorded_at AND x.lines_here > 0 AND x.way <> 'connection'
      AND EXISTS (SELECT FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (i.tenant_id, i.environment_id, i.import_id)
        AND l.live AND l.day BETWEEN x.first_day AND x.last_day)
$$;
-- A connection that still goes on and changed lines of this coming-in, or brought again what
-- it had changed or withdrawn. What it brought cannot be taken back before it is ended.
CREATE FUNCTION north_star_internal.bank_connection_since(coming uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT f.label FROM platform.bank_imports i
    JOIN platform.bank_imports x ON (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code, x.state) = (i.tenant_id, i.environment_id, i.company_id, i.account_id, i.currency_code, 'stands')
      AND x.import_id <> i.import_id AND x.recorded_at >= i.recorded_at
    JOIN platform.outside_feeds f ON f.connection_id = x.connection_id AND f.ended_at IS NULL
    WHERE (i.tenant_id, i.environment_id, i.import_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND (EXISTS (SELECT FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id, l.gone_import_id) = (i.tenant_id, i.environment_id, i.import_id, x.import_id))
        OR EXISTS (SELECT FROM platform.bank_lines g JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.import_id) = (x.tenant_id, x.environment_id, x.import_id)
            AND ((l.day, l.amount) = (g.day, g.amount) OR l.bank_number = g.bank_number)
          WHERE (g.tenant_id, g.environment_id, g.gone_import_id) = (i.tenant_id, i.environment_id, i.import_id)))
    ORDER BY x.recorded_at DESC, x.import_id LIMIT 1
$$;
-- From 0426: not what a living connection brought.
CREATE OR REPLACE FUNCTION north_star_internal.bank_take_back(company uuid, args jsonb, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  i platform.bank_imports; reason text := nullif(btrim(coalesce(args->>'reason', '')), ''); bound integer; gone integer; later text; BEGIN
  IF args - ARRAY['act','importId','reason'] <> '{}' OR char_length(reason) > 500 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF reason IS NULL THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  SELECT * INTO i FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.company_id, x.import_id)
    = (t, e, company, north_star_internal.bank_uuid(args->'importId'));
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.importUnavailable'; END IF;
  PERFORM north_star_internal.bank_account_lock(company, i.account_id, false);
  SELECT * INTO i FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.import_id) = (t, e, i.import_id);
  IF i.state <> 'stands' THEN RAISE EXCEPTION 'bank.importTakenBack'; END IF;
  IF i.reconciliation_id IS NOT NULL THEN RAISE EXCEPTION 'bank.importOfReconciliation'; END IF;
  -- While the connection lives it would only come again.
  IF EXISTS (SELECT FROM platform.outside_feeds f WHERE f.connection_id = i.connection_id AND f.ended_at IS NULL) THEN RAISE EXCEPTION 'bank.importOfConnection'; END IF;
  -- By the tick a person takes back only what they brought themselves.
  IF north_star_internal.role_press_only('prepareMonth', company, 'northstar.ledger:permission.bank_reconcile',
      'northstar.ledger:capability.bank') AND i.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid THEN
    RAISE EXCEPTION 'bank.notYourImport'; END IF;
  SELECT count(*) INTO bound FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id)
    AND l.live AND north_star_internal.bank_line_bound(l.line_id);
  IF bound > 0 THEN RAISE EXCEPTION 'bank.linesBound: %', bound; END IF;
  later := north_star_internal.bank_connection_since(i.import_id);
  IF later <> '' THEN RAISE EXCEPTION 'bank.importConnectionFirst: %', later; END IF;
  -- A later one stands on a line of this: that one goes first, or its line would be nobody's.
  IF EXISTS (SELECT FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id)
      AND l.gone_import_id IS NOT NULL) THEN
    RAISE EXCEPTION 'bank.importReplacedSince: %', (SELECT north_star_internal.bank_import_name(x)
      FROM platform.bank_lines l JOIN platform.bank_imports x ON (x.tenant_id, x.environment_id, x.import_id) = (l.tenant_id, l.environment_id, l.gone_import_id)
      WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id) ORDER BY x.recorded_at DESC LIMIT 1); END IF;
  -- What it had changed or withdrawn stands up again, but never beside the same line.
  later := north_star_internal.bank_came_again(i.import_id);
  IF later IS NOT NULL THEN RAISE EXCEPTION 'bank.importCameAgain: %', later; END IF;
  gone := north_star_internal.bank_withdraw(i.import_id, 'takenBack', reason, invocation);
  RETURN jsonb_build_object('fact', 'statementTakenBack', 'old', jsonb_build_object('importId', i.import_id, 'state', 'stands'),
    'new', jsonb_build_object('importId', i.import_id, 'state', 'takenBack', 'lines', gone)); END $$;
-- From 0427: the day a connection was asked last with success.
DROP FUNCTION north_star_internal.bank_source_lines(uuid,uuid,bigint,boolean);
CREATE FUNCTION north_star_internal.bank_source_lines(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, day date, words text, amount numeric, currency text, bank_number text, statement text, stands text, matched text, fetched date)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::date, NULL::text, NULL::numeric, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::date; RETURN; END IF;
  RETURN QUERY
    SELECT l.line_id::text, a.account_code || ' ' || a.label, l.day, l.words, round(l.amount / 10::numeric ^ u.minor_unit, u.minor_unit),
        l.currency_code, l.bank_number, north_star_internal.bank_import_name(i),
        coalesce(r.state, 'none'), CASE WHEN north_star_internal.bank_line_left(l.line_id) = 0 THEN 'yes' ELSE 'no' END,
        -- The last good asking of the connection that brought it.
        CASE WHEN o.last_good_at IS NOT NULL THEN north_star_internal.ledger_business_day(company, o.last_good_at) END
      FROM platform.bank_lines l
      JOIN platform.bank_imports i ON (i.tenant_id, i.environment_id, i.import_id) = (l.tenant_id, l.environment_id, l.import_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN platform.bank_statement_lines s ON (s.tenant_id, s.environment_id, s.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND s.held
      LEFT JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (s.tenant_id, s.environment_id, s.reconciliation_id)
      LEFT JOIN platform.outside_feeds o ON o.connection_id = i.connection_id
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bank_source_lines(uuid,uuid,bigint,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.bank_source_lines(uuid,uuid,bigint,boolean) TO north_star_module_runtime;
-- From 0426.
CREATE OR REPLACE FUNCTION north_star_internal.bank_source_statements(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, statement text, first_day date, last_day date, lines numeric, opening numeric, closing numeric,
  books numeric, difference numeric, currency text, came_on date)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::text, NULL::date, NULL::date, NULL::numeric, NULL::numeric, NULL::numeric,
    NULL::numeric, NULL::numeric, NULL::text, NULL::date; RETURN; END IF;
  RETURN QUERY
    SELECT i.import_id::text, a.account_code || ' ' || a.label, CASE WHEN i.way = 'connection' THEN north_star_internal.bank_import_name(i) ELSE coalesce(i.file_name, 'Typed for a reconciliation') END, i.first_day, i.last_day,
        (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id) AND l.live)::numeric,
        round(i.opening_balance / 10::numeric ^ u.minor_unit, u.minor_unit), round(i.closing_balance / 10::numeric ^ u.minor_unit, u.minor_unit),
        round(b.held / 10::numeric ^ u.minor_unit, u.minor_unit), round((i.closing_balance - b.held) / 10::numeric ^ u.minor_unit, u.minor_unit),
        i.currency_code, north_star_internal.ledger_business_day(company, i.recorded_at)
      FROM platform.bank_imports i
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (i.tenant_id, i.environment_id, i.company_id, i.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = i.currency_code
      LEFT JOIN LATERAL (SELECT coalesce(sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END), 0) AS held
          FROM platform.ledger_lines j JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (j.tenant_id, j.environment_id, j.entry_id)
          WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code) = (t, e, company, i.account_id, i.currency_code)
            AND x.accounting_date <= i.closing_day) b ON i.closing_day IS NOT NULL
      WHERE (i.tenant_id, i.environment_id, i.company_id, i.state) = (t, e, company, 'stands'); END $$;
-- From 0426: one act more, a person's answer to rows that wait.
CREATE OR REPLACE FUNCTION platform.bank_apply_statement(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; reconciliation uuid; bank uuid; currency text; first date; last date;
  opening bigint; closing bigint; lines jsonb; prior platform.bank_reconciliations; digest text;
  came uuid; held integer; before_lines boolean; did jsonb; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_statement',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','bankAccountId','currency','periodStart','periodEnd',
      'openingBalance','closingBalance','lines','late','act','way','fileName','fileSha256','closingDay','says','layout',
      'expectedPlan','importId','reason','takes','answer','rows']);
  -- BANK-LINES-1: a statement that comes in by itself, one that is taken back, and an
  -- account that is said to have statement lines.
  IF args ? 'act' THEN
    args := north_star_internal.bank_resolve(head.company, input->'arguments', 'lines');
    IF args->>'act' = 'bringIn' THEN did := north_star_internal.bank_bring_in(head.company, args, head.invocation);
    ELSIF args->>'act' = 'takeBack' THEN did := north_star_internal.bank_take_back(head.company, args, head.invocation);
    ELSIF args->>'act' = 'nameAccount' THEN did := north_star_internal.bank_name_account(head.company, args);
    ELSIF args->>'act' = 'answerRows' THEN did := north_star_internal.bank_rows_answer(head.company, args, head.invocation);
    ELSE RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
    RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
      'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(did))); END IF;
  IF args - ARRAY['reconciliationId','bankAccountId','currency','periodStart','periodEnd','openingBalance','closingBalance','lines','late'] <> '{}'
    OR coalesce(jsonb_typeof(args->'late'), 'array') <> 'array' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- Without lines it stands on what came in for its days.
  args := jsonb_build_object('lines', '[]'::jsonb) || args;
  input := jsonb_set(input, '{arguments}', args);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'statement');
  reconciliation := north_star_internal.bank_uuid(args->'reconciliationId');
  bank := north_star_internal.bank_uuid(args->'bankAccountId');
  lines := args->'lines';
  IF jsonb_typeof(args->'currency') IS DISTINCT FROM 'string'
     OR NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code = args->>'currency')
     OR jsonb_typeof(args->'periodStart') IS DISTINCT FROM 'string' OR jsonb_typeof(args->'periodEnd') IS DISTINCT FROM 'string'
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) > 2000
     OR EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE jsonb_typeof(l) IS DISTINCT FROM 'object'
       OR l - 'date' - 'amount' - 'description' <> '{}' OR jsonb_typeof(l->'date') IS DISTINCT FROM 'string'
       OR jsonb_typeof(l->'description') IS DISTINCT FROM 'string' OR char_length(l->>'description') > 500) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  currency := args->>'currency';
  first := north_star_internal.bank_civil_date(args->>'periodStart');
  last := north_star_internal.bank_civil_date(args->>'periodEnd');
  opening := north_star_internal.bank_minor(args->'openingBalance');
  closing := north_star_internal.bank_minor(args->'closingBalance');
  IF first IS NULL OR last IS NULL OR last < first THEN RAISE EXCEPTION 'bank.periodInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE north_star_internal.bank_minor(l->'amount') = 0
        OR north_star_internal.bank_civil_date(l->>'date') IS NULL
        OR north_star_internal.bank_civil_date(l->>'date') NOT BETWEEN first AND last) THEN
    RAISE EXCEPTION 'bank.statementLineInvalid'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, reconciliation)) THEN
    RAISE EXCEPTION 'bank.reconciliationExists'; END IF;
  PERFORM north_star_internal.bank_account(head.company, bank);
  PERFORM north_star_internal.bank_account_lock(head.company, bank, false);
  IF NOT north_star_internal.bank_takes_lines(head.company, bank) THEN RAISE EXCEPTION 'bank.accountTakesNoLines'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.bank_account_id, x.currency_code)
        = (t, e, head.company, bank, currency) AND x.state = 'open') THEN
    RAISE EXCEPTION 'bank.reconciliationOpen'; END IF;
  SELECT * INTO prior FROM platform.bank_reconciliations r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
      = (t, e, head.company, bank, currency) AND r.state = 'completed'
    ORDER BY r.period_end DESC LIMIT 1;
  IF FOUND AND first <= prior.period_end THEN RAISE EXCEPTION 'bank.periodOverlaps: %', prior.period_end; END IF;
  IF FOUND AND opening <> prior.closing_balance THEN RAISE EXCEPTION 'bank.openingMismatch: %', prior.closing_balance; END IF;
  -- Lines of days that are finished, which came after: a person says which of them this
  -- statement shows, or that it shows none.
  IF NOT args ? 'late' AND EXISTS (SELECT FROM north_star_internal.bank_late_lines(head.company, bank, currency)) THEN
    RAISE EXCEPTION 'bank.lateLines: %', (SELECT count(*) FROM north_star_internal.bank_late_lines(head.company, bank, currency)); END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements_text(coalesce(args->'late', '[]')) x
      WHERE x NOT IN (SELECT l.line_id::text FROM north_star_internal.bank_late_lines(head.company, bank, currency) l)) THEN
    RAISE EXCEPTION 'bank.lateLineRefused'; END IF;
  digest := encode(sha256(convert_to(lines::text, 'UTF8')), 'hex');
  INSERT INTO platform.bank_reconciliations (tenant_id, environment_id, company_id, reconciliation_id, bank_account_id,
      currency_code, period_start, period_end, opening_balance, closing_balance, statement_digest, state)
    VALUES (t, e, head.company, reconciliation, bank, currency, first, last, opening, closing, digest, 'open');
  -- What was typed or pasted comes in first, counted beside what stands: a statement
  -- shows its days whole, and its balances say whether that was right.
  before_lines := jsonb_array_length(coalesce(args->'late', '[]')) > 0 OR EXISTS (SELECT FROM platform.bank_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) = (t, e, head.company, bank, currency)
      AND l.live AND l.day BETWEEN first AND last);
  came := north_star_internal.bank_keep(head.company, bank, currency, lines, first, last, true,
    '{"again": "same", "changed": "other", "missing": "stays"}', jsonb_build_object('way', 'statement', 'reconciliationId', reconciliation), opening, closing, last, head.invocation);
  INSERT INTO platform.bank_statement_lines (tenant_id, environment_id, company_id, reconciliation_id, line_number,
      statement_date, amount, description, line_id)
    SELECT t, e, head.company, reconciliation, row_number() OVER (ORDER BY CASE WHEN before_lines THEN l.day END, i.recorded_at, l.place),
      l.day, l.amount, l.words, l.line_id
      FROM platform.bank_lines l JOIN platform.bank_imports i ON (i.tenant_id, i.environment_id, i.import_id)
        = (l.tenant_id, l.environment_id, l.import_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) = (t, e, head.company, bank, currency)
        AND l.live AND (l.day BETWEEN first AND last OR coalesce(args->'late', '[]') ? l.line_id::text);
  GET DIAGNOSTICS held = ROW_COUNT;
  IF closing - opening <> (SELECT coalesce(sum(s.amount), 0) FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, reconciliation)) THEN
    RAISE EXCEPTION 'bank.statementDoesNotAddUp: %', closing - opening - (SELECT coalesce(sum(s.amount), 0)
      FROM platform.bank_statement_lines s WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, reconciliation)); END IF;
  PERFORM north_star_internal.bank_event(head.company, reconciliation, 'statement', NULL,
    jsonb_build_object('lines', held, 'digest', digest, 'importId', came), head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', NULL, 'new', jsonb_build_object('reconciliationId', reconciliation, 'state', 'open',
        'lines', held, 'revision', 1))))); END $$;
-- From 0426: what is read before that answer, and what a connection brought is called so.
CREATE OR REPLACE FUNCTION platform.bank_lines_review(company uuid, released uuid, pinned_fence bigint, arguments jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb; c record; plan jsonb; i platform.bank_imports; BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN RETURN NULL; END IF;
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF arguments ? 'outsideRow' THEN RETURN north_star_internal.bank_rows_told(company, arguments->>'outsideRow'); END IF;
  IF arguments ? 'importId' THEN
    SELECT * INTO i FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.company_id, x.import_id::text)
      = (t, e, company, arguments->>'importId');
    IF NOT FOUND THEN RETURN jsonb_build_object('refused', 'bank.importUnavailable'); END IF;
    RETURN jsonb_build_object('state', i.state, 'fileName', CASE WHEN i.way = 'connection' THEN north_star_internal.bank_import_name(i) ELSE i.file_name END, 'way', i.way, 'currency', i.currency_code,
      'firstDay', to_char(i.first_day, 'YYYY-MM-DD'), 'lastDay', to_char(i.last_day, 'YYYY-MM-DD'), 'ofReconciliation', i.reconciliation_id IS NOT NULL,
      'ofConnection', EXISTS (SELECT FROM platform.outside_feeds f WHERE f.connection_id = i.connection_id AND f.ended_at IS NULL),
      'account', (SELECT a.account_code || ' ' || a.label FROM platform.ledger_accounts a
        WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, i.account_id)),
      'minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = i.currency_code),
      'lines', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id) AND l.live),
      'total', (SELECT coalesce(sum(l.amount), 0)::text FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id) AND l.live),
      'bound', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id)
        AND l.live AND north_star_internal.bank_line_bound(l.line_id)),
      -- What stands up again, and which later ones showed the same days: they brought none of
      -- these lines, so they have to come in again.
      'back', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.gone_import_id) = (t, e, i.import_id)),
      'again', north_star_internal.bank_counted_since(i.import_id),
      -- A later one that brought such a line again: that one goes first.
      'connectionFirst', north_star_internal.bank_connection_since(i.import_id),
      'cameAgain', north_star_internal.bank_came_again(i.import_id)); END IF;
  -- Before a reconciliation is discarded: how many typed lines go with it, and what came later
  -- and counted them as here.
  IF arguments ? 'discard' THEN
    <<open>> BEGIN args := north_star_internal.bank_resolve(company, arguments->'discard', 'discard');
    EXCEPTION WHEN raise_exception THEN RETURN jsonb_build_object('refused', split_part(SQLERRM, ':', 1)); END open;
    RETURN (SELECT jsonb_build_object('lines', (SELECT count(*) FROM platform.bank_lines l
          WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, x.import_id) AND l.live),
        'again', north_star_internal.bank_counted_since(x.import_id))
      FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text)
        = (t, e, company, args->>'reconciliationId')); END IF;
  IF arguments ? 'start' THEN
    args := north_star_internal.bank_resolve(company, arguments->'start', 'lines');
    RETURN (SELECT jsonb_build_object('minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = args->>'currency'),
        'finishedThrough', to_char(p.period_end, 'YYYY-MM-DD'), 'closing', p.closing_balance::text,
        'lines', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id::text, l.currency_code)
            = (t, e, company, args->>'bankAccountId', args->>'currency') AND l.live AND l.day BETWEEN d.first AND d.last),
        'total', (SELECT coalesce(sum(l.amount), 0)::text FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id::text, l.currency_code)
            = (t, e, company, args->>'bankAccountId', args->>'currency') AND l.live AND l.day BETWEEN d.first AND d.last),
        'late', (SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', l.line_id, 'day', to_char(l.day, 'YYYY-MM-DD'), 'amount', l.amount::text,
            'words', l.words) ORDER BY l.day, l.line_id), '[]') FROM north_star_internal.bank_late_lines(company, north_star_internal.bank_uuid(args->'bankAccountId'), args->>'currency') l))
      FROM (SELECT north_star_internal.bank_civil_date(args->>'periodStart') AS first, north_star_internal.bank_civil_date(args->>'periodEnd') AS last) d
      LEFT JOIN LATERAL (SELECT r.period_end, r.closing_balance FROM platform.bank_reconciliations r
        WHERE (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id::text, r.currency_code, r.state)
          = (t, e, company, args->>'bankAccountId', args->>'currency', 'completed') ORDER BY r.period_end DESC LIMIT 1) p ON true); END IF;
  IF NOT arguments ? 'lines' THEN
    RETURN jsonb_build_object('currencies', (SELECT jsonb_object_agg(u.currency_code, u.minor_unit) FROM platform.ledger_currencies u),
      'mayName', north_star_internal.ledger_may(company, 'northstar.ledger:permission.bank_reconcile', 'northstar.ledger:capability.bank'),
      'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', a.account_id, 'code', a.account_code, 'label', a.label,
          'owes', k.normal_balance = 'C', 'has', north_star_internal.bank_has_lines(company, a.account_id),
          'takes', north_star_internal.bank_takes_lines(company, a.account_id), 'layout', s.layout,
          'holds', (SELECT coalesce(jsonb_agg(DISTINCT b.currency_code), '[]') FROM platform.ledger_balances b
            WHERE (b.tenant_id, b.environment_id, b.company_id, b.account_id) = (t, e, company, a.account_id)),
          'lastDay', (SELECT to_char(max(m.last_day), 'YYYY-MM-DD') FROM platform.bank_imports m
            WHERE (m.tenant_id, m.environment_id, m.company_id, m.account_id, m.state) = (t, e, company, a.account_id, 'stands')))
          ORDER BY a.account_code), '[]')
        FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
        LEFT JOIN platform.bank_statement_accounts s ON (s.tenant_id, s.environment_id, s.company_id, s.account_id)
          = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active
          AND (north_star_internal.bank_has_lines(company, a.account_id) OR north_star_internal.bank_may_have_lines(company, a.account_id)))); END IF;
  <<found>> BEGIN
    args := north_star_internal.bank_resolve(company, arguments, 'lines');
    SELECT * INTO c FROM north_star_internal.bank_came(company, args);
    PERFORM north_star_internal.bank_account(company, c.account);
    IF NOT north_star_internal.bank_takes_lines(company, c.account) THEN RAISE EXCEPTION 'bank.accountTakesNoLines'; END IF;
  EXCEPTION WHEN raise_exception THEN
    RETURN jsonb_build_object('refused', split_part(SQLERRM, ':', 1))
      || CASE WHEN position(':' IN SQLERRM) > 0
           THEN jsonb_build_object('detail', btrim(substr(SQLERRM, position(':' IN SQLERRM) + 1))) ELSE '{}' END; END found;
  SELECT jsonb_agg(to_jsonb(p) ORDER BY p.n NULLS LAST, p.line_id) INTO plan
    FROM north_star_internal.bank_lines_plan(company, c.account, c.currency, c.lines, c.first, c.last, false, args->'says', NULL) p;
  SELECT x.* INTO i FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code, x.file_sha256, x.state)
    = (t, e, company, c.account, c.currency, args->>'fileSha256', 'stands') ORDER BY x.recorded_at DESC LIMIT 1;
  RETURN jsonb_build_object('minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = c.currency),
    'firstDay', to_char(c.first, 'YYYY-MM-DD'), 'lastDay', to_char(c.last, 'YYYY-MM-DD'),
    'expectedPlan', north_star_internal.bank_plan_token(company, args, (SELECT jsonb_agg(jsonb_build_array(p->'n', p->'verdict', p->'line_id', p->'late')
      ORDER BY x) FROM jsonb_array_elements(plan) WITH ORDINALITY AS y(p, x))),
    -- The very same file came in before: only told.
    'cameBefore', CASE WHEN i.import_id IS NOT NULL THEN jsonb_build_object('name', i.file_name,
      'day', to_char(north_star_internal.ledger_business_day(company, i.recorded_at), 'YYYY-MM-DD')) END,
    'late', (SELECT count(*) FROM jsonb_array_elements(plan) p WHERE (p->>'late')::boolean),
    -- Of each kind how many, what they come to, and the first of them: fifty, or two hundred
    -- of what is asked, for each has its own tick. Beside a line that stands, that one.
    'found', (SELECT jsonb_object_agg(g.verdict, jsonb_build_object('count', g.many, 'total', g.total, 'lines', g.some)) FROM (
      SELECT q.verdict, count(*) AS many, sum(q.amount)::text AS total, jsonb_agg(jsonb_build_object('line', q.n, 'lineId', q.line_id, 'day', to_char(q.day, 'YYYY-MM-DD'),
            'amount', q.amount::text, 'words', q.words) || CASE WHEN l.line_id IS NULL OR q.verdict = 'here' OR q.n IS NULL THEN '{}' ELSE jsonb_build_object('stands',
            jsonb_build_object('day', to_char(l.day, 'YYYY-MM-DD'), 'amount', l.amount::text, 'words', l.words)) END ORDER BY q.n, q.day, q.line_id)
          FILTER (WHERE q.nth <= CASE WHEN q.verdict LIKE 'ask%' THEN 200 ELSE 50 END) AS some
        FROM (SELECT p.*, row_number() OVER (PARTITION BY p.verdict ORDER BY p.n, p.day, p.line_id) AS nth FROM jsonb_to_recordset(plan)
            AS p(n integer, day date, amount bigint, words text, verdict text, line_id uuid)) q
        LEFT JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (t, e, q.line_id)
        GROUP BY q.verdict) g)); END $$;

-- ---------------------------------------------------------------------------
-- The bank as a taker of rows.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.bank_rows_hold(company uuid, account uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.bank_account_lock(company, account, false); END $$;
CREATE FUNCTION north_star_internal.bank_rows_ready(company uuid, account uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2) AND a.active)
    AND north_star_internal.bank_takes_lines($1, $2) THEN '' ELSE 'accountTakesNone' END
$$;

-- Days nobody changes from outside: of a finished reconciliation, or of closed books.
CREATE FUNCTION north_star_internal.bank_day_closed(company uuid, account uuid, currency text, day date) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1) AND $4 <= c.closed_through)
    OR EXISTS (SELECT FROM platform.bank_reconciliations r WHERE (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code, r.state)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2, $3, 'completed') AND $4 BETWEEN r.period_start AND r.period_end)
$$;

-- When a line goes, by whatever way, the row that stood on it waits; when it stands up
-- again, or another line stands for it, the row goes with it. A coming-in of the connection
-- itself that a person takes back was left by that person; a row of another connection that
-- stood on such a line was left by nobody, and waits.
CREATE FUNCTION north_star_internal.bank_lines_rows_follow() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT NEW.live THEN
    UPDATE platform.outside_rows r SET stand = CASE WHEN r.state <> 'settled' THEN r.state WHEN o.taken_of = r.connection_id THEN 'left' ELSE 'waits' END,
        why = CASE WHEN r.state = 'settled' AND o.taken_of IS DISTINCT FROM r.connection_id THEN 'gone' END,
        left_by = CASE WHEN r.state = 'settled' AND o.taken_of = r.connection_id THEN NEW.gone_principal_id END,
        left_at = CASE WHEN r.state = 'settled' AND o.taken_of = r.connection_id THEN clock_timestamp() END,
        stands_on = CASE WHEN r.state = 'settled' THEN r.stands_on END
      FROM (SELECT CASE WHEN NEW.gone_reason = 'takenBack' THEN i.connection_id END AS taken_of FROM platform.bank_imports i
        WHERE (i.tenant_id, i.environment_id, i.import_id) = (NEW.tenant_id, NEW.environment_id, NEW.import_id)) o
      WHERE (r.tenant_id, r.environment_id, r.stands_on) = (NEW.tenant_id, NEW.environment_id, NEW.line_id);
    RETURN NULL; END IF;
  UPDATE platform.outside_rows r SET stands_on = NEW.line_id, stand = CASE WHEN (r.day, r.amount) = (NEW.day, NEW.amount) THEN 'stands' ELSE 'waits' END,
      why = CASE WHEN (r.day, r.amount) = (NEW.day, NEW.amount) THEN NULL ELSE 'file' END
    WHERE (r.tenant_id, r.environment_id) = (NEW.tenant_id, NEW.environment_id) AND r.stand = 'waits' AND r.why = 'gone'
      AND r.stands_on IN (SELECT NEW.line_id UNION ALL SELECT NEW.replaces WHERE NEW.replaces IS NOT NULL AND TG_OP = 'INSERT'
        UNION ALL SELECT l.line_id FROM platform.bank_lines l WHERE TG_OP = 'UPDATE' AND (l.tenant_id, l.environment_id, l.replaces) = (NEW.tenant_id, NEW.environment_id, NEW.line_id))
      AND NOT EXISTS (SELECT FROM platform.outside_rows x WHERE (x.connection_id, x.stands_on) = (r.connection_id, NEW.line_id) AND x.number <> r.number);
  RETURN NULL; END $$;
CREATE TRIGGER bank_lines_rows_follow AFTER UPDATE ON platform.bank_lines FOR EACH ROW
  WHEN (OLD.live IS DISTINCT FROM NEW.live) EXECUTE FUNCTION north_star_internal.bank_lines_rows_follow();
CREATE TRIGGER bank_lines_rows_move AFTER INSERT ON platform.bank_lines FOR EACH ROW
  WHEN (NEW.replaces IS NOT NULL) EXECUTE FUNCTION north_star_internal.bank_lines_rows_follow();
CREATE INDEX bank_lines_replacing ON platform.bank_lines (tenant_id, environment_id, replaces) WHERE replaces IS NOT NULL;

-- Keeps what a connection's rows make of the lines: `work` [{number, act, line, made}], act
-- `new` (made comes in), `changed` (made stands for line), `gone` (line goes). `x` is the asking that brought them; none, where a person answers. The caller
-- holds the account and has asked every wall; two of them stand on the tables as well.
CREATE FUNCTION north_star_internal.bank_rows_write(f platform.outside_feeds, x platform.outside_fetches, invocation uuid, work jsonb, who uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE made uuid := gen_random_uuid(); reason text; first date; BEGIN
  IF jsonb_array_length(work) = 0 THEN RETURN; END IF;
  -- Its days are those the service showed whole, never the first and last of its rows; and
  -- none before the connection's first day, whose rows never become lines.
  IF x.whole_last >= f.first_day THEN first := greatest(x.whole_first, f.first_day); END IF;
  INSERT INTO platform.bank_imports (tenant_id, environment_id, company_id, import_id, account_id, currency_code, way, connection_id,
      first_day, last_day, whole, closing_balance, closing_day, lines_came, lines_here, principal_id, invocation_id)
    SELECT f.tenant_id, f.environment_id, f.company_id, made, f.account_id, f.currency_code, 'connection', f.connection_id,
      first, CASE WHEN first IS NOT NULL THEN x.whole_last END, first IS NOT NULL, x.balance, CASE WHEN x.balance IS NOT NULL THEN
        north_star_internal.business_day(f.tenant_id, f.environment_id, f.company_id, clock_timestamp()) END,
      (SELECT count(*) FROM jsonb_array_elements(work) w WHERE w->>'act' <> 'gone'), 0, who, invocation;
  FOREACH reason IN ARRAY ARRAY['changed', 'gone'] LOOP
    UPDATE platform.bank_lines l SET live = false, gone_reason = reason, gone_import_id = made, gone_principal_id = who,
        gone_invocation_id = invocation, gone_at = clock_timestamp()
      WHERE (l.tenant_id, l.environment_id) = (f.tenant_id, f.environment_id)
        AND l.line_id IN (SELECT (w->>'line')::uuid FROM jsonb_array_elements(work) w WHERE w->>'act' = reason); END LOOP;
  INSERT INTO platform.bank_lines (tenant_id, environment_id, company_id, line_id, account_id, currency_code, import_id, place, day, amount,
      words, bank_number, replaces)
    SELECT f.tenant_id, f.environment_id, f.company_id, (w->>'made')::uuid, f.account_id, f.currency_code, made,
      row_number() OVER (ORDER BY r.day, r.first_seen, r.number), r.day, r.amount, r.words, r.bank_number,
      CASE w->>'act' WHEN 'changed' THEN (w->>'line')::uuid END
      FROM jsonb_array_elements(work) w JOIN platform.outside_rows r
        ON (r.tenant_id, r.environment_id, r.connection_id, r.number) = (f.tenant_id, f.environment_id, f.connection_id, w->>'number')
      WHERE w->>'act' <> 'gone';
  UPDATE platform.outside_rows r SET stand = 'stands', stands_on = (w->>'made')::uuid, why = NULL, may_be = NULL, left_by = NULL, left_at = NULL,
      taken_version = r.version
    FROM jsonb_array_elements(work) w WHERE w->>'act' <> 'gone'
      AND (r.tenant_id, r.environment_id, r.connection_id, r.number) = (f.tenant_id, f.environment_id, f.connection_id, w->>'number'); END $$;

-- What the rows of a finished asking become. Two rows of one connection never stand on one line.
CREATE FUNCTION north_star_internal.bank_rows_take(connection uuid, asking uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  f platform.outside_feeds; x platform.outside_fetches; today date; moving jsonb; came jsonb; found jsonb; first date; last date; free integer; before integer; BEGIN
  SELECT * INTO STRICT f FROM platform.outside_feeds y WHERE (y.tenant_id, y.environment_id, y.connection_id) = (t, e, connection);
  SELECT * INTO STRICT x FROM platform.outside_fetches y WHERE (y.tenant_id, y.environment_id, y.fetch_id) = (t, e, asking);
  today := north_star_internal.business_day(t, e, f.company_id, clock_timestamp());
  -- Rows that stand on nothing: what each is now. `new` is told below.
  UPDATE platform.outside_rows r SET stands_on = NULL, may_be = NULL, left_by = NULL, left_at = NULL,
      stand = CASE WHEN r.state <> 'settled' THEN r.state WHEN r.day < f.first_day THEN 'early' WHEN r.amount = 0 THEN 'none' ELSE 'waits' END,
      why = CASE WHEN r.state = 'settled' AND r.day >= f.first_day AND r.amount <> 0 THEN CASE WHEN r.day > today + 1 THEN 'ahead' ELSE 'new' END END,
      taken_version = r.version
    WHERE (r.tenant_id, r.environment_id, r.connection_id) = (t, e, connection) AND (r.stands_on IS NULL AND (r.taken_version < r.version OR r.why IN ('new', 'ahead', 'alike', 'changed'))
        -- Its line went, and now the service says something new of it.
        OR r.taken_version < r.version AND NOT EXISTS (SELECT FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.line_id) = (t, e, r.stands_on) AND l.live));
  -- Rows that stand on a line, of which the service says something new.
  SELECT coalesce(jsonb_agg(jsonb_build_object('number', r.number, 'line', l.line_id, 'made', gen_random_uuid(),
      'act', CASE WHEN g.goes THEN 'gone' WHEN (r.day, r.amount) = (l.day, l.amount) AND (r.words = l.words OR i.connection_id IS DISTINCT FROM connection) THEN 'same' ELSE 'changed' END,
      'why', CASE WHEN i.connection_id IS DISTINCT FROM connection THEN 'file' WHEN NOT g.goes AND r.day > today + 1 THEN 'ahead'
        WHEN north_star_internal.bank_line_bound(l.line_id) THEN 'held'
        WHEN north_star_internal.bank_day_closed(f.company_id, f.account_id, f.currency_code, l.day)
          OR NOT g.goes AND north_star_internal.bank_day_closed(f.company_id, f.account_id, f.currency_code, r.day) THEN 'closed' END)), '[]') INTO moving
    FROM platform.outside_rows r JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (r.tenant_id, r.environment_id, r.stands_on)
    JOIN platform.bank_imports i ON (i.tenant_id, i.environment_id, i.import_id) = (l.tenant_id, l.environment_id, l.import_id)
    CROSS JOIN LATERAL (SELECT r.state <> 'settled' OR r.amount = 0 OR r.day < f.first_day AS goes) g
    WHERE (r.tenant_id, r.environment_id, r.connection_id) = (t, e, connection) AND r.taken_version < r.version AND l.live;
  -- What is new beside all that stands, as a file's lines are. A row that has its line
  -- names it; one whose service took it back does not, so another number for the same
  -- movement finds the line that is here.
  SELECT min(r.day), max(r.day) INTO first, last FROM platform.outside_rows r
    WHERE (r.tenant_id, r.environment_id, r.connection_id, r.stand, r.why) = (t, e, connection, 'waits', 'new') AND r.stands_on IS NULL;
  IF first IS NOT NULL THEN
    SELECT jsonb_agg(jsonb_build_object('date', to_char(q.day, 'YYYY-MM-DD'), 'amount', q.amount, 'description', q.words, 'row', q.number)
        || CASE WHEN q.line IS NULL THEN CASE WHEN q.twice = 1 THEN jsonb_build_object('number', q.bank_number) ELSE '{}' END
             ELSE jsonb_build_object('lineId', q.line) END ORDER BY q.day, q.first_seen, q.number) INTO came
      FROM (SELECT r.number, r.first_seen, NULL::uuid AS line, r.day, r.amount, r.words, r.bank_number, count(*) OVER (PARTITION BY r.bank_number) AS twice
          FROM platform.outside_rows r WHERE (r.tenant_id, r.environment_id, r.connection_id, r.stand, r.why) = (t, e, connection, 'waits', 'new') AND r.stands_on IS NULL
        UNION ALL SELECT r.number, r.first_seen, l.line_id, l.day, l.amount, l.words, NULL, 1
          FROM platform.outside_rows r JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (r.tenant_id, r.environment_id, r.stands_on)
          WHERE (r.tenant_id, r.environment_id, r.connection_id) = (t, e, connection) AND l.live AND l.day BETWEEN first AND last
            AND NOT EXISTS (SELECT FROM jsonb_array_elements(moving) m WHERE m->>'act' = 'gone' AND m->>'number' = r.number)) q;
    SELECT coalesce(jsonb_agg(jsonb_build_object('number', c->>'row', 'verdict', p.verdict, 'line', p.line_id)), '[]') INTO found
      FROM north_star_internal.bank_lines_plan(f.company_id, f.account_id, f.currency_code, came, first, last,
        coalesce(first >= x.whole_first AND last <= x.whole_last, false), NULL, NULL) p
      JOIN jsonb_array_elements(came) WITH ORDINALITY AS y(c, n) ON y.n = p.n WHERE NOT c ? 'lineId';
    -- A line that is here already changes its row, and does not go.
    moving := (SELECT coalesce(jsonb_agg(CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(found) h WHERE h->>'verdict' = 'here' AND h->>'line' = m->>'line')
        THEN m || '{"act": "handed"}' ELSE m END), '[]') FROM jsonb_array_elements(moving) m);
  ELSE found := '[]'; END IF;
  -- Twenty changes and withdrawals a day, over all askings: with more, those of this one wait.
  SELECT count(*) INTO free FROM jsonb_array_elements(moving) m WHERE m->>'act' IN ('changed', 'gone') AND m->>'why' IS NULL;
  SELECT count(*) INTO before FROM platform.bank_lines l JOIN platform.bank_imports i ON (i.tenant_id, i.environment_id, i.import_id) = (l.tenant_id, l.environment_id, l.gone_import_id)
    WHERE (i.tenant_id, i.environment_id, i.connection_id) = (t, e, connection) AND l.gone_reason IN ('changed', 'gone') AND l.gone_at > clock_timestamp() - interval '24 hours';
  IF free + before > 20 THEN
    moving := (SELECT jsonb_agg(m || jsonb_build_object('why', coalesce(m->>'why', 'many'))) FROM jsonb_array_elements(moving) m); END IF;
  -- Of two that look alike, one goes by the service's own word: then the other is new.
  found := (SELECT coalesce(jsonb_agg(CASE WHEN h->>'verdict' LIKE 'ask%' AND EXISTS (SELECT FROM jsonb_array_elements(moving) m
      WHERE m->>'act' = 'gone' AND m->>'why' IS NULL AND m->>'line' = h->>'line') THEN h || '{"verdict": "new"}' ELSE h END), '[]') FROM jsonb_array_elements(found) h);
  UPDATE platform.outside_rows r SET taken_version = r.version,
      stand = CASE WHEN m->>'act' = 'handed' THEN CASE WHEN r.state <> 'settled' THEN r.state WHEN r.amount = 0 THEN 'none' ELSE 'early' END
        WHEN m->>'act' = 'same' THEN 'stands' ELSE 'waits' END,
      why = CASE WHEN m->>'act' NOT IN ('handed', 'same') THEN m->>'why' END, left_by = NULL, left_at = NULL,
      stands_on = CASE WHEN m->>'act' <> 'handed' THEN r.stands_on END
    FROM jsonb_array_elements(moving) m
    WHERE (r.tenant_id, r.environment_id, r.connection_id, r.number) = (t, e, connection, m->>'number')
      AND (m->>'act' IN ('handed', 'same') OR m->>'why' IS NOT NULL);
  UPDATE platform.outside_rows r SET stand = CASE h->>'verdict' WHEN 'here' THEN 'stands' ELSE 'waits' END,
      why = CASE h->>'verdict' WHEN 'here' THEN NULL WHEN 'askAgain' THEN 'alike' ELSE 'changed' END,
      stands_on = CASE h->>'verdict' WHEN 'here' THEN (h->>'line')::uuid END,
      may_be = CASE h->>'verdict' WHEN 'here' THEN NULL ELSE (h->>'line')::uuid END
    FROM jsonb_array_elements(found) h
    WHERE (r.tenant_id, r.environment_id, r.connection_id, r.number) = (t, e, connection, h->>'number') AND h->>'verdict' <> 'new';
  PERFORM north_star_internal.bank_rows_write(f, x, asking, (SELECT coalesce(jsonb_agg(w), '[]') FROM (
      SELECT m AS w FROM jsonb_array_elements(moving) m WHERE m->>'act' IN ('changed', 'gone') AND m->>'why' IS NULL
      UNION ALL SELECT jsonb_build_object('number', h->>'number', 'act', 'new', 'made', gen_random_uuid())
        FROM jsonb_array_elements(found) h WHERE h->>'verdict' = 'new') q), f.made_by);
  -- A line that went by the service's word leaves its row standing on nothing.
  UPDATE platform.outside_rows r SET taken_version = r.version, stands_on = NULL, why = NULL, left_by = NULL, left_at = NULL,
      stand = CASE WHEN r.state <> 'settled' THEN r.state WHEN r.amount = 0 THEN 'none' ELSE 'early' END
    FROM jsonb_array_elements(moving) m
    WHERE (r.tenant_id, r.environment_id, r.connection_id, r.number) = (t, e, connection, m->>'number') AND m->>'act' = 'gone' AND m->>'why' IS NULL; END $$;

-- What a person says of rows that wait: `same` (it is the line that is here), `other` (it is
-- a line of its own), `take` (what the service says now counts), `leave` (it stays as it
-- is, by name). Each row is named with the form that was read; another form is refused.
CREATE FUNCTION north_star_internal.bank_rows_answer(company uuid, args jsonb, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.connection_principal(); f platform.outside_feeds; r platform.outside_rows; l platform.bank_lines; none platform.outside_fetches;
  answer text := args->>'answer'; one jsonb; work jsonb := '[]'; act text; many integer := 0; BEGIN
  IF args - ARRAY['act','answer','rows'] <> '{}' OR coalesce(answer, '') NOT IN ('same','other','take','leave') OR jsonb_typeof(args->'rows') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF jsonb_array_length(args->'rows') NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT y.* INTO f FROM platform.outside_rows x JOIN platform.outside_feeds y ON y.connection_id = x.connection_id
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.row_id) = (t, e, company, north_star_internal.bank_uuid(args#>'{rows,0,rowId}')) AND y.source_id = 'northstar.bank:source.lines';
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.rowUnavailable'; END IF;
  PERFORM north_star_internal.bank_account_lock(company, f.account_id, false);
  PERFORM FROM platform.connections c WHERE c.connection_id = f.connection_id FOR UPDATE;
  IF answer IN ('other','take') THEN PERFORM north_star_internal.bank_account(company, f.account_id); END IF;
  FOR one IN SELECT x FROM jsonb_array_elements(args->'rows') x ORDER BY x->>'rowId' LOOP
    SELECT * INTO r FROM platform.outside_rows x WHERE (x.tenant_id, x.environment_id, x.connection_id, x.row_id) = (t, e, f.connection_id, north_star_internal.bank_uuid(one->'rowId')) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.rowUnavailable'; END IF;
    IF r.stand <> 'waits' OR r.why = 'new' OR r.version::text IS DISTINCT FROM one->>'version' OR EXISTS (SELECT FROM jsonb_array_elements(work) w WHERE w->>'number' = r.number) THEN
      RAISE EXCEPTION 'bank.rowsChanged'; END IF;
    many := many + 1;
    IF answer = 'leave' THEN
      UPDATE platform.outside_rows x SET stand = 'left', why = NULL, may_be = NULL, left_by = who, left_at = clock_timestamp() WHERE x.row_id = r.row_id; CONTINUE; END IF;
    SELECT * INTO l FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.line_id) = (t, e, CASE WHEN answer = 'same' THEN r.may_be ELSE r.stands_on END) AND x.live;
    IF answer = 'same' THEN
      IF r.why NOT IN ('alike','changed') THEN RAISE EXCEPTION 'bank.rowAnswer'; END IF;
      -- The line has to be there, and to be nobody else's of this connection.
      IF l.line_id IS NULL OR EXISTS (SELECT FROM platform.outside_rows x WHERE (x.connection_id, x.stands_on) = (f.connection_id, l.line_id)) THEN RAISE EXCEPTION 'bank.rowsChanged'; END IF;
      UPDATE platform.outside_rows x SET stand = 'stands', why = NULL, stands_on = l.line_id, may_be = NULL WHERE x.row_id = r.row_id;
      IF (r.day, r.amount) = (l.day, l.amount) THEN CONTINUE; END IF;
      act := 'changed';
    ELSIF answer = 'other' THEN
      IF r.why NOT IN ('alike','changed','gone','ahead') OR l.line_id IS NOT NULL THEN RAISE EXCEPTION 'bank.rowAnswer'; END IF;
      act := 'new';
    ELSE
      IF l.line_id IS NULL OR r.why NOT IN ('held','closed','many','file','ahead') THEN RAISE EXCEPTION 'bank.rowAnswer'; END IF;
      act := CASE WHEN r.state <> 'settled' OR r.amount = 0 OR r.day < f.first_day THEN 'gone' ELSE 'changed' END; END IF;
    -- What nobody changes from outside, a person does not change in passing either.
    IF act <> 'new' THEN
      IF north_star_internal.bank_line_bound(l.line_id) THEN RAISE EXCEPTION 'bank.lineBound'; END IF;
      IF north_star_internal.bank_day_closed(company, f.account_id, f.currency_code, l.day) OR act = 'changed' AND north_star_internal.bank_day_closed(company, f.account_id, f.currency_code, r.day) THEN
        RAISE EXCEPTION 'bank.dayClosed'; END IF; END IF;
    work := work || jsonb_build_object('number', r.number, 'act', act, 'line', l.line_id, 'made', gen_random_uuid()); END LOOP;
  PERFORM north_star_internal.bank_rows_write(f, none, invocation, work, who);
  UPDATE platform.outside_rows x SET stands_on = NULL, why = NULL, stand = CASE WHEN x.state <> 'settled' THEN x.state WHEN x.amount = 0 THEN 'none' ELSE 'early' END
    FROM jsonb_array_elements(work) w WHERE w->>'act' = 'gone' AND (x.tenant_id, x.environment_id, x.connection_id, x.number) = (t, e, f.connection_id, w->>'number');
  RETURN jsonb_build_object('fact', 'rowsAnswered', 'old', NULL, 'new', jsonb_build_object('answer', answer, 'rows', many, 'connectionId', f.connection_id)); END $$;

-- What is read before that yes: the row, and those that wait for the same reason.
CREATE FUNCTION north_star_internal.bank_rows_told(company uuid, row_key text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('account', a.account_code || ' ' || a.label, 'currency', f.currency_code, 'minorUnit', u.minor_unit, 'why', r.why, 'stand', r.stand,
      'rows', (SELECT coalesce(jsonb_agg(q.told ORDER BY q.first DESC, q.day, q.row_id), '[]') FROM (
        SELECT x.row_id = r.row_id AS first, x.day, x.row_id, jsonb_build_object('rowId', x.row_id, 'version', x.version, 'day', to_char(x.day, 'YYYY-MM-DD'), 'amount', x.amount::text, 'words', x.words,
            'goes', x.state <> 'settled', 'here', CASE WHEN l.line_id IS NOT NULL THEN jsonb_build_object('day', to_char(l.day, 'YYYY-MM-DD'), 'amount', l.amount::text, 'words', l.words) END) AS told
          FROM platform.outside_rows x LEFT JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (x.tenant_id, x.environment_id, coalesce(x.stands_on, x.may_be)) AND l.live
          WHERE (x.tenant_id, x.environment_id, x.connection_id, x.stand, x.why) = (r.tenant_id, r.environment_id, r.connection_id, 'waits', r.why) OR x.row_id = r.row_id
          ORDER BY 1 DESC, 2, 3 LIMIT 200) q))
    FROM platform.outside_rows r JOIN platform.outside_feeds f ON f.connection_id = r.connection_id
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (r.tenant_id, r.environment_id, r.company_id, f.account_id)
    JOIN platform.ledger_currencies u ON u.currency_code = f.currency_code
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.row_id::text) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2)
      AND f.source_id = 'northstar.bank:source.lines'
$$;

-- What the rows of this company stand on, or may be: for the general list.
CREATE FUNCTION north_star_internal.bank_rows_shown(company uuid) RETURNS TABLE (key uuid, day date, amount bigint, words text)
LANGUAGE sql STABLE ROWS 100000 SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.line_id, l.day, l.amount, l.words FROM platform.bank_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND l.line_id IN (SELECT coalesce(r.stands_on, r.may_be) FROM platform.outside_rows r WHERE (r.tenant_id, r.environment_id, r.company_id) = (l.tenant_id, l.environment_id, l.company_id))
$$;

-- ---------------------------------------------------------------------------
-- The rows process: what is due, one ticket, one answer.
-- ---------------------------------------------------------------------------
-- Twenty for each service, so one with many that are late keeps no other service waiting.
CREATE FUNCTION platform.outside_due() RETURNS TABLE (tenant_id uuid, environment_id uuid, company_id uuid, connection_id uuid, connector_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT q.tenant_id, q.environment_id, q.company_id, q.connection_id, q.connector_id FROM (
    SELECT f.*, row_number() OVER (PARTITION BY f.connector_id ORDER BY f.next_at, f.connection_id) AS nth FROM platform.outside_feeds f
    JOIN platform.connections c ON c.connection_id = f.connection_id
    WHERE f.ended_at IS NULL AND c.status = 'active' AND f.next_at <= clock_timestamp()
      AND NOT EXISTS (SELECT FROM platform.outside_fetches x WHERE x.connection_id = f.connection_id AND x.ticket_until > clock_timestamp())
    ) q WHERE q.nth <= 20 ORDER BY q.next_at, q.connection_id $$;

-- The days from the first one wanted to the one before the last good asking that no
-- finished asking showed whole.
CREATE FUNCTION north_star_internal.outside_missing(f platform.outside_feeds) RETURNS SETOF date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d::date FROM generate_series($1.first_day::timestamp, (north_star_internal.business_day($1.tenant_id, $1.environment_id, $1.company_id, $1.last_good_at) - 1)::timestamp, '1 day') d
    WHERE $1.last_good_at IS NOT NULL AND NOT EXISTS (SELECT FROM platform.outside_fetches x
      WHERE (x.tenant_id, x.environment_id, x.connection_id, x.state) = ($1.tenant_id, $1.environment_id, $1.connection_id, 'finished') AND d::date BETWEEN x.whole_first AND x.whole_last)
$$;

CREATE FUNCTION north_star_internal.outside_break(connection uuid, why text, detail text, again timestamptz) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.outside_feeds f SET broken_since = coalesce(f.broken_since, clock_timestamp()), broken_why = $2, broken_detail = $3, next_at = $4
    WHERE (f.tenant_id, f.environment_id, f.connection_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
$$;

-- Why a connection may not be asked now, or its answer kept; NULL: it may.
CREATE FUNCTION north_star_internal.outside_not_now(f platform.outside_feeds, ready_function text) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN CASE WHEN NOT north_star_internal.connection_company_live(f.company_id) THEN 'companyEnded'
    WHEN NOT north_star_internal.outside_person(f.company_id, f.source_id, f.made_by) THEN 'personLeft'
    ELSE north_star_internal.outside_call(ready_function, f.company_id, f.account_id) END; END $$;

-- One ticket for one page; NULL: nothing is asked now.
CREATE FUNCTION platform.outside_begin(connection uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  c platform.connections; f platform.outside_feeds; x platform.outside_fetches; k platform.outside_takers; why text; from_day date; BEGIN
  SELECT * INTO c FROM platform.connections y WHERE (y.tenant_id, y.environment_id, y.connection_id) = (t, e, connection) FOR UPDATE SKIP LOCKED;
  SELECT * INTO f FROM platform.outside_feeds y WHERE (y.tenant_id, y.environment_id, y.connection_id) = (t, e, c.connection_id);
  IF f.connection_id IS NULL OR c.status <> 'active' OR f.ended_at IS NOT NULL OR f.next_at > clock_timestamp() THEN RETURN NULL; END IF;
  SELECT * INTO x FROM platform.outside_fetches y WHERE y.connection_id = f.connection_id AND y.state = 'asking' FOR UPDATE;
  IF x.ticket_until > clock_timestamp() THEN RETURN NULL; END IF;
  SELECT * INTO k FROM platform.outside_takers y WHERE y.source_id = f.source_id;
  why := north_star_internal.outside_not_now(f, k.ready_function);
  IF why IS NOT NULL THEN PERFORM north_star_internal.outside_break(connection, why, NULL, clock_timestamp() + interval '6 hours'); RETURN NULL; END IF;
  IF x.fetch_id IS NULL THEN
    from_day := CASE WHEN f.last_good_at IS NULL OR f.ask_all THEN f.first_day ELSE greatest(f.first_day, least(
      north_star_internal.business_day(t, e, f.company_id, f.last_good_at) - 10, (SELECT min(d) FROM north_star_internal.outside_missing(f) d))) END;
    INSERT INTO platform.outside_fetches (tenant_id, environment_id, company_id, connection_id, from_day, bookmark_first)
      VALUES (t, e, f.company_id, f.connection_id, from_day, CASE WHEN f.ask_all THEN NULL ELSE f.bookmark END) RETURNING * INTO x;
    IF f.ask_all THEN UPDATE platform.outside_feeds y SET bookmark = NULL WHERE y.connection_id = f.connection_id; f.bookmark := NULL; END IF; END IF;
  UPDATE platform.outside_fetches y SET ticket = gen_random_uuid(), ticket_until = clock_timestamp() + interval '10 minutes',
      going_since = CASE WHEN f.asked_at > clock_timestamp() - interval '1 hour' THEN y.going_since ELSE clock_timestamp() END
    WHERE (y.tenant_id, y.environment_id, y.fetch_id) = (t, e, x.fetch_id) RETURNING * INTO x;
  UPDATE platform.outside_feeds y SET asked_at = clock_timestamp() WHERE y.connection_id = f.connection_id;
  RETURN jsonb_build_object('ticket', x.ticket, 'connector', f.connector_id, 'account', f.account_there, 'currency', f.currency_code,
    'fromDay', to_char(x.from_day, 'YYYY-MM-DD'), 'bookmark', f.bookmark, 'page', x.pages + 1,
    'today', to_char(north_star_internal.business_day(t, e, f.company_id, clock_timestamp()), 'YYYY-MM-DD')); END $$;

-- Without signs that steer a screen or turn the direction of writing.
CREATE FUNCTION north_star_internal.outside_plain(said text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT btrim(regexp_replace($1, U&'[\0001-\001F\007F-\009F\061C\200B-\200F\2028-\202E\2060-\2069\FEFF]+', ' ', 'g')) $$;

-- The rows of a page, checked and in the form they are kept in.
CREATE FUNCTION north_star_internal.outside_page(f platform.outside_feeds, brings text, said jsonb)
RETURNS TABLE (number text, day date, amount bigint, quantity numeric, unit text, words text, bank_number text, state text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE page integer := CASE jsonb_typeof(said->'rows') WHEN 'array' THEN jsonb_array_length(said->'rows') END; BEGIN
  IF page IS NULL OR page > 500
     OR EXISTS (SELECT FROM jsonb_array_elements(said->'rows') r WHERE jsonb_typeof(r) IS DISTINCT FROM 'object'
       OR r - ARRAY['number','bankNumber','day','amount','quantity','unit','words','state'] <> '{}'
       OR EXISTS (SELECT FROM jsonb_each(r) v WHERE jsonb_typeof(v.value) NOT IN ('string', 'null'))
       OR north_star_internal.bank_civil_date(r->>'day') IS NULL OR coalesce(r->>'state', '') NOT IN ('pending', 'settled')
       OR r->>'words' IS NULL OR char_length(r->>'words') > 500 OR coalesce(char_length(north_star_internal.outside_plain(r->>'number')), 0) NOT BETWEEN 1 AND 200
       OR char_length(r->>'bankNumber') > 200
       OR (brings = 'money') <> (r->>'amount' IS NOT NULL) OR (brings = 'quantity') <> (r->>'quantity' IS NOT NULL)
       OR (r->>'quantity' IS NULL) <> (r->>'unit' IS NULL) OR r->>'quantity' !~ '^-?[0-9]{1,15}([.][0-9]{1,9})?$'
       OR coalesce(char_length(north_star_internal.outside_plain(r->>'unit')), 1) NOT BETWEEN 1 AND 40) THEN
    RAISE EXCEPTION 'outside.contract: rows'; END IF;
  <<read>> BEGIN
    RETURN QUERY SELECT DISTINCT north_star_internal.outside_plain(r->>'number'), (r->>'day')::date,
        CASE WHEN brings = 'money' THEN (north_star_internal.bank_amount(r->'amount', f.currency_code)#>>'{}')::bigint END,
        trim_scale((r->>'quantity')::numeric), north_star_internal.outside_plain(r->>'unit'), north_star_internal.outside_plain(r->>'words'),
        nullif(north_star_internal.outside_plain(r->>'bankNumber'), ''), r->>'state' FROM jsonb_array_elements(said->'rows') r;
  EXCEPTION WHEN raise_exception THEN RAISE EXCEPTION 'outside.contract: amount'; END; END $$;

CREATE FUNCTION platform.outside_answer(page_ticket uuid, said jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); now_at timestamptz := clock_timestamp();
  x platform.outside_fetches; f platform.outside_feeds; k platform.outside_takers; c platform.connections; kind text := said->>'kind'; why text; again timestamptz;
  today date; first date; last date; total numeric; held numeric; lacks numeric; came integer; BEGIN
  SELECT * INTO x FROM platform.outside_fetches y WHERE (y.tenant_id, y.environment_id, y.ticket) = (t, e, page_ticket);
  IF NOT FOUND THEN RAISE EXCEPTION 'outside.ticketOver'; END IF;
  SELECT * INTO f FROM platform.outside_feeds y WHERE (y.tenant_id, y.environment_id, y.connection_id) = (t, e, x.connection_id);
  SELECT * INTO k FROM platform.outside_takers y WHERE y.source_id = f.source_id;
  -- Company, account, connection; then everything is asked again.
  IF k.hold_function IS NOT NULL THEN
    IF north_star_internal.ledger_company_live(f.company_id, true) IS NULL THEN RAISE EXCEPTION 'outside.ended'; END IF;
    PERFORM north_star_internal.outside_call(k.hold_function, f.company_id, f.account_id); END IF;
  SELECT * INTO c FROM platform.connections y WHERE (y.tenant_id, y.environment_id, y.connection_id) = (t, e, x.connection_id) FOR UPDATE;
  SELECT * INTO f FROM platform.outside_feeds y WHERE (y.tenant_id, y.environment_id, y.connection_id) = (t, e, x.connection_id) FOR UPDATE;
  IF c.status <> 'active' OR f.ended_at IS NOT NULL THEN RAISE EXCEPTION 'outside.ended'; END IF;
  SELECT * INTO x FROM platform.outside_fetches y WHERE (y.tenant_id, y.environment_id, y.ticket) = (t, e, page_ticket) FOR UPDATE;
  IF NOT FOUND OR x.ticket_until <= now_at THEN RAISE EXCEPTION 'outside.ticketOver'; END IF;
  why := north_star_internal.outside_not_now(f, k.ready_function);
  IF why IS NOT NULL THEN
    UPDATE platform.outside_fetches y SET ticket = NULL, ticket_until = NULL WHERE (y.tenant_id, y.environment_id, y.fetch_id) = (t, e, x.fetch_id);
    PERFORM north_star_internal.outside_break(f.connection_id, why, NULL, now_at + interval '6 hours');
    RETURN jsonb_build_object('state', 'broken', 'why', why); END IF;

  -- Another account or currency than the connection's: nothing of it is kept.
  IF kind = 'rows' AND said->>'account' IS DISTINCT FROM f.account_there THEN kind := 'otherAccount';
  ELSIF kind = 'rows' AND said->>'currency' IS DISTINCT FROM f.currency_code THEN kind := 'otherCurrency'; END IF;
  IF kind IN ('busy', 'notReached') THEN
    -- What was kept of this asking stays, and it goes on where it stopped.
    UPDATE platform.outside_fetches y SET ticket = NULL, ticket_until = NULL WHERE (y.tenant_id, y.environment_id, y.fetch_id) = (t, e, x.fetch_id);
    again := now_at + CASE WHEN kind = 'busy' THEN make_interval(secs => least(greatest(coalesce((said->>'seconds')::numeric, 1800), 60), 86400)::double precision)
      WHEN f.tries = 0 THEN interval '1 minute' WHEN f.tries = 1 THEN interval '5 minutes' WHEN f.tries = 2 THEN interval '30 minutes' ELSE interval '2 hours' END;
    UPDATE platform.outside_feeds y SET tries = y.tries + 1, next_at = again WHERE y.connection_id = f.connection_id;
    IF coalesce(f.last_good_at, (SELECT min(y.begun_at) FROM platform.outside_fetches y WHERE y.connection_id = f.connection_id)) <= now_at - interval '24 hours' THEN
      PERFORM north_star_internal.outside_break(f.connection_id, kind, NULL, again); RETURN jsonb_build_object('state', 'broken', 'why', kind); END IF;
    RETURN jsonb_build_object('state', 'later'); END IF;
  IF kind IN ('keyRefused', 'lapsed', 'contract', 'otherAccount', 'otherCurrency') THEN
    UPDATE platform.outside_fetches y SET state = 'failed', why = kind, ticket = NULL, ticket_until = NULL, ended_at = now_at
      WHERE (y.tenant_id, y.environment_id, y.fetch_id) = (t, e, x.fetch_id);
    -- A new asking begins where the last finished one ended.
    UPDATE platform.outside_feeds y SET bookmark = x.bookmark_first WHERE y.connection_id = f.connection_id;
    PERFORM north_star_internal.outside_break(f.connection_id, kind, CASE WHEN kind = 'otherCurrency' AND said->>'currency' ~ '^[A-Z]{3}$' THEN said->>'currency'
        WHEN kind = 'contract' AND said->>'why' ~ '^[a-zA-Z]{1,40}$' THEN said->>'why' END,
      CASE WHEN kind IN ('keyRefused', 'lapsed') THEN 'infinity' ELSE now_at + interval '1 day' END);
    RETURN jsonb_build_object('state', 'broken', 'why', kind); END IF;
  IF kind IS DISTINCT FROM 'rows' OR said - ARRAY['kind','account','currency','rows','gone','whole','balance','bookmark','more'] <> '{}'
     OR jsonb_typeof(said->'more') IS DISTINCT FROM 'boolean' OR coalesce(jsonb_typeof(said->'bookmark'), 'null') NOT IN ('null', 'string')
     OR char_length(said->>'bookmark') > 2000 OR coalesce(jsonb_typeof(said->'gone'), 'null') NOT IN ('null', 'array')
     OR jsonb_typeof(said->'gone') = 'array' AND (jsonb_array_length(said->'gone') > 500
       OR EXISTS (SELECT FROM jsonb_array_elements(said->'gone') g WHERE jsonb_typeof(g) <> 'string')) THEN
    RAISE EXCEPTION 'outside.contract: shape'; END IF;
  today := north_star_internal.business_day(t, e, f.company_id, now_at);
  IF coalesce(jsonb_typeof(said->'whole'), 'null') <> 'null' THEN
    first := north_star_internal.bank_civil_date(said#>>'{whole,first}'); last := north_star_internal.bank_civil_date(said#>>'{whole,last}');
    IF first IS NULL OR last IS NULL OR last < first OR last > today THEN RAISE EXCEPTION 'outside.contract: days'; END IF; END IF;
  IF coalesce(jsonb_typeof(said->'balance'), 'null') <> 'null' THEN
    <<read>> BEGIN total := (north_star_internal.bank_amount(said->'balance', f.currency_code)#>>'{}')::numeric;
    EXCEPTION WHEN raise_exception THEN RAISE EXCEPTION 'outside.contract: amount'; END;
    IF jsonb_typeof(said->'balance') <> 'string' OR f.currency_code IS NULL THEN RAISE EXCEPTION 'outside.contract: amount'; END IF; END IF;

  -- The page. The same number twice in one asking says the same, or it is no number.
  IF EXISTS (SELECT FROM north_star_internal.outside_page(f, k.brings, said) p GROUP BY p.number HAVING count(*) > 1)
     OR EXISTS (SELECT FROM north_star_internal.outside_page(f, k.brings, said) p WHERE said->'gone' ? p.number)
     OR EXISTS (SELECT FROM north_star_internal.outside_page(f, k.brings, said) p JOIN platform.outside_rows r
       ON (r.tenant_id, r.environment_id, r.connection_id, r.number) = (t, e, f.connection_id, p.number)
       WHERE r.seen_in = x.fetch_id AND (r.day, r.amount, r.quantity, r.unit, r.words, r.bank_number, r.state)
         IS DISTINCT FROM (p.day, p.amount, p.quantity, p.unit, p.words, p.bank_number, p.state)) THEN
    RAISE EXCEPTION 'outside.contract: numbers'; END IF;
  WITH kept AS (INSERT INTO platform.outside_rows AS r (tenant_id, environment_id, company_id, connection_id, number, day, amount, quantity, unit, words,
        bank_number, state, stand, why, seen_in)
      SELECT t, e, f.company_id, f.connection_id, p.number, p.day, p.amount, p.quantity, p.unit, p.words, p.bank_number, p.state,
          CASE WHEN p.state = 'pending' THEN 'pending' WHEN k.take_function IS NULL THEN CASE WHEN p.day < f.first_day THEN 'early' ELSE 'kept' END ELSE 'waits' END,
          CASE WHEN p.state = 'settled' AND k.take_function IS NOT NULL THEN 'new' END, x.fetch_id
        FROM north_star_internal.outside_page(f, k.brings, said) p
      ON CONFLICT (tenant_id, environment_id, connection_id, number) DO UPDATE SET seen_in = EXCLUDED.seen_in, not_shown = false,
        day = EXCLUDED.day, amount = EXCLUDED.amount, quantity = EXCLUDED.quantity, unit = EXCLUDED.unit, words = EXCLUDED.words,
        bank_number = EXCLUDED.bank_number, state = EXCLUDED.state,
        version = r.version + CASE WHEN (r.day, r.amount, r.quantity, r.unit, r.words, r.bank_number, r.state) IS DISTINCT FROM (EXCLUDED.day, EXCLUDED.amount,
          EXCLUDED.quantity, EXCLUDED.unit, EXCLUDED.words, EXCLUDED.bank_number, EXCLUDED.state) THEN 1 ELSE 0 END,
        -- What stands on nothing takes its new state at once; what stands on a line keeps it
        -- until the last page has come.
        stand = CASE WHEN r.stands_on IS NOT NULL THEN CASE WHEN r.state = EXCLUDED.state THEN r.stand WHEN r.stand = 'left' THEN 'left' ELSE 'waits' END
          WHEN EXCLUDED.state <> r.state OR r.stand IN ('early', 'none') THEN EXCLUDED.stand ELSE r.stand END,
        why = CASE WHEN r.stands_on IS NOT NULL THEN CASE WHEN r.state = EXCLUDED.state THEN r.why WHEN r.stand = 'left' THEN NULL ELSE coalesce(r.why, 'new') END
          WHEN EXCLUDED.state <> r.state OR r.stand IN ('early', 'none') THEN EXCLUDED.why ELSE r.why END,
        left_by = CASE WHEN r.stands_on IS NULL AND (EXCLUDED.state <> r.state) THEN NULL ELSE r.left_by END,
        left_at = CASE WHEN r.stands_on IS NULL AND (EXCLUDED.state <> r.state) THEN NULL ELSE r.left_at END,
        changed_at = CASE WHEN (r.day, r.amount, r.quantity, r.unit, r.words, r.bank_number, r.state) IS DISTINCT FROM (EXCLUDED.day, EXCLUDED.amount,
          EXCLUDED.quantity, EXCLUDED.unit, EXCLUDED.words, EXCLUDED.bank_number, EXCLUDED.state) THEN clock_timestamp() ELSE r.changed_at END
      RETURNING 1) SELECT count(*) INTO came FROM kept;
  UPDATE platform.outside_rows r SET state = 'gone', version = r.version + 1, changed_at = clock_timestamp(), seen_in = x.fetch_id, not_shown = false,
      stand = CASE WHEN r.stands_on IS NULL THEN 'gone' WHEN r.stand = 'left' THEN 'left' ELSE 'waits' END,
      why = CASE WHEN r.stands_on IS NOT NULL AND r.stand <> 'left' THEN coalesce(r.why, 'new') END, may_be = NULL,
      left_by = CASE WHEN r.stands_on IS NOT NULL THEN r.left_by END, left_at = CASE WHEN r.stands_on IS NOT NULL THEN r.left_at END
    WHERE (r.tenant_id, r.environment_id, r.connection_id) = (t, e, f.connection_id) AND r.state <> 'gone' AND said->'gone' ? r.number;
  INSERT INTO platform.outside_row_versions (tenant_id, environment_id, company_id, connection_id, number, version, fetch_id, day, amount, quantity, unit, words, bank_number, state)
    SELECT r.tenant_id, r.environment_id, r.company_id, r.connection_id, r.number, r.version, x.fetch_id, r.day, r.amount, r.quantity, r.unit, r.words, r.bank_number, r.state
      FROM platform.outside_rows r WHERE (r.tenant_id, r.environment_id, r.connection_id, r.seen_in) = (t, e, f.connection_id, x.fetch_id)
      ON CONFLICT DO NOTHING;
  UPDATE platform.outside_feeds y SET bookmark = said->>'bookmark', tries = 0 WHERE y.connection_id = f.connection_id;
  UPDATE platform.outside_fetches y SET pages = y.pages + 1, rows_came = y.rows_came + came, ticket = NULL, ticket_until = NULL
    WHERE (y.tenant_id, y.environment_id, y.fetch_id) = (t, e, x.fetch_id) RETURNING * INTO x;
  IF (said->>'more')::boolean THEN
    -- A day of pages without an end is no answer: said, and begun again a day later.
    IF x.going_since <= now_at - interval '24 hours' THEN
      UPDATE platform.outside_fetches y SET state = 'failed', why = 'endless', ended_at = now_at WHERE (y.tenant_id, y.environment_id, y.fetch_id) = (t, e, x.fetch_id);
      UPDATE platform.outside_feeds y SET bookmark = x.bookmark_first WHERE y.connection_id = f.connection_id;
      PERFORM north_star_internal.outside_break(f.connection_id, 'endless', NULL, now_at + interval '1 day');
      RETURN jsonb_build_object('state', 'broken', 'why', 'endless'); END IF;
    -- Forty pages in one go; the rest a minute later.
    IF x.pages % 40 = 0 THEN UPDATE platform.outside_feeds y SET next_at = now_at + interval '1 minute' WHERE y.connection_id = f.connection_id; END IF;
    RETURN jsonb_build_object('state', CASE WHEN x.pages % 40 = 0 THEN 'later' ELSE 'more' END); END IF;

  -- The last page: only now the days, the balance and what became of each row are told.
  UPDATE platform.outside_fetches y SET state = 'finished', ended_at = now_at, whole_first = first, whole_last = last, balance = total
    WHERE (y.tenant_id, y.environment_id, y.fetch_id) = (t, e, x.fetch_id);
  UPDATE platform.outside_rows r SET not_shown = true
    WHERE (r.tenant_id, r.environment_id, r.connection_id) = (t, e, f.connection_id) AND r.state <> 'gone' AND r.seen_in <> x.fetch_id
      AND r.day BETWEEN greatest(first, x.from_day) AND last;
  IF k.take_function IS NOT NULL THEN EXECUTE format('SELECT north_star_internal.%I($1,$2)', k.take_function) USING f.connection_id, x.fetch_id;
  ELSE UPDATE platform.outside_rows r SET taken_version = r.version WHERE (r.tenant_id, r.environment_id, r.connection_id) = (t, e, f.connection_id) AND r.taken_version < r.version; END IF;
  -- The balance less every settled row the service ever sent stays one figure. The first
  -- one has nothing beside it: what it lacks stays empty, and is not told as nothing.
  SELECT total - coalesce(sum(r.amount), 0) INTO held FROM platform.outside_rows r
    WHERE (r.tenant_id, r.environment_id, r.connection_id, r.state) = (t, e, f.connection_id, 'settled');
  lacks := held - f.balance_start;
  UPDATE platform.outside_feeds y SET last_good_at = now_at, broken_since = NULL, broken_why = NULL, broken_detail = NULL,
      balance_start = coalesce(y.balance_start, held), balance_lacks = CASE WHEN total IS NULL THEN y.balance_lacks ELSE lacks END,
      balance_since = CASE WHEN total IS NULL THEN y.balance_since WHEN coalesce(lacks, 0) = 0 THEN NULL ELSE coalesce(y.balance_since, now_at) END,
      ask_all = coalesce(lacks, 0) <> 0 AND NOT y.asked_all, asked_all = coalesce(lacks, 0) <> 0,
      -- Every six hours, spread over the hour.
      next_at = CASE WHEN coalesce(lacks, 0) <> 0 AND NOT y.asked_all THEN now_at
        ELSE now_at + interval '6 hours' + make_interval(secs => abs(hashtext(y.connection_id::text)::bigint) % 3600) END
    WHERE y.connection_id = f.connection_id;
  RETURN jsonb_build_object('state', 'finished'); END $$;

-- ---------------------------------------------------------------------------
-- What a person does with a connection: the owner's seat, each time.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.outside_owner(company uuid, source text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.connection_principal(); BEGIN
  IF company IS NULL OR NOT north_star_internal.connection_company_live(company) OR NOT north_star_internal.outside_person(company, source, p) THEN
    RAISE EXCEPTION 'outside.denied' USING ERRCODE = '42501'; END IF;
  RETURN p; END $$;
-- The connection's row and what it brings, locked; whoever may not have it learns nothing.
CREATE FUNCTION north_star_internal.outside_mine(company uuid, connection uuid) RETURNS platform.outside_feeds
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE f platform.outside_feeds; BEGIN
  PERFORM FROM platform.connections c WHERE (c.tenant_id, c.environment_id, c.company_id, c.connection_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, connection) FOR UPDATE;
  SELECT * INTO f FROM platform.outside_feeds x WHERE (x.tenant_id, x.environment_id, x.company_id, x.connection_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, connection) FOR UPDATE;
  IF f.connection_id IS NULL OR NOT coalesce(north_star_internal.standing_is_owner(f.tenant_id, f.environment_id, north_star_internal.connection_principal()), false) THEN
    RAISE EXCEPTION 'outside.denied' USING ERRCODE = '42501'; END IF;
  RETURN f; END $$;

-- Ten years back at most: each day from the first one on is looked at, whenever the list is read.
CREATE FUNCTION north_star_internal.outside_earliest(company uuid) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (north_star_internal.business_day(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, clock_timestamp()) - interval '10 years')::date $$;
CREATE FUNCTION platform.outside_put(company uuid, connection uuid, said jsonb, sealed_kek text, sealed_nonce bytea, sealed_ciphertext bytea) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.outside_owner(company, said->>'source'); s platform.outside_services; k platform.outside_takers; account uuid; why text; BEGIN
  SELECT * INTO s FROM platform.outside_services x WHERE x.connector_id = said->>'service';
  SELECT * INTO k FROM platform.outside_takers x WHERE x.source_id = said->>'source';
  IF said->>'accountId' IS NOT NULL THEN account := north_star_internal.bank_uuid(said->'accountId'); END IF;
  IF s.connector_id IS NULL OR s.brings <> k.brings OR (k.brings = 'money') <> (account IS NOT NULL) OR (account IS NULL) <> (said->>'currency' IS NULL)
     OR north_star_internal.bank_civil_date(said->>'fromDay') IS NULL THEN RAISE EXCEPTION 'outside.input'; END IF;
  IF (said->>'fromDay')::date < north_star_internal.outside_earliest(company) THEN RAISE EXCEPTION 'outside.tooFarBack'; END IF;
  why := north_star_internal.outside_call(k.ready_function, company, account);
  IF why IS NOT NULL THEN RAISE EXCEPTION 'outside.%', why; END IF;
  <<add>> BEGIN
    INSERT INTO platform.connections(tenant_id,environment_id,company_id,connection_id,connector_id,contract_version,created_by)
      VALUES (t,e,company,connection,s.connector_id,1,p);
    INSERT INTO platform.outside_feeds(tenant_id,environment_id,company_id,connection_id,connector_id,source_id,label,account_there,account_id,currency_code,first_day,made_by)
      VALUES (t,e,company,connection,s.connector_id,k.source_id,coalesce(nullif(north_star_internal.outside_plain(said->>'label'),''),s.label),btrim(said->>'accountThere'),account,
        said->>'currency',(said->>'fromDay')::date,p);
  EXCEPTION WHEN unique_violation THEN
      -- Which of the two walls: the account there, or the account here.
      IF EXISTS (SELECT FROM platform.outside_feeds x WHERE (x.tenant_id,x.environment_id,x.connector_id,lower(x.account_there))
          =(t,e,s.connector_id,lower(btrim(said->>'accountThere'))) AND x.ended_at IS NULL) THEN RAISE EXCEPTION 'outside.accountThereTaken'; END IF;
      RAISE EXCEPTION 'outside.accountHereTaken';
    WHEN check_violation OR not_null_violation OR foreign_key_violation THEN RAISE EXCEPTION 'outside.input'; END;
  INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id) VALUES (t,e,company,connection,1,'draft',p);
  INSERT INTO platform.connection_secret_slots(tenant_id,environment_id,company_id,connection_id,slot,version,kek_id,nonce,ciphertext)
    VALUES (t,e,company,connection,'key',1,sealed_kek,sealed_nonce,sealed_ciphertext); END $$;

-- A new key for the same account. The old one still works at the service.
CREATE FUNCTION platform.outside_key(company uuid, connection uuid, next_version integer, sealed_kek text, sealed_nonce bytea, sealed_ciphertext bytea) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE f platform.outside_feeds := north_star_internal.outside_mine(company, connection); latest integer; BEGIN
  PERFORM north_star_internal.outside_owner(company, f.source_id);
  IF f.ended_at IS NOT NULL THEN RAISE EXCEPTION 'outside.ended'; END IF;
  SELECT max(s.version) INTO latest FROM platform.connection_secret_slots s WHERE (s.tenant_id,s.environment_id,s.company_id,s.connection_id,s.slot)
    =(f.tenant_id,f.environment_id,f.company_id,f.connection_id,'key');
  IF next_version IS DISTINCT FROM coalesce(latest,0) + 1 THEN RAISE EXCEPTION 'outside.changed'; END IF;
  UPDATE platform.connection_secret_slots s SET retired_at = clock_timestamp() WHERE (s.tenant_id,s.environment_id,s.company_id,s.connection_id,s.slot)
    =(f.tenant_id,f.environment_id,f.company_id,f.connection_id,'key') AND s.retired_at IS NULL;
  INSERT INTO platform.connection_secret_slots(tenant_id,environment_id,company_id,connection_id,slot,version,kek_id,nonce,ciphertext)
    VALUES (f.tenant_id,f.environment_id,f.company_id,f.connection_id,'key',next_version,sealed_kek,sealed_nonce,sealed_ciphertext);
  -- What is asked with the old key right now answers for the old key: its ticket is over.
  UPDATE platform.outside_fetches x SET ticket = NULL, ticket_until = NULL WHERE x.connection_id = f.connection_id AND x.state = 'asking';
  UPDATE platform.outside_feeds x SET next_at = clock_timestamp(), tries = 0, key_left_since = clock_timestamp(), key_gone_by = NULL, key_gone_at = NULL
    WHERE x.connection_id = f.connection_id; END $$;

-- It stops at once: an answer on its way finds it ended. Rows and lines stay.
CREATE FUNCTION platform.outside_end(company uuid, connection uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE f platform.outside_feeds := north_star_internal.outside_mine(company, connection); r bigint; BEGIN
  IF f.ended_at IS NOT NULL THEN RETURN; END IF;
  UPDATE platform.connections c SET status = 'revoked', revision = c.revision + 1 WHERE c.connection_id = f.connection_id AND c.status <> 'revoked' RETURNING c.revision INTO r;
  IF r IS NOT NULL THEN INSERT INTO platform.connections_history(tenant_id,environment_id,company_id,connection_id,revision,status,principal_id)
    VALUES (f.tenant_id,f.environment_id,f.company_id,f.connection_id,r,'revoked',north_star_internal.connection_principal()); END IF;
  UPDATE platform.connection_secret_slots s SET retired_at = clock_timestamp() WHERE s.connection_id = f.connection_id AND s.retired_at IS NULL;
  UPDATE platform.outside_fetches x SET state = 'failed', why = 'ended', ticket = NULL, ticket_until = NULL, ended_at = clock_timestamp()
    WHERE x.connection_id = f.connection_id AND x.state = 'asking';
  UPDATE platform.outside_feeds x SET ended_at = clock_timestamp(), broken_since = NULL, broken_why = NULL, broken_detail = NULL,
      key_left_since = clock_timestamp(), key_gone_by = NULL, key_gone_at = NULL WHERE x.connection_id = f.connection_id; END $$;

CREATE FUNCTION platform.outside_key_gone(company uuid, connection uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE f platform.outside_feeds := north_star_internal.outside_mine(company, connection); BEGIN
  IF f.key_left_since IS NULL THEN RAISE EXCEPTION 'outside.noKeyLeft'; END IF;
  UPDATE platform.outside_feeds x SET key_left_since = NULL, key_gone_by = north_star_internal.connection_principal(), key_gone_at = clock_timestamp()
    WHERE x.connection_id = f.connection_id; END $$;

CREATE FUNCTION platform.outside_ask_now(company uuid, connection uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE f platform.outside_feeds := north_star_internal.outside_mine(company, connection); BEGIN
  IF f.ended_at IS NOT NULL THEN RAISE EXCEPTION 'outside.ended'; END IF;
  IF f.broken_why IN ('keyRefused', 'lapsed') AND f.next_at = 'infinity' THEN RAISE EXCEPTION 'outside.keyNeeded'; END IF;
  IF f.asked_at > clock_timestamp() - interval '10 minutes' THEN RAISE EXCEPTION 'outside.askedJustNow'; END IF;
  UPDATE platform.outside_feeds x SET next_at = clock_timestamp() WHERE x.connection_id = f.connection_id; END $$;

-- What the page before the yes reads: the services, what they can fill, and the one it is
-- about. NULL for who may not.
CREATE FUNCTION platform.outside_review(company uuid, connection uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.connection_principal(); BEGIN
  IF company IS NULL OR NOT coalesce(north_star_internal.standing_is_owner(t, e, p), false) OR NOT north_star_internal.connection_company_live(company) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'services', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.connector_id, 'label', s.label, 'money', s.brings = 'money', 'source', k.source_id, 'keyEnds', s.key_ends) ORDER BY s.label, s.connector_id), '[]')
      FROM platform.outside_services s JOIN platform.outside_takers k ON k.brings = s.brings WHERE north_star_internal.outside_person(company, k.source_id, p)),
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.account_id, 'code', a.account_code, 'label', a.label) ORDER BY a.account_code), '[]') FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active AND EXISTS (SELECT FROM platform.outside_takers k WHERE k.brings = 'money'
        AND north_star_internal.outside_person(company, k.source_id, p) AND north_star_internal.outside_call(k.ready_function, company, a.account_id) IS NULL)),
    'currencies', (SELECT jsonb_agg(u.currency_code ORDER BY u.currency_code) FROM platform.ledger_currencies u),
    'today', to_char(north_star_internal.business_day(t, e, company, clock_timestamp()), 'YYYY-MM-DD'),
    'earliest', to_char(north_star_internal.outside_earliest(company), 'YYYY-MM-DD'),
    'feed', (SELECT jsonb_build_object('label', f.label, 'service', s.label, 'account', f.account_there, 'fills', a.account_code || ' ' || a.label, 'ended', f.ended_at IS NOT NULL,
          'why', f.broken_why, 'keyLeft', f.key_left_since IS NOT NULL, 'keyEnds', s.key_ends, 'keyVersion', (SELECT coalesce(max(v.version), 0) FROM platform.connection_secret_slots v WHERE (v.connection_id, v.slot) = (f.connection_id, 'key')),
          'waits', (SELECT count(*) FROM platform.outside_rows r WHERE r.connection_id = f.connection_id AND r.stand = 'waits'))
        FROM platform.outside_feeds f JOIN platform.outside_services s ON s.connector_id = f.connector_id
        LEFT JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, f.account_id)
        WHERE (f.tenant_id, f.environment_id, f.company_id, f.connection_id) = (t, e, company, connection))); END $$;

-- ---------------------------------------------------------------------------
-- The two lists.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.outside_may_read(source text, company uuid, released uuid, pinned_fence bigint) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE reader text; may boolean; BEGIN
  SELECT k.read_function INTO reader FROM platform.outside_takers k WHERE k.source_id = source;
  IF reader IS NULL THEN RETURN north_star_internal.connection_company_live(company) AND
    north_star_internal.outside_person(company, source, north_star_internal.connection_principal()); END IF;
  EXECUTE format('SELECT north_star_internal.%I($1,$2,$3)', reader) INTO may USING company, released, pinned_fence;
  RETURN coalesce(may, false); END $$;

CREATE FUNCTION north_star_internal.outside_source_feeds(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, label text, service text, account_there text, fills text, from_day date, stands text, why text, detail text, broken_since timestamptz, last_good date,
  missing numeric, first_missing date, lacks numeric, currency text, waits numeric, waits_amount numeric, not_shown numeric, key_left text, key_ends text, made_by text, made_on date, mine text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); allowed text[]; BEGIN
  SELECT coalesce(array_agg(k.source_id), '{}') INTO allowed FROM platform.outside_takers k WHERE north_star_internal.outside_may_read(k.source_id, company, released, pinned_fence);
  IF allowed = '{}' THEN IF only_asks THEN RETURN; END IF; RAISE EXCEPTION 'outside.denied' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN row_id := 'may'; RETURN NEXT; RETURN; END IF;
  RETURN QUERY SELECT f.connection_id::text, f.label, s.label, '…' || right(f.account_there, 4), a.account_code || ' ' || a.label, f.first_day,
      CASE WHEN f.ended_at IS NOT NULL THEN 'ended' WHEN c.status = 'draft' THEN 'passkey' WHEN c.status = 'paused' THEN 'paused' WHEN c.status = 'revoked' THEN 'stopped'
        WHEN f.broken_why IS NOT NULL THEN 'broken' WHEN f.last_good_at IS NULL THEN 'first' ELSE 'works' END,
      f.broken_why, f.broken_detail, f.broken_since, CASE WHEN f.last_good_at IS NOT NULL THEN north_star_internal.business_day(t, e, company, f.last_good_at) END,
      m.many::numeric, m.day, CASE WHEN f.balance_start IS NOT NULL THEN round(f.balance_lacks / 10::numeric ^ u.minor_unit, u.minor_unit) END, f.currency_code,
      w.many::numeric, round(w.amount / 10::numeric ^ u.minor_unit, u.minor_unit), w.unseen::numeric, CASE WHEN f.key_left_since IS NULL THEN 'no' ELSE 'yes' END, s.key_ends,
      (SELECT p.display_name FROM platform.staff_accounts p WHERE (p.tenant_id, p.environment_id, p.principal_id) = (t, e, f.made_by)),
      north_star_internal.business_day(t, e, company, f.created_at), CASE WHEN f.made_by = north_star_internal.connection_principal() THEN 'yes' ELSE 'no' END
    FROM platform.outside_feeds f JOIN platform.connections c ON c.connection_id = f.connection_id JOIN platform.outside_services s ON s.connector_id = f.connector_id
    LEFT JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, f.account_id)
    LEFT JOIN platform.ledger_currencies u ON u.currency_code = f.currency_code
    CROSS JOIN LATERAL (SELECT count(*) AS many, min(d) AS day FROM north_star_internal.outside_missing(f) d) m
    CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE r.stand = 'waits') AS many, sum(r.amount) FILTER (WHERE r.stand = 'waits' AND r.state = 'settled' AND r.why <> 'file') AS amount,
        count(*) FILTER (WHERE r.not_shown AND r.state = 'settled') AS unseen
      FROM platform.outside_rows r WHERE (r.tenant_id, r.environment_id, r.connection_id) = (t, e, f.connection_id)) w
    WHERE (f.tenant_id, f.environment_id, f.company_id) = (t, e, company) AND f.source_id = ANY (allowed); END $$;

CREATE FUNCTION north_star_internal.outside_source_rows(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, label text, day date, words text, amount numeric, currency text, quantity numeric, unit text, state text, stand text, why text,
  here_day date, here_amount numeric, here_words text, not_shown text, left_by text, changed_on date)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); allowed text[]; taker platform.outside_takers; BEGIN
  SELECT coalesce(array_agg(k.source_id), '{}') INTO allowed FROM platform.outside_takers k WHERE north_star_internal.outside_may_read(k.source_id, company, released, pinned_fence);
  IF allowed = '{}' THEN IF only_asks THEN RETURN; END IF; RAISE EXCEPTION 'outside.denied' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN row_id := 'may'; RETURN NEXT; RETURN; END IF;
  -- Each taker shows what its rows stand on by the function it registered.
  FOR taker IN SELECT * FROM platform.outside_takers k WHERE k.source_id = ANY (allowed) LOOP
    RETURN QUERY EXECUTE format($list$SELECT r.row_id::text, f.label, r.day, r.words, round(r.amount / 10::numeric ^ u.minor_unit, u.minor_unit), f.currency_code, r.quantity, r.unit, r.state, r.stand, r.why,
        l.day, round(l.amount / 10::numeric ^ u.minor_unit, u.minor_unit), l.words, CASE WHEN r.not_shown THEN 'yes' ELSE 'no' END,
        (SELECT p.display_name FROM platform.staff_accounts p WHERE (p.tenant_id, p.environment_id, p.principal_id) = ($1, $2, r.left_by)), north_star_internal.business_day($1, $2, $3, r.changed_at)
      FROM platform.outside_rows r JOIN platform.outside_feeds f ON f.connection_id = r.connection_id
      LEFT JOIN platform.ledger_currencies u ON u.currency_code = f.currency_code
      LEFT JOIN %s l ON l.key = coalesce(r.stands_on, r.may_be)
      WHERE (r.tenant_id, r.environment_id, r.company_id) = ($1, $2, $3) AND f.source_id = $4$list$,
      CASE WHEN taker.show_function IS NULL THEN '(SELECT NULL::uuid AS key, NULL::date AS day, NULL::bigint AS amount, NULL::text AS words LIMIT 0)'
        ELSE format('north_star_internal.%I($3)', taker.show_function) END) USING t, e, company, taker.source_id; END LOOP; END $$;

-- Nothing to PUBLIC; each function to the one login of the owner's list.
DO $access$ DECLARE routine regprocedure; BEGIN
  FOR routine IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname IN ('north_star_internal','platform') AND (left(p.proname,8) = 'outside_' OR left(p.proname,11) = 'connection_'
      OR p.proname IN ('bank_rows_hold','bank_rows_ready','bank_rows_write','bank_rows_take','bank_rows_answer','bank_rows_told','bank_day_closed','bank_lines_rows_follow',
        'bank_rows_shown','bank_connection_since')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.outside_due(), platform.outside_begin(uuid), platform.outside_answer(uuid,jsonb),
  platform.connection_secret_read(uuid,uuid,text) TO north_star_rows_worker;
GRANT EXECUTE ON FUNCTION platform.outside_put(uuid,uuid,jsonb,text,bytea,bytea), platform.outside_key(uuid,uuid,integer,text,bytea,bytea),
  platform.outside_end(uuid,uuid), platform.outside_key_gone(uuid,uuid), platform.outside_ask_now(uuid,uuid),
  platform.outside_review(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.outside_source_feeds(uuid,uuid,bigint,boolean),
  north_star_internal.outside_source_rows(uuid,uuid,bigint,boolean) TO north_star_module_runtime;
