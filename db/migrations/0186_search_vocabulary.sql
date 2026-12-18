-- LIST-SEARCH-TYPO slice T1: the search vocabulary and its log. Derived data
-- (door D11): the words of the v1 vocabulary fields of every keyed record type,
-- per (tenant, environment, record type, company), each with its one-code-point
-- deletions, so a typed word one edit away is found by index equality under
-- forced row-level security. Design: docs/design-notes/LIST-SEARCH-TYPO.md §2.1,
-- §3 (on packet/LIST-SEARCH-TYPO-DESIGN), slice T1.
--
-- Writers. A statement trigger on each keyed table (created by the
-- materializer next to the key) appends to the log; it never writes the
-- vocabulary, so request writers never wait on or deadlock with each other
-- (amendment 7). The runner (registerSearchVocabularyWork, the worker role)
-- is the vocabulary's only writer, through the definer functions below.

CREATE TABLE north_star_internal.search_vocab (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity text COLLATE "C" NOT NULL,
  -- The record's company; the master's own id; the nil uuid for unscoped types.
  company_id uuid NOT NULL,
  del text COLLATE "C" NOT NULL,
  tag text COLLATE "C" NOT NULL,
  word text COLLATE "C" NOT NULL,
  n integer NOT NULL DEFAULT 1 CHECK (n >= 0),
  PRIMARY KEY (tenant_id, environment_id, entity, company_id, del, tag, word)
);

-- Append-only log: no primary key, no unique index, so an insert takes no row
-- lock and waits for no one. A word is invisible until its writer commits.
CREATE TABLE north_star_internal.search_vocab_pending (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity text COLLATE "C" NOT NULL, company_id uuid NOT NULL,
  tag text COLLATE "C" NOT NULL, word text COLLATE "C" NOT NULL
);
CREATE INDEX search_vocab_pending_scope ON north_star_internal.search_vocab_pending (tenant_id, environment_id);

-- Words per scope (the ceiling's count) and the ceiling's diagnostic.
CREATE TABLE north_star_internal.search_vocab_scopes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity text COLLATE "C" NOT NULL, company_id uuid NOT NULL,
  words integer NOT NULL DEFAULT 0 CHECK (words >= 0),
  refused bigint NOT NULL DEFAULT 0 CHECK (refused >= 0),
  ceiling_reached_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, entity, company_id)
);

-- One row per swept (tenant, environment, record type): when, and for which
-- segment set (a changed set is a backfill, swept at once).
CREATE TABLE north_star_internal.search_vocab_sweeps (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity text COLLATE "C" NOT NULL,
  segments text NOT NULL,
  swept_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, entity)
);

-- The sweep's staging: the live words of one record type, with row counts.
CREATE TABLE north_star_internal.search_vocab_live (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity text COLLATE "C" NOT NULL, company_id uuid NOT NULL,
  word text COLLATE "C" NOT NULL, tag text COLLATE "C" NOT NULL,
  n integer NOT NULL CHECK (n >= 1),
  PRIMARY KEY (tenant_id, environment_id, entity, word, company_id, tag)
);

ALTER TABLE north_star_internal.search_vocab ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab FORCE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab_pending ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab_pending FORCE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab_scopes FORCE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab_sweeps ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab_sweeps FORCE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab_live ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.search_vocab_live FORCE ROW LEVEL SECURITY;

-- No policy and no table grant: nothing but the definer functions below reads
-- or writes these tables (the application-grants allowlist). The trigger
-- appends under the written rows' own tenant; the lookup reads only the
-- trusted tenant and environment.
REVOKE ALL ON north_star_internal.search_vocab, north_star_internal.search_vocab_pending,
  north_star_internal.search_vocab_scopes, north_star_internal.search_vocab_sweeps,
  north_star_internal.search_vocab_live FROM PUBLIC;

-- The v1 word rule: the case fold and accent table of nsm_search_key_v1, with
-- the removed ranges splitting words instead of being deleted. A word is 3-32
-- code points with no ASCII digit. Parity with searchVocabularyWords (canonical
-- model) is tested. Created once by this migration (its checksum pins it);
-- a different rule is v2 and a sweep. The fold function is the materializer's,
-- bound at call time (plpgsql), which is why this is not LANGUAGE sql.
CREATE FUNCTION north_star_internal.search_words_v1(value text)
RETURNS SETOF text LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = pg_catalog AS $search_words_v1$ BEGIN
  RETURN QUERY SELECT DISTINCT part COLLATE "C"
    FROM regexp_split_to_table(
      CASE WHEN value ~ '^[\u0001-\u007f]*$'
        THEN regexp_replace(lower(value), '[^a-z0-9]+', ' ', 'g')
        ELSE regexp_replace(translate(north_star_module.nsm_unicode_case_fold_v1(value), 'àáâãäåāăąçćĉċčďđèéêëēĕėęěĝğġģĥħìíîïĩīĭįıĵķĺļľŀłñńņňŉòóôõöøōŏőŕŗřśŝşšţťŧùúûüũūŭůűųŵýÿŷźżž', 'aaaaaaaaacccccddeeeeeeeeegggghhiiiiiiiiijklllllnnnnnooooooooorrrsssstttuuuuuuuuuuwyyyzzz') COLLATE "C", '[\u0001-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00bf\u00d7\u00f7\u2000-\u206f\u2e00-\u2e7f\u3000-\u303f\ue000-\uf8ff\ufe10-\ufe6f\uff00-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]+', ' ', 'g') END, ' ') AS part
   WHERE char_length(part) BETWEEN 3 AND 32 AND part !~ '[0-9]'; END
$search_words_v1$;

-- The word and its one-code-point deletions.
CREATE FUNCTION north_star_internal.search_deletes_v1(word text)
RETURNS SETOF text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = pg_catalog AS $search_deletes_v1$
  SELECT word COLLATE "C"
  UNION
  SELECT overlay(word PLACING '' FROM i FOR 1) COLLATE "C"
    FROM generate_series(1, char_length(word)) AS i
$search_deletes_v1$;

REVOKE ALL ON FUNCTION north_star_internal.search_words_v1(text),
  north_star_internal.search_deletes_v1(text) FROM PUBLIC;

-- The log trigger. AFTER INSERT per statement, with the new rows as a
-- transition table, so a bulk load logs each new word once. AFTER UPDATE OF the
-- segment columns per row, so an update that does not set them (an archive, a
-- move, a status or an amount change) never calls it, and one that does logs
-- only words the row's old value did not hold. Arguments, fixed by the
-- materializer: the table, the company column ('' for the nil company), then
-- (column, segment tag) pairs of the v1 vocabulary segments. Appends only the
-- (word, tag) pairs the committed vocabulary does not hold (an MVCC read, no
-- lock), under the written rows' own tenant, which their table's row-level
-- security already admitted. Definer rights: no application role holds a grant
-- on the log.
CREATE FUNCTION north_star_internal.search_vocab_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $search_vocab_log$ DECLARE
  company text; parts text[] := '{}'; doc jsonb; prior jsonb; row_company uuid;
  tags text[] := '{}'; vals text[] := '{}'; olds text[] := '{}'; i integer;
  new_tags text[]; new_words text[]; BEGIN
  IF TG_NARGS < 4 OR TG_NARGS % 2 <> 0 OR TG_ARGV[0] IS DISTINCT FROM TG_TABLE_NAME
     OR TG_TABLE_SCHEMA <> 'north_star_module'
     OR (TG_OP, TG_LEVEL) NOT IN (('INSERT', 'STATEMENT'), ('UPDATE', 'ROW')) THEN
    RAISE EXCEPTION 'SEARCH_VOCAB_TRIGGER_ARGUMENTS' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'INSERT' THEN
    company := CASE WHEN TG_ARGV[1] = '' THEN '''00000000-0000-0000-0000-000000000000''::uuid'
                    ELSE format('r.%I', TG_ARGV[1]) END;
    FOR i IN 1 .. TG_NARGS / 2 - 1 LOOP
      parts := parts || format(
        'SELECT r.tenant_id, r.environment_id, %s AS company_id, %L::text COLLATE "C" AS tag, w.word
           FROM new_rows AS r
           CROSS JOIN LATERAL north_star_internal.search_words_v1(left(r.%I::text, 500)) AS w(word)',
        company, TG_ARGV[2 * i + 1], TG_ARGV[2 * i]); END LOOP;
    EXECUTE format(
      'INSERT INTO north_star_internal.search_vocab_pending (tenant_id, environment_id, entity, company_id, tag, word)
       SELECT DISTINCT c.tenant_id, c.environment_id, %L, c.company_id, c.tag, c.word
         FROM (%s) AS c
        WHERE (SELECT true FROM north_star_internal.search_vocab AS v
               WHERE v.tenant_id = c.tenant_id AND v.environment_id = c.environment_id
                 AND v.entity = %L AND v.company_id = c.company_id
                 AND v.del = c.word AND v.tag = c.tag AND v.word = c.word LIMIT 1) IS NULL',
      TG_ARGV[0], array_to_string(parts, ' UNION ALL '), TG_ARGV[0]);
    RETURN NULL; END IF;
  -- One updated row: static statements, so plpgsql keeps their plans per table.
  doc := to_jsonb(NEW); prior := to_jsonb(OLD);
  row_company := CASE WHEN TG_ARGV[1] = '' THEN '00000000-0000-0000-0000-000000000000'::uuid
                     ELSE (doc ->> TG_ARGV[1])::uuid END;
  FOR i IN 1 .. TG_NARGS / 2 - 1 LOOP
    tags := tags || TG_ARGV[2 * i + 1];
    vals := vals || (doc ->> TG_ARGV[2 * i]);
    olds := olds || (prior ->> TG_ARGV[2 * i]); END LOOP;
  SELECT array_agg(c.tag), array_agg(c.word) INTO new_tags, new_words
    FROM (SELECT DISTINCT s.tag COLLATE "C" AS tag, w.word
            FROM unnest(tags, vals, olds) AS s(tag, val, old)
            CROSS JOIN LATERAL north_star_internal.search_words_v1(left(s.val, 500)) AS w(word)
           WHERE s.old IS NULL OR w.word NOT IN (
                   SELECT o.word FROM north_star_internal.search_words_v1(left(s.old, 500)) AS o(word))) AS c
   WHERE (SELECT true FROM north_star_internal.search_vocab AS v
           WHERE v.tenant_id = NEW.tenant_id AND v.environment_id = NEW.environment_id
             AND v.entity = TG_ARGV[0] AND v.company_id = row_company
             AND v.del = c.word AND v.tag = c.tag AND v.word = c.word LIMIT 1) IS NULL;
  IF new_words IS NOT NULL THEN
    INSERT INTO north_star_internal.search_vocab_pending (tenant_id, environment_id, entity, company_id, tag, word)
    SELECT NEW.tenant_id, NEW.environment_id, TG_ARGV[0], row_company, f.tag, f.word
      FROM unnest(new_tags, new_words) AS f(tag, word); END IF;
  RETURN NULL; END
$search_vocab_log$;
REVOKE ALL ON FUNCTION north_star_internal.search_vocab_log() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.search_vocab_log() TO north_star_module_materializer;

-- The lookup (lookupSearchCorrections, one call per searched record type):
-- the words whose deletions meet the typed token's, in the caller's trusted
-- tenant and environment, its read-scope company set and its readable tags.
CREATE FUNCTION north_star_internal.search_vocab_candidates(
  entity text, companies uuid[], tags text[], deletes text[])
RETURNS TABLE (word text, n integer) LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $search_vocab_candidates$
  SELECT v.word, v.n FROM north_star_internal.search_vocab AS v
   WHERE v.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND v.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND v.entity = search_vocab_candidates.entity
     AND v.company_id = ANY (search_vocab_candidates.companies)
     AND v.tag = ANY (search_vocab_candidates.tags)
     AND v.del = ANY (search_vocab_candidates.deletes)
$search_vocab_candidates$;
REVOKE ALL ON FUNCTION north_star_internal.search_vocab_candidates(text, uuid[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.search_vocab_candidates(text, uuid[], text[], text[])
  TO north_star_module_runtime;

-- The runner's functions (worker role, scope set by the caller). Each requires
-- the trusted scope and touches only that tenant and environment.
CREATE FUNCTION north_star_internal.search_vocab_scope(OUT t uuid, OUT e uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $search_vocab_scope$ BEGIN
  t := north_star_internal.trusted_tenant_id();
  e := north_star_internal.trusted_environment_id();
  IF t IS NULL OR e IS NULL THEN
    RAISE EXCEPTION 'SEARCH_VOCAB_SCOPE_REQUIRED' USING ERRCODE = 'P0001'; END IF; END
$search_vocab_scope$;
REVOKE ALL ON FUNCTION north_star_internal.search_vocab_scope() FROM PUBLIC;

-- The keyed tables that feed the vocabulary, read from their insert trigger
-- (the catalog is the one source): table, company column, (column, tag) pairs.
CREATE FUNCTION platform.search_vocab_tables()
RETURNS TABLE (table_name text, company_column text, columns text[], tags text[], segments text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $search_vocab_tables$
  WITH args AS (
    SELECT relation.relname::text AS table_name,
           (SELECT array_agg(convert_from(decode(part, 'escape'), 'UTF8') ORDER BY ordinal)
              FROM unnest(string_to_array(encode(trigger_record.tgargs, 'escape'), '\000'))
                   WITH ORDINALITY AS split(part, ordinal)
             WHERE ordinal <= trigger_record.tgnargs) AS argv
      FROM pg_trigger AS trigger_record
      JOIN pg_class AS relation ON relation.oid = trigger_record.tgrelid
      JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
     WHERE namespace.nspname = 'north_star_module'
       AND trigger_record.tgname = 'nsm_search_vocab_insert'
       AND trigger_record.tgfoid = 'north_star_internal.search_vocab_log()'::regprocedure
       AND NOT trigger_record.tgisinternal)
  SELECT table_name, argv[2],
         ARRAY(SELECT argv[i] FROM generate_series(3, cardinality(argv), 2) AS i),
         ARRAY(SELECT argv[i + 1] FROM generate_series(3, cardinality(argv), 2) AS i),
         array_to_string(argv, ',')
    FROM args
   WHERE argv[1] = table_name AND cardinality(argv) >= 4 AND cardinality(argv) % 2 = 0
   ORDER BY table_name
$search_vocab_tables$;

-- The sweep joins the vocabulary to a chunk of words; planned against a
-- just-grown table's statistics that join scans it by its prefix. Before each
-- drain and apply transaction the runner analyses the vocabulary when it has
-- changed by more than a fifth (at least 10,000 rows) since its last analysis.
CREATE FUNCTION north_star_internal.search_vocab_analyze_if_stale()
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog AS $search_vocab_analyze_if_stale$ BEGIN
  IF EXISTS (SELECT FROM pg_stat_all_tables AS s JOIN pg_class AS c ON c.oid = s.relid
              WHERE s.relid = 'north_star_internal.search_vocab'::regclass
                AND s.n_mod_since_analyze > greatest(10000, 0.2 * greatest(c.reltuples, 0))) THEN
    ANALYZE north_star_internal.search_vocab; END IF; END
$search_vocab_analyze_if_stale$;
REVOKE ALL ON FUNCTION north_star_internal.search_vocab_analyze_if_stale() FROM PUBLIC;

-- Every "is this word already there" check below is a correlated scalar
-- subquery on the full key, never NOT EXISTS: planned as an anti-join against a
-- just-grown table's statistics, NOT EXISTS probed by the key prefix and
-- filtered 45 million rows (a 31.6 s drain transaction, measured).
-- Drain: up to max_rows log rows of the scope, oldest first is not needed (the
-- log is a set). Promotes their words in primary-key order, each scope under
-- its words row lock, up to the per-scope and per-tenant ceilings; words over
-- a ceiling are counted and dropped (the scope stays searchable). The drained
-- log rows are deleted. Returns one row per (record type, company) touched.
CREATE FUNCTION platform.search_vocab_drain(max_rows integer, scope_ceiling integer, tenant_ceiling integer)
RETURNS TABLE (entity text, company_id uuid, words integer, promoted integer, refused integer, tenant_words integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $search_vocab_drain$ DECLARE
  t uuid; e uuid; taken tid[]; scope record; current_words integer; tenant_total integer;
  room integer; offered integer; added integer; BEGIN
  SELECT s.t, s.e INTO t, e FROM north_star_internal.search_vocab_scope() AS s;
  IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 100000 OR scope_ceiling IS NULL OR scope_ceiling < 0
     OR tenant_ceiling IS NULL OR tenant_ceiling < 0 THEN
    RAISE EXCEPTION 'SEARCH_VOCAB_INVALID_LIMIT' USING ERRCODE = 'P0001'; END IF;
  SELECT coalesce(array_agg(p.ctid), '{}') INTO taken FROM (
    SELECT pending.ctid FROM north_star_internal.search_vocab_pending AS pending
     WHERE pending.tenant_id = t AND pending.environment_id = e
     LIMIT max_rows FOR UPDATE SKIP LOCKED) AS p;
  IF cardinality(taken) = 0 THEN RETURN; END IF;
  PERFORM north_star_internal.search_vocab_analyze_if_stale();
  FOR scope IN SELECT DISTINCT p.entity, p.company_id FROM north_star_internal.search_vocab_pending AS p
                WHERE p.ctid = ANY (taken) ORDER BY 1, 2 LOOP
    INSERT INTO north_star_internal.search_vocab_scopes AS s (tenant_id, environment_id, entity, company_id)
      VALUES (t, e, scope.entity, scope.company_id) ON CONFLICT DO NOTHING;
    SELECT s.words INTO STRICT current_words FROM north_star_internal.search_vocab_scopes AS s
     WHERE (s.tenant_id, s.environment_id, s.entity, s.company_id) = (t, e, scope.entity, scope.company_id)
       FOR UPDATE;
    SELECT coalesce(sum(s.words), 0) INTO tenant_total FROM north_star_internal.search_vocab_scopes AS s
     WHERE s.tenant_id = t AND s.environment_id = e;
    room := greatest(0, least(scope_ceiling - current_words, tenant_ceiling - tenant_total));
    WITH offered_words AS (
      SELECT DISTINCT p.tag, p.word FROM north_star_internal.search_vocab_pending AS p
       WHERE p.ctid = ANY (taken) AND p.entity = scope.entity AND p.company_id = scope.company_id
         AND (SELECT true FROM north_star_internal.search_vocab AS v
               WHERE (v.tenant_id, v.environment_id, v.entity, v.company_id) = (t, e, scope.entity, scope.company_id)
                 AND v.del = p.word AND v.tag = p.tag AND v.word = p.word LIMIT 1) IS NULL),
    promoted_rows AS (
      INSERT INTO north_star_internal.search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
      SELECT t, e, scope.entity, scope.company_id, d.del, chosen.tag, chosen.word, 1
        FROM (SELECT o.tag, o.word FROM offered_words AS o ORDER BY o.tag, o.word LIMIT room) AS chosen
        CROSS JOIN LATERAL north_star_internal.search_deletes_v1(chosen.word) AS d(del)
       ORDER BY 5, 6, 7
      ON CONFLICT DO NOTHING RETURNING 1)
    SELECT count(*) INTO offered FROM offered_words;
    added := least(offered, room);
    UPDATE north_star_internal.search_vocab_scopes AS s
       SET words = s.words + added, refused = s.refused + (offered - added),
           ceiling_reached_at = CASE WHEN offered > added THEN statement_timestamp() ELSE s.ceiling_reached_at END
     WHERE (s.tenant_id, s.environment_id, s.entity, s.company_id) = (t, e, scope.entity, scope.company_id);
    entity := scope.entity; company_id := scope.company_id; words := current_words + added;
    promoted := added; refused := offered - added; tenant_words := tenant_total + added;
    RETURN NEXT; END LOOP;
  DELETE FROM north_star_internal.search_vocab_pending AS p WHERE p.ctid = ANY (taken); END
$search_vocab_drain$;

-- Sweep, step 1 (one statement): the live words of one keyed table for the
-- scope, with the rows holding each, into the staging table. Returns the
-- distinct (company, tag, word) count.
CREATE FUNCTION platform.search_vocab_sweep_collect(table_name text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $search_vocab_sweep_collect$ DECLARE
  t uuid; e uuid; config record; parts text[] := '{}'; i integer; company text; collected integer; BEGIN
  SELECT s.t, s.e INTO t, e FROM north_star_internal.search_vocab_scope() AS s;
  SELECT * INTO config FROM platform.search_vocab_tables() AS c WHERE c.table_name = search_vocab_sweep_collect.table_name;
  IF NOT FOUND THEN RAISE EXCEPTION 'SEARCH_VOCAB_TABLE_UNKNOWN' USING ERRCODE = 'P0001'; END IF;
  company := CASE WHEN config.company_column = '' THEN '''00000000-0000-0000-0000-000000000000''::uuid'
                  ELSE format('r.%I', config.company_column) END;
  FOR i IN 1 .. cardinality(config.columns) LOOP
    parts := parts || format(
      'SELECT %s AS company_id, %L::text COLLATE "C" AS tag, w.word
         FROM north_star_module.%I AS r
         CROSS JOIN LATERAL north_star_internal.search_words_v1(left(r.%I::text, 500)) AS w(word)
        WHERE r.tenant_id = $1 AND r.environment_id = $2',
      company, config.tags[i], config.table_name, config.columns[i]); END LOOP;
  DELETE FROM north_star_internal.search_vocab_live AS l
   WHERE l.tenant_id = t AND l.environment_id = e AND l.entity = config.table_name;
  EXECUTE format(
    'INSERT INTO north_star_internal.search_vocab_live (tenant_id, environment_id, entity, company_id, word, tag, n)
     SELECT $1, $2, %L, c.company_id, c.word, c.tag, count(*)
       FROM (%s) AS c GROUP BY c.company_id, c.word, c.tag',
    config.table_name, array_to_string(parts, ' UNION ALL ')) USING t, e;
  GET DIAGNOSTICS collected = ROW_COUNT;
  RETURN collected; END
$search_vocab_sweep_collect$;

-- Sweep, step 2 (repeated): the staged words after `after_word`, up to
-- max_words distinct words: missing words are promoted (within the ceilings),
-- present words get their row count. Returns the last word handled, NULL when done.
CREATE FUNCTION platform.search_vocab_sweep_apply(table_name text, after_word text, max_words integer, scope_ceiling integer, tenant_ceiling integer)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $search_vocab_sweep_apply$ DECLARE
  t uuid; e uuid; last_word text; scope record; current_words integer; tenant_total integer; room integer;
  offered integer; added integer; BEGIN
  SELECT s.t, s.e INTO t, e FROM north_star_internal.search_vocab_scope() AS s;
  IF max_words IS NULL OR max_words NOT BETWEEN 1 AND 100000 THEN
    RAISE EXCEPTION 'SEARCH_VOCAB_INVALID_LIMIT' USING ERRCODE = 'P0001'; END IF;
  SELECT max(w.word) INTO last_word FROM (
    SELECT DISTINCT l.word FROM north_star_internal.search_vocab_live AS l
     WHERE l.tenant_id = t AND l.environment_id = e AND l.entity = table_name
       AND (after_word IS NULL OR l.word > after_word COLLATE "C")
     ORDER BY l.word LIMIT max_words) AS w;
  IF last_word IS NULL THEN RETURN NULL; END IF;
  PERFORM north_star_internal.search_vocab_analyze_if_stale();
  -- Present words: refresh the count on every deletion row of the word. The
  -- deletions are materialized first, so the vocabulary is probed on its whole
  -- key (del included) whatever the staging table's statistics say.
  WITH c AS MATERIALIZED (
    SELECT l.company_id, l.tag, l.word, l.n, d.del FROM north_star_internal.search_vocab_live AS l
      CROSS JOIN LATERAL north_star_internal.search_deletes_v1(l.word) AS d(del)
     WHERE l.tenant_id = t AND l.environment_id = e AND l.entity = table_name
       AND (after_word IS NULL OR l.word > after_word COLLATE "C") AND l.word <= last_word COLLATE "C")
  UPDATE north_star_internal.search_vocab AS v SET n = c.n FROM c
   WHERE (v.tenant_id, v.environment_id, v.entity, v.company_id) = (t, e, table_name, c.company_id)
     AND v.del = c.del AND v.tag = c.tag AND v.word = c.word AND v.n <> c.n;
  -- Missing words: promoted per company, within the ceilings.
  FOR scope IN SELECT DISTINCT c.company_id FROM (SELECT l.company_id, l.tag, l.word, l.n FROM north_star_internal.search_vocab_live AS l
          WHERE l.tenant_id = t AND l.environment_id = e AND l.entity = table_name
            AND (after_word IS NULL OR l.word > after_word COLLATE "C") AND l.word <= last_word COLLATE "C") AS c ORDER BY 1 LOOP
    INSERT INTO north_star_internal.search_vocab_scopes AS s (tenant_id, environment_id, entity, company_id)
      VALUES (t, e, table_name, scope.company_id) ON CONFLICT DO NOTHING;
    SELECT s.words INTO STRICT current_words FROM north_star_internal.search_vocab_scopes AS s
     WHERE (s.tenant_id, s.environment_id, s.entity, s.company_id) = (t, e, table_name, scope.company_id) FOR UPDATE;
    SELECT coalesce(sum(s.words), 0) INTO tenant_total FROM north_star_internal.search_vocab_scopes AS s
     WHERE s.tenant_id = t AND s.environment_id = e;
    room := greatest(0, least(scope_ceiling - current_words, tenant_ceiling - tenant_total));
    SELECT count(*) INTO offered FROM (SELECT l.company_id, l.tag, l.word, l.n FROM north_star_internal.search_vocab_live AS l
          WHERE l.tenant_id = t AND l.environment_id = e AND l.entity = table_name
            AND (after_word IS NULL OR l.word > after_word COLLATE "C") AND l.word <= last_word COLLATE "C") AS c
     WHERE c.company_id = scope.company_id AND (SELECT true FROM north_star_internal.search_vocab AS v
       WHERE (v.tenant_id, v.environment_id, v.entity, v.company_id) = (t, e, table_name, c.company_id)
         AND v.del = c.word AND v.tag = c.tag AND v.word = c.word LIMIT 1) IS NULL;
    INSERT INTO north_star_internal.search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
      SELECT t, e, table_name, scope.company_id, d.del, chosen.tag, chosen.word, chosen.n
        FROM (SELECT c.tag, c.word, c.n FROM (SELECT l.company_id, l.tag, l.word, l.n FROM north_star_internal.search_vocab_live AS l
          WHERE l.tenant_id = t AND l.environment_id = e AND l.entity = table_name
            AND (after_word IS NULL OR l.word > after_word COLLATE "C") AND l.word <= last_word COLLATE "C") AS c
               WHERE c.company_id = scope.company_id AND (SELECT true FROM north_star_internal.search_vocab AS v
                 WHERE (v.tenant_id, v.environment_id, v.entity, v.company_id) = (t, e, table_name, c.company_id)
                   AND v.del = c.word AND v.tag = c.tag AND v.word = c.word LIMIT 1) IS NULL
               ORDER BY c.tag, c.word LIMIT room) AS chosen
        CROSS JOIN LATERAL north_star_internal.search_deletes_v1(chosen.word) AS d(del)
       ORDER BY 5, 6, 7
      ON CONFLICT DO NOTHING;
    added := least(offered, room);
    UPDATE north_star_internal.search_vocab_scopes AS s
       SET words = s.words + added, refused = s.refused + (offered - added),
           ceiling_reached_at = CASE WHEN offered > added THEN statement_timestamp() ELSE s.ceiling_reached_at END
     WHERE (s.tenant_id, s.environment_id, s.entity, s.company_id) = (t, e, table_name, scope.company_id); END LOOP;
  RETURN last_word; END
$search_vocab_sweep_apply$;

-- Sweep, step 3 (repeated): removes up to max_words words of the table that no
-- live row holds (with every deletion row). Returns the words removed.
CREATE FUNCTION platform.search_vocab_sweep_prune(table_name text, max_words integer)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $search_vocab_sweep_prune$ DECLARE
  t uuid; e uuid; removed integer; BEGIN
  SELECT s.t, s.e INTO t, e FROM north_star_internal.search_vocab_scope() AS s;
  IF max_words IS NULL OR max_words NOT BETWEEN 1 AND 100000 THEN
    RAISE EXCEPTION 'SEARCH_VOCAB_INVALID_LIMIT' USING ERRCODE = 'P0001'; END IF;
  WITH stale AS (
    SELECT v.company_id, v.tag, v.word FROM north_star_internal.search_vocab AS v
     WHERE v.tenant_id = t AND v.environment_id = e AND v.entity = table_name AND v.del = v.word
       AND (SELECT true FROM north_star_internal.search_vocab_live AS l
             WHERE (l.tenant_id, l.environment_id, l.entity, l.word, l.company_id, l.tag)
                 = (t, e, table_name, v.word, v.company_id, v.tag) LIMIT 1) IS NULL
     ORDER BY v.company_id, v.tag, v.word LIMIT max_words),
  doomed AS MATERIALIZED (
    SELECT s.company_id, s.tag, s.word, d.del FROM stale AS s
      CROSS JOIN LATERAL north_star_internal.search_deletes_v1(s.word) AS d(del)),
  removed_rows AS (
    DELETE FROM north_star_internal.search_vocab AS v
     USING doomed AS s
     WHERE (v.tenant_id, v.environment_id, v.entity, v.company_id) = (t, e, table_name, s.company_id)
       AND v.del = s.del AND v.tag = s.tag AND v.word = s.word RETURNING 1)
  SELECT count(*) INTO removed FROM stale;
  RETURN removed; END
$search_vocab_sweep_prune$;

-- Sweep, step 4: recounts the table's scopes, clears the staging and records
-- the sweep with the segment set it covered and the runner's clock.
CREATE FUNCTION platform.search_vocab_sweep_finish(table_name text, segments text, swept_at timestamptz)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $search_vocab_sweep_finish$ DECLARE t uuid; e uuid; BEGIN
  SELECT s.t, s.e INTO t, e FROM north_star_internal.search_vocab_scope() AS s;
  UPDATE north_star_internal.search_vocab_scopes AS s
     SET words = (SELECT count(*) FROM north_star_internal.search_vocab AS v
                   WHERE (v.tenant_id, v.environment_id, v.entity, v.company_id) = (t, e, table_name, s.company_id)
                     AND v.del = v.word)
   WHERE s.tenant_id = t AND s.environment_id = e AND s.entity = table_name;
  DELETE FROM north_star_internal.search_vocab_live AS l
   WHERE l.tenant_id = t AND l.environment_id = e AND l.entity = table_name;
  INSERT INTO north_star_internal.search_vocab_sweeps AS w (tenant_id, environment_id, entity, segments, swept_at)
    VALUES (t, e, table_name, segments, swept_at)
    ON CONFLICT (tenant_id, environment_id, entity)
    DO UPDATE SET segments = EXCLUDED.segments, swept_at = EXCLUDED.swept_at; END
$search_vocab_sweep_finish$;

-- What is due: every vocabulary table with the scope's last sweep of it.
CREATE FUNCTION platform.search_vocab_sweep_state()
RETURNS TABLE (table_name text, segments text, swept_segments text, swept_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $search_vocab_sweep_state$
  SELECT c.table_name, c.segments, w.segments, w.swept_at
    FROM platform.search_vocab_tables() AS c
    CROSS JOIN north_star_internal.search_vocab_scope() AS s
    LEFT JOIN north_star_internal.search_vocab_sweeps AS w
      ON (w.tenant_id, w.environment_id, w.entity) = (s.t, s.e, c.table_name)
   ORDER BY c.table_name
$search_vocab_sweep_state$;

REVOKE ALL ON FUNCTION platform.search_vocab_tables(),
  platform.search_vocab_drain(integer, integer, integer),
  platform.search_vocab_sweep_collect(text),
  platform.search_vocab_sweep_apply(text, text, integer, integer, integer),
  platform.search_vocab_sweep_prune(text, integer),
  platform.search_vocab_sweep_finish(text, text, timestamptz),
  platform.search_vocab_sweep_state() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.search_vocab_drain(integer, integer, integer),
  platform.search_vocab_sweep_collect(text),
  platform.search_vocab_sweep_apply(text, text, integer, integer, integer),
  platform.search_vocab_sweep_prune(text, integer),
  platform.search_vocab_sweep_finish(text, text, timestamptz),
  platform.search_vocab_sweep_state() TO north_star_workflow_worker;
