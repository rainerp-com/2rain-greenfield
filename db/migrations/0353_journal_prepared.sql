-- JOURNAL-READY-1 (owner, 26 December: "the daily run may prepare a repeating journal as a draft"; ADR-0073).
-- No role, permission or wider grant.
--
--   1. Whoever may make journal drafts says for one journal that its draft is prepared by itself on its
--      day. Off until then. What they read is what runs: a change of the figures needs a new yes.
--   2. The run is DAILY-STEP's, under an owner's signed authority. It takes a month through the very
--      function a press takes it through (0310), which now also asks whether the accounts are active and
--      the sums equal. The maker's column still names a person and refuses a robot: who ticked it.
--      It takes no month before the one the yes was given in: those stay for a press.
--   3. One item of the run is one draft and its lines, each accepted once under a key given out here, the
--      header as the draft that was taken and each line on it. While it only lists, it writes nothing.
CREATE TABLE platform.ledger_journal_repeat_runs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  repeat_id uuid NOT NULL,
  -- The latest word counts.
  said integer NOT NULL CHECK (said >= 1),
  -- What the person read.
  version integer NOT NULL,
  prepares boolean NOT NULL,
  -- The month the word was given in, by the company's own day: a yes counts from here.
  from_month date NOT NULL CHECK (extract(day FROM from_month) = 1),
  principal_id uuid NOT NULL,
  written_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, repeat_id, said),
  FOREIGN KEY (tenant_id, environment_id, repeat_id, version) REFERENCES platform.ledger_journal_repeats
);
ALTER TABLE platform.ledger_journal_repeat_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_journal_repeat_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_ledger_journal_repeat_runs ON platform.ledger_journal_repeat_runs USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.ledger_journal_repeat_runs FROM PUBLIC;
CREATE TRIGGER ledger_journal_repeat_runs_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.ledger_journal_repeat_runs
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_repeat_immutable();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.ledger_journal_repeat_runs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- A draft the run made: its item, the step and the keys its lines are written under, and where a line is
-- kept with the draft it belongs to.
ALTER TABLE platform.ledger_journal_repeat_drafts
  ADD COLUMN item_id uuid, ADD COLUMN line_step text, ADD COLUMN line_keys uuid[],
  ADD COLUMN line_table text, ADD COLUMN line_parent text,
  ADD CONSTRAINT ledger_journal_repeat_drafts_run CHECK (num_nonnulls(item_id, line_step, line_keys, line_table, line_parent) IN (0, 5)),
  ADD CONSTRAINT ledger_journal_repeat_drafts_item UNIQUE (tenant_id, environment_id, item_id),
  ADD FOREIGN KEY (tenant_id, environment_id, item_id) REFERENCES platform.daily_items (tenant_id, environment_id, item_id);

-- The journal draft of a release and its line, in that order: what reads each and what creates it.
CREATE FUNCTION north_star_internal.ledger_repeat_doors(released uuid)
RETURNS TABLE (part integer, entity text, read_permission text, create_step text, create_permission text,
  stored_in text, parent_column text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE operations jsonb; queries jsonb; storage jsonb; binding jsonb; link jsonb; BEGIN
  operations := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations';
  queries := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog')->'queries';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT o->'documentPosting' INTO binding FROM jsonb_array_elements(operations) o
    WHERE o#>>'{documentPosting,engine}' = 'northstar.ledger:capability.general_ledger' AND o->>'lifecycle' = 'active'
    ORDER BY o->>'operationId' COLLATE "C" LIMIT 1;
  IF binding IS NULL THEN RETURN; END IF;
  link := (SELECT r FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = binding#>>'{lines,relation}');
  FOR n IN 1..2 LOOP
    part := n;
    entity := CASE part WHEN 1 THEN binding#>>'{header,entity}' ELSE link->>'sourceEntityId' END;
    stored_in := (SELECT x->>'physicalTableName' FROM jsonb_array_elements(storage->'entities') x WHERE x->>'entityId' = entity);
    parent_column := CASE part WHEN 2 THEN link#>>'{relationColumn,physicalName}' END;
    read_permission := (SELECT q->>'permissionId' FROM jsonb_array_elements(queries) q
      WHERE q->>'sourceEntityId' = entity AND q->>'queryType' = 'get' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel')
      ORDER BY q->>'queryId' COLLATE "C" LIMIT 1);
    create_step := NULL; create_permission := NULL;
    SELECT o->>'operationId', o->>'permissionId' INTO create_step, create_permission FROM jsonb_array_elements(operations) o
      WHERE o#>>'{effect,kind}' = 'createRecordEffect' AND o#>>'{effect,entity,targetId}' = entity AND o->>'lifecycle' = 'active'
      ORDER BY o->>'operationId' COLLATE "C" LIMIT 1;
    RETURN NEXT; END LOOP; END $$;

-- A person's own right; for a run its holder's live one, cut to the signed list and the one company.
CREATE FUNCTION north_star_internal.ledger_repeat_may(company uuid, permission text, resource text, step text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN nullif(current_setting('north_star.standing_authority_id', true), '') IS NULL
    THEN north_star_internal.ledger_may(company, permission, resource)
    ELSE EXISTS (SELECT FROM north_star_internal.standing_open_here(false) a, jsonb_array_elements(a.allowed) x
      WHERE a.company_id = company AND (x->>'permission', x->>'resource') = (permission, resource)
        AND x->>'operation' IS NOT DISTINCT FROM step
        AND EXISTS (SELECT FROM north_star_internal.standing_live_grants(a.tenant_id, a.environment_id,
          a.holder_principal_id, company, permission, resource))) END $$;

-- 0310's text, with the doors and the right in functions of their own.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_repeat_access(released uuid, company uuid, writing boolean) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  door record; BEGIN
  IF person IS NULL OR company IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released))
    OR north_star_internal.ledger_company_live(company, false) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  FOR door IN SELECT * FROM north_star_internal.ledger_repeat_doors(released) LOOP
    IF door.read_permission IS NULL OR NOT north_star_internal.ledger_repeat_may(company, door.read_permission, door.entity, NULL)
      THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
    IF writing THEN
      IF door.create_permission IS NULL OR NOT north_star_internal.ledger_repeat_may(company, door.create_permission, door.entity, door.create_step)
        THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END IF; END LOOP;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  RETURN person; END $$;

-- What was said of one journal, read now: 'on', 'off', 'changed' (other figures since), or 'right' when
-- the person who said yes may not read and make the draft any more.
CREATE FUNCTION north_star_internal.ledger_repeat_run_state(released uuid, company uuid, repeated uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  last platform.ledger_journal_repeat_runs; BEGIN
  SELECT * INTO last FROM platform.ledger_journal_repeat_runs r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.repeat_id) = (t, e, company, repeated) ORDER BY r.said DESC LIMIT 1;
  IF NOT FOUND OR NOT last.prepares THEN RETURN 'off'; END IF;
  -- A stop takes months away and changes no figure.
  IF EXISTS (SELECT FROM platform.ledger_journal_repeats r WHERE (r.tenant_id, r.environment_id, r.repeat_id) = (t, e, repeated)
      AND r.version > last.version AND r.journal IS NOT NULL) THEN RETURN 'changed'; END IF;
  IF EXISTS (SELECT FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id) = (t, e, last.principal_id)
      AND s.status <> 'active')
    OR EXISTS (SELECT FROM north_star_internal.ledger_repeat_doors(released) d
      CROSS JOIN LATERAL (VALUES (d.read_permission), (d.create_permission)) needed(permission)
      WHERE NOT EXISTS (SELECT FROM north_star_internal.standing_live_grants(t, e, last.principal_id, company, needed.permission, d.entity)))
    THEN RETURN 'right'; END IF;
  RETURN 'on'; END $$;

CREATE FUNCTION north_star_internal.ledger_repeat_name(person uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id) =
    (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), person) $$;

-- How the daily run of this company stands, as 0291 says it of bills, and the drafts it could not make.
CREATE FUNCTION north_star_internal.ledger_repeat_run_page(company uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH here AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  schedules AS (SELECT s.* FROM platform.schedules s, here WHERE (s.tenant_id, s.environment_id, s.company_id, s.kind) = (t, e, company, 'ledger.repeat')
    ORDER BY s.created_at DESC LIMIT 5)
  SELECT jsonb_build_object('now', clock_timestamp(),
    'schedules', (SELECT coalesce(jsonb_agg(jsonb_build_object('state', s.state, 'nextKey', s.next_key, 'nextDueAt', s.next_due_at,
        'holder', north_star_internal.ledger_repeat_name(s.owner_principal_id),
        'authority', (SELECT jsonb_build_object('state', y.state, 'reason', y.stop_reason, 'current', y.schedule_revision = s.revision)
          FROM platform.standing_authorities y WHERE (y.tenant_id, y.environment_id, y.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)
          AND y.state <> 'prepared' ORDER BY y.granted_at DESC LIMIT 1),
        'days', (SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o."occurrenceKey" DESC), '[]'::jsonb) FROM (
          SELECT x.occurrence_key AS "occurrenceKey", x.state, x.skip_reason AS "skipReason", x.outcome
            FROM platform.schedule_occurrences x WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)
           ORDER BY x.occurrence_key DESC LIMIT 5) o)) ORDER BY s.created_at DESC), '[]'::jsonb) FROM schedules s),
    'left', (SELECT coalesce(jsonb_agg(jsonb_build_object('recordId', f.record_id, 'reason', f.reason, 'day', f.occurrence_key)
        ORDER BY f.finished_at DESC), '[]'::jsonb)
      FROM (SELECT * FROM (SELECT DISTINCT ON (i.record_id) i.* FROM platform.daily_items i
          JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id), here
          WHERE (i.tenant_id, i.environment_id, i.company_id, s.kind) = (t, e, company, 'ledger.repeat') AND i.finished_at IS NOT NULL
            AND i.listed_at > clock_timestamp() - interval '40 days'
          ORDER BY i.record_id, i.finished_at DESC) last
        WHERE last.state IN ('failed','stopped') ORDER BY last.finished_at DESC LIMIT 50) f)) $$;

-- A person says whether the draft of one journal is prepared by itself. The same word twice is one.
CREATE FUNCTION platform.ledger_repeat_prepare(released uuid, company uuid, repeated uuid, read_version integer, answer boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid; latest platform.ledger_journal_repeats; last platform.ledger_journal_repeat_runs; BEGIN
  -- Neither a run nor an AI employee says yes to work with nobody present.
  IF nullif(current_setting('north_star.standing_authority_id', true), '') IS NOT NULL
    OR north_star_internal.is_not_a_person(t, e, nullif(current_setting('north_star.principal_id', true), '')::uuid)
    THEN RAISE EXCEPTION 'ledger.repeatRunPerson'; END IF;
  person := north_star_internal.ledger_repeat_access(released, company, true);
  IF repeated IS NULL OR read_version IS NULL OR answer IS NULL THEN RAISE EXCEPTION 'ledger.repeatInvalid'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.ledger-repeat:' || t || ':' || e || ':' || repeated, 0));
  SELECT * INTO latest FROM platform.ledger_journal_repeats r WHERE (r.tenant_id, r.environment_id, r.company_id, r.repeat_id) = (t, e, company, repeated)
    ORDER BY r.version DESC LIMIT 1;
  IF latest.version IS DISTINCT FROM read_version THEN RAISE EXCEPTION 'ledger.repeatChanged'; END IF;
  SELECT * INTO last FROM platform.ledger_journal_repeat_runs r WHERE (r.tenant_id, r.environment_id, r.repeat_id) = (t, e, repeated)
    ORDER BY r.said DESC LIMIT 1;
  IF coalesce(last.prepares, false) = answer AND (NOT answer OR (last.version, last.principal_id) = (read_version, person)) THEN RETURN answer; END IF;
  INSERT INTO platform.ledger_journal_repeat_runs (tenant_id, environment_id, company_id, repeat_id, said, version, prepares, from_month, principal_id)
    VALUES (t, e, company, repeated, coalesce(last.said, 0) + 1, read_version, answer,
      date_trunc('month', north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()))::date, person);
  RETURN answer; END $$;

-- 0310's text, with what was said, the accounts that are not active and how the run stands.
CREATE OR REPLACE FUNCTION platform.ledger_repeats(released uuid, company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  run boolean := nullif(current_setting('north_star.standing_authority_id', true), '') IS NOT NULL; BEGIN
  PERFORM north_star_internal.ledger_repeat_access(released, company, false);
  RETURN (SELECT jsonb_build_object(
      'today', to_char(north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()), 'YYYY-MM-DD'),
      'booksStart', to_char(c.books_start, 'YYYY-MM-DD'), 'closedThrough', to_char(c.closed_through, 'YYYY-MM-DD'),
      'total', (SELECT count(DISTINCT r.repeat_id) FROM platform.ledger_journal_repeats r
        WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)),
      'inactive', (SELECT coalesce(jsonb_agg(a.account_code ORDER BY a.account_code), '[]') FROM platform.ledger_accounts a
        WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND NOT a.active),
      'run', CASE WHEN NOT run THEN north_star_internal.ledger_repeat_run_page(company) END,
      'repeats', coalesce((SELECT jsonb_agg(jsonb_build_object('repeatId', x.repeat_id, 'source', x.source, 'versions', x.versions,
          'made', coalesce((SELECT jsonb_object_agg(to_char(d.month, 'YYYY-MM-DD'), d.record_id)
            FROM platform.ledger_journal_repeat_drafts d WHERE (d.tenant_id, d.environment_id, d.repeat_id) = (t, e, x.repeat_id)), '{}'),
          'byRun', (SELECT jsonb_build_object('state', north_star_internal.ledger_repeat_run_state(released, company, x.repeat_id),
              'by', north_star_internal.ledger_repeat_name(s.principal_id), 'since', to_char(s.written_at, 'YYYY-MM-DD'),
              'from', to_char(s.from_month, 'YYYY-MM-DD'))
            FROM platform.ledger_journal_repeat_runs s WHERE (s.tenant_id, s.environment_id, s.repeat_id) = (t, e, x.repeat_id)
            ORDER BY s.said DESC LIMIT 1),
          'prepared', coalesce((SELECT jsonb_object_agg(d.record_id, jsonb_build_object('by', north_star_internal.ledger_repeat_name(d.principal_id)))
            FROM platform.ledger_journal_repeat_drafts d WHERE (d.tenant_id, d.environment_id, d.repeat_id) = (t, e, x.repeat_id)
              AND d.item_id IS NOT NULL), '{}'))
          ORDER BY x.began DESC, x.repeat_id)
        FROM (SELECT r.repeat_id, min(r.written_at) AS began, min(r.source_record_id::text) AS source, jsonb_agg(jsonb_build_object('version', r.version,
              'from', to_char(r.from_month, 'YYYY-MM-DD'), 'until', to_char(r.until_month, 'YYYY-MM-DD'),
              'day', r.day_of_month, 'journal', r.journal) ORDER BY r.version) AS versions
            FROM platform.ledger_journal_repeats r WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)
              -- A run asks for what it may make, all of it.
              AND (NOT run OR north_star_internal.ledger_repeat_run_state(released, company, r.repeat_id) = 'on')
            GROUP BY r.repeat_id ORDER BY min(r.written_at) DESC, r.repeat_id LIMIT CASE WHEN run THEN NULL ELSE 200 END) x), '[]'))
    FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)); END $$;

-- 0310's text, with the run and with two questions for everybody: active accounts, equal sums.
CREATE OR REPLACE FUNCTION platform.ledger_repeat_take(released uuid, company uuid, repeated uuid, for_month date, read_version integer, made_as uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid; earlier uuid; speaks platform.ledger_journal_repeats; booked date; books platform.ledger_companies;
  run boolean := nullif(current_setting('north_star.standing_authority_id', true), '') IS NOT NULL;
  authority platform.standing_authorities; item platform.daily_items; header text; line text[]; yes platform.ledger_journal_repeat_runs;
  keys uuid[]; stuck text; BEGIN
  IF run THEN
    -- 0245's locks come first. The item is this very draft's and its step the draft's own create.
    authority := north_star_internal.standing_open_here(true);
    SELECT d.create_step INTO header FROM north_star_internal.ledger_repeat_doors(released) d WHERE d.part = 1;
    SELECT ARRAY[d.create_step, d.stored_in, d.parent_column] INTO line FROM north_star_internal.ledger_repeat_doors(released) d WHERE d.part = 2;
    SELECT i.* INTO item FROM platform.daily_items i JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
      WHERE (i.tenant_id, i.environment_id, i.company_id, i.authority_id, i.record_id, i.step, s.kind) =
          (t, e, company, authority.authority_id, made_as, header, 'ledger.repeat')
        AND i.item_id = north_star_internal.daily_item_named(current_setting('north_star.standing_work', true));
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END IF;
  person := north_star_internal.ledger_repeat_access(released, company, true);
  IF repeated IS NULL OR for_month IS NULL OR made_as IS NULL OR read_version IS NULL THEN RAISE EXCEPTION 'ledger.repeatInvalid'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.ledger-repeat:' || t || ':' || e || ':' || repeated, 0));
  SELECT d.record_id INTO earlier FROM platform.ledger_journal_repeat_drafts d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.repeat_id, d.month) = (t, e, company, repeated, for_month);
  IF FOUND THEN RETURN jsonb_build_object('made', earlier); END IF;
  -- A run makes only what a person ticked who may still make it; the draft's row names that person.
  IF run THEN
    CASE north_star_internal.ledger_repeat_run_state(released, company, repeated)
      WHEN 'on' THEN SELECT * INTO STRICT yes FROM platform.ledger_journal_repeat_runs r
        WHERE (r.tenant_id, r.environment_id, r.repeat_id) = (t, e, repeated) ORDER BY r.said DESC LIMIT 1;
      WHEN 'right' THEN RAISE EXCEPTION 'ledger.repeatRunRight';
      ELSE RAISE EXCEPTION 'ledger.repeatRunOff'; END CASE;
    IF for_month < yes.from_month THEN RAISE EXCEPTION 'ledger.repeatRunEarlier'; END IF;
    person := yes.principal_id; END IF;
  SELECT * INTO speaks FROM platform.ledger_journal_repeats r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.repeat_id) = (t, e, company, repeated) AND r.from_month <= for_month
    ORDER BY r.version DESC LIMIT 1;
  IF NOT FOUND OR speaks.version <> read_version OR speaks.journal IS NULL OR for_month > speaks.until_month
    THEN RAISE EXCEPTION 'ledger.repeatChanged'; END IF;
  booked := north_star_internal.ledger_repeat_day(for_month, speaks.day_of_month);
  IF booked > north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()) THEN RAISE EXCEPTION 'ledger.repeatNotDue'; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR SHARE;
  IF books.closed_through >= booked THEN RAISE EXCEPTION 'ledger.closedBooks: %', books.closed_through; END IF;
  IF books.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF booked < books.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  -- What was right when it was set up may not be any more.
  SELECT l->>'account' INTO stuck FROM jsonb_array_elements(speaks.journal->'lines') l
    WHERE NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) =
      (t, e, company, l->>'account') AND a.active) ORDER BY 1 LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'ledger.repeatAccount: %', left(stuck, 32); END IF;
  IF (SELECT sum(CASE l->>'side' WHEN 'D' THEN (l->>'amount')::numeric ELSE -(l->>'amount')::numeric END)
      FROM jsonb_array_elements(speaks.journal->'lines') l) IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'ledger.repeatUnbalanced'; END IF;
  IF run THEN SELECT array_agg(gen_random_uuid()) INTO keys FROM jsonb_array_elements(speaks.journal->'lines'); END IF;
  INSERT INTO platform.ledger_journal_repeat_drafts (tenant_id, environment_id, company_id, repeat_id, month, version, record_id, principal_id,
      item_id, line_step, line_keys, line_table, line_parent)
    VALUES (t, e, company, repeated, for_month, speaks.version, made_as, person, item.item_id, line[1], keys, line[2], line[3]);

  RETURN jsonb_build_object('day', to_char(booked, 'YYYY-MM-DD'), 'journal', speaks.journal, 'lineKeys', to_jsonb(keys)); END $$;

-- 0255's two guards of a run's accepted write. A run of `ledger.repeat` writes nothing while it only lists,
-- and as an item the draft it took and that draft's lines, nothing before it took one. Every other run and
-- item is asked what it was asked before.
CREATE OR REPLACE FUNCTION north_star_internal.standing_step_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE work text := current_setting('north_star.standing_work', true); BEGIN
  IF work IS NULL OR work NOT LIKE 'item:%' THEN
    IF EXISTS (SELECT FROM platform.standing_authorities a JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
        WHERE (a.tenant_id, a.environment_id, a.authority_id, s.kind) = (NEW.tenant_id, NEW.environment_id, NEW.delegation_id, 'ledger.repeat'))
      THEN RAISE EXCEPTION 'standing.onlyLists'; END IF;
    RETURN NEW; END IF;
  IF NOT EXISTS (SELECT FROM platform.daily_items i JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
      LEFT JOIN platform.ledger_journal_repeat_drafts d USING (tenant_id, environment_id, item_id)
      WHERE (i.tenant_id, i.environment_id) = (NEW.tenant_id, NEW.environment_id)
      AND i.item_id = north_star_internal.daily_item_named(work)
      AND CASE WHEN s.kind = 'ledger.repeat' THEN d.item_id IS NOT NULL AND NEW.action_id IN (i.step, d.line_step)
        ELSE i.step = NEW.action_id END)
    THEN RAISE EXCEPTION 'standing.otherStep'; END IF;
  RETURN NEW; END $$;
DROP TRIGGER standing_step_guard ON platform.trust_action_invocations;
CREATE TRIGGER standing_step_guard BEFORE INSERT ON platform.trust_action_invocations FOR EACH ROW
  WHEN (NEW.outcome = 'SUCCEEDED' AND (current_setting('north_star.standing_work', true) LIKE 'item:%'
    OR current_setting('north_star.standing_authority_id', true) <> ''))
  EXECUTE FUNCTION north_star_internal.standing_step_guard();
-- The receipt also names the record that was written: the draft that was taken, or a line that stands on it.
-- What the header and the lines say comes from the application, which reads it from what take gave it.
CREATE OR REPLACE FUNCTION north_star_internal.standing_receipt_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i platform.daily_items; d platform.ledger_journal_repeat_drafts; on_it boolean; BEGIN
  SELECT * INTO i FROM platform.daily_items x WHERE (x.tenant_id, x.environment_id) = (NEW.tenant_id, NEW.environment_id)
    AND x.item_id = north_star_internal.daily_item_named(current_setting('north_star.standing_work', true));
  SELECT * INTO d FROM platform.ledger_journal_repeat_drafts x
    WHERE (x.tenant_id, x.environment_id, x.item_id) = (NEW.tenant_id, NEW.environment_id, i.item_id);
  IF d.line_step = NEW.action_id AND NEW.idempotency_key = ANY (d.line_keys) THEN
    EXECUTE format('SELECT %I = $4 FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3',
      d.line_parent, d.line_table) INTO on_it USING NEW.tenant_id, NEW.environment_id, (NEW.mutation_result->>'recordId')::uuid, d.record_id;
  ELSE
    on_it := (i.step, i.request_key) = (NEW.action_id, NEW.idempotency_key)
      AND (d.record_id IS NULL OR NEW.mutation_result->>'recordId' = d.record_id::text); END IF;
  IF on_it IS NOT TRUE
    THEN RAISE EXCEPTION 'standing.otherRequest'; END IF;
  RETURN NEW; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_repeat_doors(uuid), north_star_internal.ledger_repeat_may(uuid, text, text, text),
  north_star_internal.ledger_repeat_run_state(uuid, uuid, uuid), north_star_internal.ledger_repeat_name(uuid),
  north_star_internal.ledger_repeat_run_page(uuid), platform.ledger_repeat_prepare(uuid, uuid, uuid, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_repeat_prepare(uuid, uuid, uuid, integer, boolean) TO north_star_runtime;
