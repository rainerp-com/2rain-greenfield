-- CARD-1: an account with lines that owes: whose it is, and the papers of its lines.
--
--   * An account that owes adds up from its opening to its closing balance, whatever file its
--     lines come from. Without both balances nothing of the file is kept.
--   * bank_account_holders: from which day an account is held by which record of a company's
--     own type, and for whom: the person its link named when somebody with the right to match
--     said it. If the record names somebody else later, nobody sees anything until it is said
--     again: editing a record decides nothing about whose lines they are.
--   * bank_line_papers: which record a person put on a line. It is no amount and no entry: it
--     books nothing and matches nothing. What a line and its paper would both bring into the
--     books is refused, whichever comes first.
--   * A paper that was ASKED FOR stands in row_makes (0439) alone, and its undo is the undo there.
--     bank_papers reads both, so every question below is asked of both.
--   * Who may match sees every line. Whoever holds an account sees the lines of their own
--     days alone: day, words and amount, never a balance, never another account.
-- Saying whose an account is, is the operation that starts a reconciliation, by its own right.
-- No role, permission or table grant. Three EXECUTE grants, at the end.
--
-- Lock order: company; the account's lines (bank_account_lock, shared for a paper); the line.

CREATE TABLE platform.bank_account_holders (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  holder_id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  -- The record that holds it, and the link of its type that names the person. All four empty:
  -- from this day nobody holds it, and nobody sees its lines by holding it.
  entity_id text,
  record_id uuid,
  relation_id text,
  person_id uuid,
  -- It holds the lines from this day, until the next one does.
  from_day date NOT NULL CHECK (isfinite(from_day)),
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  back_principal_id uuid,
  back_invocation_id uuid,
  back_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, holder_id),
  CHECK ((back_at IS NULL) = (back_principal_id IS NULL) AND (back_at IS NULL) = (back_invocation_id IS NULL)),
  CONSTRAINT bank_account_holders_whole CHECK (num_nulls(entity_id, record_id, relation_id, person_id) IN (0, 4)),
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts
);
CREATE UNIQUE INDEX bank_account_holders_once ON platform.bank_account_holders
  (tenant_id, environment_id, company_id, account_id, from_day) WHERE back_at IS NULL;

CREATE TABLE platform.bank_line_papers (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  paper_id uuid NOT NULL DEFAULT gen_random_uuid(),
  line_id uuid NOT NULL,
  entity_id text NOT NULL,
  record_id uuid NOT NULL,
  added_by uuid NOT NULL,
  added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  added_key uuid NOT NULL,
  removed_by uuid,
  removed_at timestamptz,
  removed_key uuid,
  PRIMARY KEY (tenant_id, environment_id, paper_id),
  CHECK ((removed_at IS NULL) = (removed_by IS NULL) AND (removed_at IS NULL) = (removed_key IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, line_id) REFERENCES platform.bank_lines
);
CREATE UNIQUE INDEX bank_line_papers_live ON platform.bank_line_papers
  (tenant_id, environment_id, line_id, entity_id, record_id) WHERE removed_at IS NULL;
-- A form does its work once.
CREATE UNIQUE INDEX bank_line_papers_added ON platform.bank_line_papers (tenant_id, environment_id, added_by, added_key);
CREATE UNIQUE INDEX bank_line_papers_removed ON platform.bank_line_papers (tenant_id, environment_id, removed_by, removed_key)
  WHERE removed_key IS NOT NULL;
CREATE INDEX bank_line_papers_of_record ON platform.bank_line_papers (tenant_id, environment_id, entity_id, record_id) WHERE removed_at IS NULL;
-- What the books have of a record is asked for every paper of a match, and by the undo of a booking (0439). The keys
-- there are hold only some kinds of entries, so a question about all of them read the journal.
CREATE INDEX ledger_entries_of_record ON platform.ledger_entries (tenant_id, environment_id, company_id, source_type_id, record_id)
  WHERE record_id IS NOT NULL;
CREATE INDEX bank_line_papers_of_company ON platform.bank_line_papers (tenant_id, environment_id, company_id) WHERE removed_at IS NULL;

-- A row is ended once and never changed otherwise, and nothing is deleted.
CREATE FUNCTION north_star_internal.bank_holder_rows_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE ends text[] := CASE TG_TABLE_NAME WHEN 'bank_account_holders' THEN ARRAY['back_at','back_principal_id','back_invocation_id']
    ELSE ARRAY['removed_at','removed_by','removed_key'] END; BEGIN
  IF TG_OP <> 'UPDATE' OR (to_jsonb(NEW) - ends) <> (to_jsonb(OLD) - ends) OR to_jsonb(OLD)->>ends[1] IS NOT NULL
     OR to_jsonb(NEW)->>ends[1] IS NULL THEN RAISE EXCEPTION 'bank.appendOnly'; END IF;
  RETURN NEW; END $$;
DO $guards$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['bank_account_holders','bank_line_papers'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON platform.%I FOR EACH ROW
      EXECUTE FUNCTION north_star_internal.bank_holder_rows_guard()', name || '_guard', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.bank_rows_frozen()', name || '_no_truncate', name);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', name);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name); END LOOP; END $guards$;

-- An account whose normal side is what is owed.
CREATE FUNCTION north_star_internal.bank_owes(company uuid, account uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT k.normal_balance = 'C' FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), $1, $2)), false)
$$;

-- From 0426: an account that owes needs both balances, whatever its lines come from, or the
-- word that the file prints none. Such a statement stands without them, and says so.
CREATE OR REPLACE FUNCTION north_star_internal.bank_came(company uuid, args jsonb,
  OUT account uuid, OUT currency text, OUT lines jsonb, OUT first date, OUT last date, OUT opening bigint, OUT closing bigint,
  OUT closing_day date)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE total numeric; BEGIN
  account := north_star_internal.bank_uuid(args->'bankAccountId');
  currency := args->>'currency';
  lines := args->'lines';
  IF NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code = args->>'currency')
     OR coalesce(args->>'way', '') NOT IN ('file', 'read')
     OR coalesce(args->>'fileSha256', '') !~ '^[0-9a-f]{64}$'
     OR coalesce(char_length(args->>'fileName'), 0) NOT BETWEEN 1 AND 200
     OR coalesce(jsonb_typeof(args->'says'), 'object') <> 'object'
     OR coalesce(args->'says', '{}') - ARRAY['again','againBut','changed','changedBut','missing','missingBut'] <> '{}'
     OR coalesce(args#>>'{says,again}', 'same') NOT IN ('same', 'other') OR coalesce(args#>>'{says,changed}', 'other') NOT IN ('changed', 'other')
     OR coalesce(args#>>'{says,missing}', 'gone') NOT IN ('gone', 'stays')
     OR EXISTS (SELECT FROM unnest(ARRAY['againBut','changedBut','missingBut']) k WHERE coalesce(jsonb_typeof(args->'says'->k), 'array') <> 'array')
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) > 20000
     OR EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE jsonb_typeof(l) IS DISTINCT FROM 'object'
       OR l - 'date' - 'amount' - 'description' - 'number' <> '{}' OR jsonb_typeof(l->'date') IS DISTINCT FROM 'string'
       OR jsonb_typeof(l->'description') IS DISTINCT FROM 'string' OR char_length(l->>'description') > 500
       OR coalesce(jsonb_typeof(l->'number'), 'null') NOT IN ('string', 'null') OR char_length(l->>'number') > 200) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF jsonb_array_length(lines) = 0 THEN RAISE EXCEPTION 'bank.noLines'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE north_star_internal.bank_minor(l->'amount') = 0 OR north_star_internal.bank_civil_date(l->>'date') IS NULL) THEN
    RAISE EXCEPTION 'bank.statementLineInvalid'; END IF;
  -- A number that stands twice is the number of no line.
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'number' <> '' GROUP BY l->>'number' HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT min((l->>'date')::date), max((l->>'date')::date), sum((l->>'amount')::numeric) INTO first, last, total
    FROM jsonb_array_elements(lines) l;
  IF coalesce(jsonb_typeof(args->'openingBalance'), 'null') <> 'null' THEN opening := north_star_internal.bank_minor(args->'openingBalance'); END IF;
  IF coalesce(jsonb_typeof(args->'closingBalance'), 'null') <> 'null' THEN closing := north_star_internal.bank_minor(args->'closingBalance'); END IF;
  IF (args->>'way' = 'read' OR (north_star_internal.bank_owes(company, account) AND args->'noBalances' IS DISTINCT FROM 'true'::jsonb)) AND (opening IS NULL OR closing IS NULL) THEN
    RAISE EXCEPTION 'bank.balancesRequired'; END IF;
  -- Of all lines of the file, those that stand already too: it is the file that adds up.
  IF closing - opening <> total THEN RAISE EXCEPTION 'bank.statementDoesNotAddUp: %', closing - opening - total; END IF;
  IF closing IS NOT NULL THEN
    closing_day := coalesce(north_star_internal.bank_civil_date(args->>'closingDay'), last); END IF; END $$;

-- Which of these records of a company are there and not removed; with a link, whom each names.
CREATE FUNCTION north_star_internal.bank_records(released uuid, company uuid, entity text, relation text, records uuid[])
RETURNS TABLE (record_id uuid, names uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE storage jsonb := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  own jsonb; link jsonb; BEGIN
  SELECT s INTO own FROM jsonb_array_elements(storage->'entities') s WHERE s->>'entityId' = entity AND s ? 'legalEntity';
  IF own IS NULL THEN RETURN; END IF;
  -- A link to somebody who can sign in, and no other.
  SELECT r INTO link FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = relation AND r->>'sourceEntityId' = entity
    AND r->>'targetEntityId' = storage#>>'{accountLinkTarget,entityId}' AND r#>>'{relationColumn,physicalName}' IS NOT NULL;
  RETURN QUERY EXECUTE format('SELECT %I, %s FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL AND %I = ANY ($4)',
      own#>>'{recordIdentity,column}', CASE WHEN link IS NULL THEN 'NULL::uuid' ELSE format('%I', link#>>'{relationColumn,physicalName}') END,
      own->>'physicalTableName', own#>>'{legalEntity,column}', own#>>'{archive,archivedAtColumn}', own#>>'{recordIdentity,column}')
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, records; END $$;

-- Who holds which account of a company on which days: the person it was said of, while the
-- record still names them. `other`: it names somebody else now, or nobody, or it is gone.
-- Where it was said that nobody holds it from a day on, there is neither.
CREATE FUNCTION north_star_internal.bank_holders(released uuid, company uuid)
RETURNS TABLE (account_id uuid, from_day date, until_day date, entity_id text, record_id uuid, person uuid, other boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY
    WITH held AS MATERIALIZED (SELECT h.*, lead(h.from_day) OVER (PARTITION BY h.account_id ORDER BY h.from_day) AS until_day
        FROM platform.bank_account_holders h WHERE (h.tenant_id, h.environment_id, h.company_id) = (t, e, company) AND h.back_at IS NULL),
      named AS MATERIALIZED (SELECT g.entity_id, g.relation_id, r.record_id, r.names
        FROM (SELECT x.entity_id, x.relation_id, array_agg(x.record_id) AS ids FROM held x WHERE x.record_id IS NOT NULL GROUP BY 1, 2) g
        CROSS JOIN LATERAL north_star_internal.bank_records(released, company, g.entity_id, g.relation_id, g.ids) r)
    SELECT h.account_id, h.from_day, h.until_day, h.entity_id, h.record_id, CASE WHEN n.names = h.person_id THEN h.person_id END, n.names IS DISTINCT FROM h.person_id FROM held h
      LEFT JOIN named n ON (n.entity_id, n.relation_id, n.record_id) = (h.entity_id, h.relation_id, h.record_id); END $$;

-- What the signed-in person may see of a company's lines: `every`, by the right to match them,
-- or those of the accounts whose record names them, each for its own days. No row: nothing.
CREATE FUNCTION north_star_internal.bank_lines_seen(company uuid, released uuid, pinned_fence bigint)
RETURNS TABLE (every boolean, account_id uuid, from_day date, until_day date)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE me uuid; BEGIN
  IF north_star_internal.bank_lines_may(company, released, pinned_fence) THEN
    RETURN QUERY SELECT true, NULL::uuid, NULL::date, NULL::date; RETURN; END IF;
  IF north_star_internal.ledger_company_live(company, false) IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), released, pinned_fence)) THEN RETURN; END IF;
  -- Whoever no longer works in this company sees nothing, whatever a record still names.
  IF NOT EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
      WHERE (m.tenant_id, m.environment_id, m.principal_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          nullif(current_setting('north_star.principal_id', true), '')::uuid)
        AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)) THEN RETURN; END IF;
  SELECT l.record_id INTO me FROM north_star_internal.staff_linked_record_read() l;
  IF me IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT false, h.account_id, h.from_day, h.until_day FROM north_star_internal.bank_holders(released, company) h WHERE h.person = me; END $$;

-- The records on the lines of a company: `line_id` is the line that stands, also where a later
-- file changed the one the paper was put on. A removed record is no paper. With `ones`, those of
-- these lines alone, found by their keys and not by reading all papers of the company; with
-- `only_record`, that record alone. `way`: tied, a person put it there (bank_line_papers); asked, it was
-- made of the line and books nothing by that (row_makes), and `paper_id` is then the key of the make.
CREATE FUNCTION north_star_internal.bank_papers(released uuid, company uuid, ones uuid[], only_record uuid)
RETURNS TABLE (line_id uuid, paper_id uuid, entity_id text, record_id uuid, way text, file boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET jit = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY
    -- Where a paper of this line can have been put: on it, on one it stands for, or on one like it that was taken back.
    WITH RECURSIVE before AS (SELECT l.line_id, l.replaces FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id) = (t, e) AND l.line_id = ANY (ones)
        UNION SELECT l.line_id, l.replaces FROM before b JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (t, e, b.replaces)),
      put AS MATERIALIZED (SELECT p.paper_id, p.line_id, p.entity_id, p.record_id, 'tied' AS way FROM platform.bank_line_papers p
          WHERE ones IS NULL AND (p.tenant_id, p.environment_id, p.company_id) = (t, e, company) AND p.removed_at IS NULL
            AND (only_record IS NULL OR p.record_id = only_record)
        UNION ALL SELECT p.paper_id, p.line_id, p.entity_id, p.record_id, 'tied' FROM (SELECT b.line_id FROM before b UNION SELECT o.line_id FROM platform.bank_lines l JOIN platform.bank_lines o
              ON (o.tenant_id, o.environment_id, o.company_id, o.account_id, o.currency_code, o.day, o.amount)
                = (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code, l.day, l.amount) AND o.gone_reason IN ('takenBack', 'discarded')
            WHERE (l.tenant_id, l.environment_id) = (t, e) AND l.line_id = ANY (ones)) b
          JOIN platform.bank_line_papers p ON (p.tenant_id, p.environment_id, p.line_id) = (t, e, b.line_id)
          WHERE ones IS NOT NULL AND p.company_id = company AND p.removed_at IS NULL AND (only_record IS NULL OR p.record_id = only_record)
        -- A line that something was made of never goes, so it is asked of the line itself.
        UNION ALL SELECT m.make_id, l.line_id, m.record_type_id, m.record_id, 'asked' FROM platform.row_makes m JOIN platform.bank_lines l
              ON (l.tenant_id, l.environment_id, l.company_id) = (t, e, company)
                AND l.line_id = CASE WHEN m.row_key ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN m.row_key::uuid END
          WHERE (m.tenant_id, m.environment_id, m.company_id, m.thing) = (t, e, company, 'northstar.bank:thing.line') AND m.live AND NOT m.books
            AND (ones IS NULL OR m.row_key = ANY (ones::text[])) AND (only_record IS NULL OR m.record_id = only_record)),
      stands AS (SELECT p.paper_id, l.line_id, l.live FROM put p JOIN platform.bank_lines l
          ON (l.tenant_id, l.environment_id, l.line_id) = (t, e, p.line_id)
        UNION ALL SELECT s.paper_id, l.line_id, l.live FROM stands s JOIN platform.bank_lines l
          ON (l.tenant_id, l.environment_id, l.replaces) = (t, e, s.line_id) WHERE NOT s.live),
      -- Its file was taken back and the right one brought in: of the lines of the same day and amount that
      -- came after it was gone, the one of its number. Only where one of the two has no number do the words
      -- say it. Where several fit, none is taken for it; one that stood beside it is another purchase.
      again AS (SELECT p.paper_id, f.line_id FROM put p JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (t, e, p.line_id)
        CROSS JOIN LATERAL (SELECT CASE count(*) FILTER (WHERE n.numbered) WHEN 1 THEN (array_agg(n.line_id) FILTER (WHERE n.numbered))[1]
              WHEN 0 THEN CASE count(*) WHEN 1 THEN (array_agg(n.line_id))[1] END END AS line_id
          FROM (SELECT x.line_id, coalesce(x.bank_number = l.bank_number, false) AS numbered FROM platform.bank_lines x
              JOIN platform.bank_imports i ON (i.tenant_id, i.environment_id, i.import_id) = (x.tenant_id, x.environment_id, x.import_id)
            WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code) = (t, e, company, l.account_id, l.currency_code) AND x.live
              AND x.amount = l.amount AND x.day = l.day AND coalesce(x.bank_number = l.bank_number, lower(btrim(x.words)) = lower(btrim(l.words)))
              AND (i.recorded_at >= l.gone_at OR x.line_id = l.replaces)) n) f
        WHERE f.line_id IS NOT NULL AND l.gone_reason IN ('takenBack', 'discarded') AND NOT EXISTS (SELECT FROM stands s WHERE s.paper_id = p.paper_id AND s.live)),
      there AS MATERIALIZED (SELECT g.entity_id, r.record_id FROM (SELECT x.entity_id, array_agg(DISTINCT x.record_id) AS ids FROM put x GROUP BY 1) g
        CROSS JOIN LATERAL north_star_internal.bank_records(released, company, g.entity_id, NULL, g.ids) r)
    SELECT s.line_id, p.paper_id, p.entity_id, p.record_id, p.way, EXISTS (SELECT FROM platform.document_versions v
          WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id) = (t, e, p.entity_id, p.record_id)
            AND NOT platform.document_link_off(t, e, v.link_id))
      FROM (SELECT x.paper_id, x.line_id FROM stands x WHERE x.live UNION ALL SELECT x.paper_id, x.line_id FROM again x) s
      JOIN put p USING (paper_id) JOIN there h ON (h.entity_id, h.record_id) = (p.entity_id, p.record_id)
      WHERE ones IS NULL OR s.line_id = ANY (ones); END $$;
CREATE INDEX bank_lines_taken_back ON platform.bank_lines (tenant_id, environment_id, company_id, account_id, currency_code, day, amount)
  WHERE gone_reason IN ('takenBack', 'discarded');
-- ONE COST, ONCE. The three questions both sides of a line ask: a person who ties a paper,
-- whoever matches or books its line, and a rule.
-- Whether an entry brings something in, and not only moves money or settles what was owed.
CREATE FUNCTION north_star_internal.bank_entry_counts(company uuid, entry uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_lines j JOIN platform.ledger_accounts a
      ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (j.tenant_id, j.environment_id, j.company_id, j.account_id)
    WHERE (j.tenant_id, j.environment_id, j.company_id, j.entry_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2)
      AND a.kind_role_id NOT IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable', 'northstar.ledger:role.undeposited_funds')
      AND NOT north_star_internal.bank_has_lines($1, a.account_id))
$$;
-- Whether records of a type write an entry of their own, by the design of this release.
-- A rule that was ended posts no more (0210), so nothing of its type is awaited.
CREATE FUNCTION north_star_internal.bank_type_posts(released uuid, entity text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection($1,
        'northstar.compiler:projection-family.query-catalog')#>'{postingRules,rules}', '[]')) r WHERE r->>'sourceTypeId' = $2
        AND (r->>'retired')::boolean IS NOT TRUE)
    OR EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op
      WHERE op->>'lifecycle' = 'active' AND (op#>>'{documentPosting,header,entity}' = $2
        OR (op#>>'{openItem,issue,item,entityId}' = $2 AND op#>'{openItem,issue,item}' ? 'posting')
        OR (op#>>'{openItem,item,entityId}' = $2 AND op#>'{openItem,item}' ? 'posting')))
$$;
-- What the design of this release says of the papers of a type, read once however many there are: whether
-- they post (`posts`), and by which tables their payments are applied to them (`paid`).
CREATE FUNCTION north_star_internal.bank_paper_design(released uuid, entity text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('posts', north_star_internal.bank_type_posts($1, $2), 'paid', (SELECT coalesce(jsonb_agg(jsonb_build_object('source', o.source,
        'table', o.names->>'table', 'from', o.names#>>ARRAY['at', o.application->>'sourceRelationId'], 'to', o.names#>>ARRAY['at', o.application->>'targetRelationId'])), '[]')
    FROM (SELECT d.application, d.source, north_star_internal.open_item_credit_names(z.storage, d.application->>'entityId') AS names
      FROM (SELECT north_star_internal.ledger_release_projection($1, 'northstar.compiler:projection-family.storage-target') AS storage OFFSET 0) z
      CROSS JOIN (SELECT DISTINCT b->'application' AS application, b#>>'{source,entityId}' AS source
        FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1, 'northstar.compiler:projection-family.operation-catalog')->'operations') op
        CROSS JOIN LATERAL jsonb_path_query(op->'openItem',
          '$.** ? (exists(@.application.entityId) && exists(@.source.entityId) && exists(@.target.entityId))') b
        WHERE op ? 'openItem' AND b#>>'{target,entityId}' = $2) d OFFSET 0) o))
$$;
-- The papers that settle a paper: its payments, by the applications that stand (`paid` of the design).
CREATE FUNCTION north_star_internal.bank_paper_settled_by(paid jsonb, company uuid, record uuid) RETURNS TABLE (entity_id text, record_id uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE one jsonb; BEGIN
  FOR one IN SELECT x FROM jsonb_array_elements(paid) x LOOP
    RETURN QUERY EXECUTE format('SELECT %L::text, %I FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND legal_entity_id = $3'
        ' AND %I = $4 AND archived_at IS NULL', one->>'source', one->>'from', one->>'table', one->>'to')
      USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, record; END LOOP; END $$;
-- What a paper itself brings into the books, asked once however many lines are looked at. NULL where
-- nothing of it counts: no such type, or it was made void. Otherwise
--   booked   the number of its entry, or `will` where its type posts and nothing of it stands: it was not
--            posted yet, or it was turned back, which is how a posted record is put right and posted again
--   entries  its entries that stand, and those of its payments
--   left     what these leave on accounts of what is had or owed, with its sign: debit is above zero
-- `design` is bank_paper_design of its type.
CREATE FUNCTION north_star_internal.bank_paper_part(design jsonb, company uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  own uuid[]; paid uuid[]; gone uuid[]; last text; number text; BEGIN
  SELECT array_agg(x.entry_id), (array_agg(x.reason_code ORDER BY x.entry_number DESC))[1] INTO own, last FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id) = (t, e, company, entity, record);
  IF own IS NOT NULL THEN
    paid := ARRAY(SELECT x.entry_id FROM north_star_internal.bank_paper_settled_by(design->'paid', company, record) p JOIN platform.ledger_entries x
      ON (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id) = (t, e, company, p.entity_id, p.record_id));
    -- What takes an entry back is of its record or names the entry. The journal is read only where there is such a one.
    gone := ARRAY(SELECT n.id FROM north_star_internal.bank_undone_pairs(company) p CROSS JOIN LATERAL (VALUES (p.entry_id), (p.undo_id)) n(id)
      WHERE n.id = ANY (own || paid) AND (EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.entry_id = ANY (own || paid)
          GROUP BY x.source_type_id, x.record_id HAVING count(*) > 1)
        OR EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.reverses_entry_id = ANY (own || paid))));
    own := ARRAY(SELECT x FROM unnest(own) x WHERE x <> ALL (gone));
    paid := ARRAY(SELECT x FROM unnest(paid) x WHERE x <> ALL (gone));
    SELECT min(x.entry_number)::text INTO number FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.entry_id = ANY (own)
      AND north_star_internal.bank_entry_counts(company, x.entry_id); END IF;
  IF number IS NULL AND ((own IS NOT NULL AND (cardinality(own) > 0 OR last IS DISTINCT FROM 'postingRule.reverse')) OR NOT (design->>'posts')::boolean) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('booked', coalesce(number, 'will'), 'entries', to_jsonb(coalesce(own || paid, '{}')),
    'left', (SELECT coalesce(jsonb_agg(jsonb_build_object('account', z.account_id, 'net', z.net)), '[]') FROM (
      SELECT j.account_id, sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END) AS net FROM platform.ledger_lines j
        JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (j.tenant_id, j.environment_id, j.company_id, j.account_id)
        JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
        WHERE (j.tenant_id, j.environment_id) = (t, e) AND j.entry_id = ANY (own || paid) AND k.role_class IN ('asset', 'liability') AND k.control_subledger_id IS NULL
        GROUP BY 1 HAVING sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END) <> 0) z)); END $$;
-- The entry a line is booked by, beside what its paper brings itself (`part`, from the function
-- above): `212 214`, `212 will`; NULL where nothing counts twice. That is so where an entry of the
-- paper, or a payment of it, is itself among the entries of this line: what stands beside it there
-- is another cost, as a second paper or a tip. An entry that pays off an account on which the paper
-- was left owed settles, and is no cost; paying at least what was left, it is a payment of the paper,
-- also where it pays another one with it.
CREATE FUNCTION north_star_internal.bank_counts_twice(company uuid, line uuid, part jsonb) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH of_line AS MATERIALIZED (SELECT DISTINCT x.entry_id, x.entry_number, x.reason_code, sign(l.amount) AS way
      FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
      JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (m.tenant_id, m.environment_id, m.line_id)
      WHERE $3 IS NOT NULL AND (m.tenant_id, m.environment_id, m.company_id, m.line_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2) AND m.live),
    pays AS MATERIALIZED (SELECT o.entry_id, bool_or(abs(n.net) >= abs(w.net)) AS whole FROM of_line o
      CROSS JOIN LATERAL (SELECT j.account_id, sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END) AS net FROM platform.ledger_lines j
        WHERE (j.tenant_id, j.environment_id, j.entry_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), o.entry_id) GROUP BY 1) n
      JOIN jsonb_to_recordset($3->'left') AS w(account uuid, net numeric) ON w.account = n.account_id AND sign(w.net) = o.way AND sign(n.net) = -o.way
      GROUP BY 1)
  SELECT min(o.entry_number) || ' ' || ($3->>'booked') FROM of_line o
    WHERE o.reason_code IS DISTINCT FROM 'bank.difference' AND NOT EXISTS (SELECT FROM pays p WHERE p.entry_id = o.entry_id)
      AND north_star_internal.bank_entry_counts($1, o.entry_id)
      AND NOT EXISTS (SELECT FROM of_line y WHERE $3->'entries' ? y.entry_id::text) AND NOT EXISTS (SELECT FROM pays p WHERE p.whole)
$$;
-- A line that has a paper is not booked by something else as well. Whether it has one is asked first.
CREATE FUNCTION north_star_internal.bank_match_beside_paper() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
DECLARE released uuid; twice text; BEGIN
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id());
  -- A press may match hundreds of lines: their papers are found at once, and the design is read once for a type.
  WITH papers AS MATERIALIZED (SELECT c.company_id, p.line_id, p.entity_id, p.record_id
      FROM (SELECT m.company_id, array_agg(DISTINCT m.line_id) AS lines FROM came m WHERE m.live GROUP BY 1) c
      CROSS JOIN LATERAL north_star_internal.bank_papers(released, c.company_id, c.lines, NULL) p),
    designs AS MATERIALIZED (SELECT k.entity_id, north_star_internal.bank_paper_design(released, k.entity_id) AS design FROM (SELECT DISTINCT p.entity_id FROM papers p) k)
  SELECT north_star_internal.bank_counts_twice(p.company_id, p.line_id, north_star_internal.bank_paper_part(d.design, p.company_id, p.entity_id, p.record_id)) INTO twice
    FROM papers p JOIN designs d USING (entity_id) ORDER BY 1 NULLS LAST LIMIT 1;
  IF twice IS NOT NULL THEN RAISE EXCEPTION 'bank.countsTwice: %', twice; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER bank_match_beside_paper AFTER INSERT ON platform.bank_reconciliation_matches
  REFERENCING NEW TABLE AS came FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.bank_match_beside_paper();
-- And a paper on a line that something else booked is not posted beside it, whoever posts it and
-- whatever its type did when it was put there. No number is told: who posts may read no books.
CREATE FUNCTION north_star_internal.bank_post_beside_line() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
DECLARE released uuid; made record; x platform.ledger_entries; part jsonb; BEGIN
  -- Every entry of the books comes by here: each is read by its key, and nearly all end there.
  FOR made IN SELECT DISTINCT j.tenant_id, j.environment_id, j.entry_id FROM came j LOOP
    SELECT * INTO x FROM platform.ledger_entries y WHERE (y.tenant_id, y.environment_id, y.entry_id) = (made.tenant_id, made.environment_id, made.entry_id);
    CONTINUE WHEN x.record_id IS NULL OR NOT (EXISTS (SELECT FROM platform.bank_line_papers p WHERE (p.tenant_id, p.environment_id, p.entity_id, p.record_id)
        = (x.tenant_id, x.environment_id, x.source_type_id, x.record_id) AND p.removed_at IS NULL)
      OR EXISTS (SELECT FROM platform.row_makes m WHERE (m.tenant_id, m.environment_id, m.record_type_id, m.record_id)
        = (x.tenant_id, x.environment_id, x.source_type_id, x.record_id) AND m.live AND NOT m.books));
    SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (x.tenant_id, x.environment_id);
    part := north_star_internal.bank_paper_part(north_star_internal.bank_paper_design(released, x.source_type_id), x.company_id, x.source_type_id, x.record_id);
    -- One that turns back or makes void brings nothing in.
    IF part->'entries' ? x.entry_id::text AND EXISTS (SELECT FROM north_star_internal.bank_papers(released, x.company_id, NULL, x.record_id) p
        WHERE (p.entity_id, p.record_id) = (x.source_type_id, x.record_id)
          AND north_star_internal.bank_counts_twice(x.company_id, p.line_id, part) IS NOT NULL) THEN
      RAISE EXCEPTION 'bank.paperLineBooked'; END IF; END LOOP;
  RETURN NULL; END $$;
CREATE TRIGGER bank_post_beside_line AFTER INSERT ON platform.ledger_lines
  REFERENCING NEW TABLE AS came FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.bank_post_beside_line();

-- Whose an account is, from a day; and that taken back.
CREATE FUNCTION north_star_internal.bank_say_holder(company uuid, released uuid, args jsonb, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; h platform.bank_account_holders;
  account uuid; record uuid; day date; person uuid; made uuid; BEGIN
  -- Not by the tick: who may see lines is a setting of the books.
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.bank_reconcile', 'northstar.ledger:capability.bank') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF args->>'act' = 'unsayHolder' THEN
    IF args - ARRAY['act','holderId'] <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
    SELECT * INTO h FROM platform.bank_account_holders x WHERE (x.tenant_id, x.environment_id, x.company_id, x.holder_id)
      = (t, e, company, north_star_internal.bank_uuid(args->'holderId'));
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.holderUnavailable'; END IF;
    PERFORM north_star_internal.bank_account_lock(company, h.account_id, false);
    UPDATE platform.bank_account_holders x SET back_at = clock_timestamp(), back_principal_id = who, back_invocation_id = invocation
      WHERE (x.tenant_id, x.environment_id, x.holder_id) = (t, e, h.holder_id) AND x.back_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.holderUnavailable'; END IF;
    RETURN jsonb_build_object('fact', 'accountHolder', 'old', jsonb_build_object('holderId', h.holder_id, 'recordId', h.record_id), 'new', NULL); END IF;
  IF args - ARRAY['act','bankAccountId','entityId','recordId','relationId','personId','fromDay'] <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  account := north_star_internal.bank_uuid(args->'bankAccountId');
  day := north_star_internal.bank_civil_date(args->>'fromDay');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM north_star_internal.bank_account(company, account);
  -- Without a record: from this day nobody holds it.
  IF args ?| ARRAY['entityId','recordId','relationId','personId'] THEN
  record := north_star_internal.bank_uuid(args->'recordId');
  SELECT r.names INTO person FROM north_star_internal.bank_records(released, company, args->>'entityId', args->>'relationId', ARRAY[record]) r;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.holderUnavailable'; END IF;
  IF person IS NULL THEN RAISE EXCEPTION 'bank.holderNamesNobody'; END IF;
  -- The one whose name was read before the yes.
  IF person::text IS DISTINCT FROM args->>'personId' THEN RAISE EXCEPTION 'bank.holderUnavailable'; END IF; END IF;
  PERFORM north_star_internal.bank_account_lock(company, account, false);
  IF EXISTS (SELECT FROM platform.bank_account_holders x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.from_day)
      = (t, e, company, account, day) AND x.back_at IS NULL) THEN RAISE EXCEPTION 'bank.accountHeld'; END IF;
  INSERT INTO platform.bank_account_holders (tenant_id, environment_id, company_id, account_id, entity_id, record_id, relation_id, person_id, from_day, principal_id, invocation_id)
    VALUES (t, e, company, account, args->>'entityId', record, args->>'relationId', person, day, who, invocation) RETURNING holder_id INTO made;
  RETURN jsonb_build_object('fact', 'accountHolder', 'old', NULL, 'new', jsonb_build_object('holderId', made, 'accountId', account,
    'recordId', record, 'fromDay', args->>'fromDay')); END $$;

-- From 0433, with the two acts above.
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
      'expectedPlan','importId','reason','takes','answer','rows','entityId','recordId','relationId','fromDay','personId','holderId','noBalances']);
  -- BANK-LINES-1: a statement that comes in by itself, one that is taken back, and an
  -- account that is said to have statement lines.
  IF args ? 'act' THEN
    args := north_star_internal.bank_resolve(head.company, input->'arguments', 'lines');
    IF args->>'act' = 'bringIn' THEN did := north_star_internal.bank_bring_in(head.company, args, head.invocation);
    ELSIF args->>'act' = 'takeBack' THEN did := north_star_internal.bank_take_back(head.company, args, head.invocation);
    ELSIF args->>'act' = 'nameAccount' THEN did := north_star_internal.bank_name_account(head.company, args);
    ELSIF args->>'act' = 'answerRows' THEN did := north_star_internal.bank_rows_answer(head.company, args, head.invocation);
    ELSIF args->>'act' IN ('sayHolder', 'unsayHolder') THEN did := north_star_internal.bank_say_holder(head.company, released, args, head.invocation);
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

-- From 0426: the word that a file prints no balance.
CREATE OR REPLACE FUNCTION north_star_internal.bank_bring_in(company uuid, args jsonb, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c record; plan jsonb; made uuid; BEGIN
  IF args - ARRAY['act','bankAccountId','currency','way','fileName','fileSha256','lines','openingBalance','closingBalance','closingDay',
      'says','layout','expectedPlan','noBalances'] <> '{}'
     OR (args ? 'noBalances' AND (args->'noBalances' <> 'true'::jsonb OR args ? 'openingBalance' OR args ? 'closingBalance'))
     OR coalesce(jsonb_typeof(args->'layout'), 'object') NOT IN ('object', 'null') OR length((args->'layout')::text) > 4000 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT * INTO c FROM north_star_internal.bank_came(company, args);
  PERFORM north_star_internal.bank_account(company, c.account);
  PERFORM north_star_internal.bank_account_lock(company, c.account, false);
  IF NOT north_star_internal.bank_takes_lines(company, c.account) THEN RAISE EXCEPTION 'bank.accountTakesNoLines'; END IF;
  SELECT jsonb_agg(jsonb_build_array(p.n, p.verdict, p.line_id, p.late) ORDER BY p.n NULLS LAST, p.line_id) INTO plan
    FROM north_star_internal.bank_lines_plan(company, c.account, c.currency, c.lines, c.first, c.last, false, args->'says', NULL) p;
  -- What stands moved since the person read it, or they never read it.
  IF args->>'expectedPlan' IS DISTINCT FROM north_star_internal.bank_plan_token(company, args, plan) THEN
    RAISE EXCEPTION 'bank.linesChanged'; END IF;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(plan) p WHERE p->>1 NOT IN ('here', 'stays')) THEN RAISE EXCEPTION 'bank.nothingNew'; END IF;
  made := north_star_internal.bank_keep(company, c.account, c.currency, c.lines, c.first, c.last, false, args->'says', args, c.opening, c.closing, c.closing_day, invocation);
  IF jsonb_typeof(args->'layout') = 'object' THEN
    INSERT INTO platform.bank_statement_accounts AS s (tenant_id, environment_id, company_id, account_id, layout, principal_id)
      VALUES (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, c.account, args->'layout',
        nullif(current_setting('north_star.principal_id', true), '')::uuid)
      ON CONFLICT (tenant_id, environment_id, company_id, account_id) DO UPDATE SET layout = EXCLUDED.layout; END IF;
  RETURN (SELECT jsonb_build_object('fact', 'statementCameIn', 'old', NULL, 'new', jsonb_build_object('importId', made,
      'lines', i.lines_came, 'here', i.lines_here))
    FROM platform.bank_imports i WHERE (i.tenant_id, i.environment_id, i.import_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), made)); END $$;

-- The list "Lines and their papers": what this person may see, by the rows of bank_lines_seen.
CREATE FUNCTION north_star_internal.bank_source_papers(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, day date, words text, amount numeric, currency text, person uuid, named_other boolean, paper text, record text, papers numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); sees jsonb; BEGIN
  SELECT jsonb_agg(to_jsonb(s)) INTO sees FROM north_star_internal.bank_lines_seen(company, released, pinned_fence) s;
  IF sees IS NULL THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::date, NULL::text, NULL::numeric, NULL::text, NULL::uuid, NULL::boolean, NULL::text, NULL::text, NULL::numeric; RETURN; END IF;
  RETURN QUERY
    WITH seen AS MATERIALIZED (SELECT * FROM jsonb_to_recordset(sees) AS s(every boolean, account_id uuid, from_day date, until_day date)),
      held AS MATERIALIZED (SELECT * FROM north_star_internal.bank_holders(released, company)),
      put AS MATERIALIZED (SELECT p.line_id, count(*) AS many, bool_or(p.file) AS file,
          (array_agg(p.entity_id || ' ' || p.record_id ORDER BY p.file DESC, p.paper_id))[1] AS record FROM north_star_internal.bank_papers(released, company, NULL, NULL) p GROUP BY 1),
      -- What needs none: money between two accounts with statements, and a fee booked from its line.
      own AS MATERIALIZED (SELECT a.account_id FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
        AND north_star_internal.bank_has_lines(company, a.account_id)),
      needless AS MATERIALIZED (SELECT DISTINCT m.line_id FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x
          ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
        WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND m.live
          AND (x.reason_code IN ('bank.fee', 'bank.interest') OR NOT EXISTS (SELECT FROM platform.ledger_lines j
            WHERE (j.tenant_id, j.environment_id, j.entry_id) = (m.tenant_id, m.environment_id, m.entry_id) AND j.account_id NOT IN (SELECT o.account_id FROM own o))))
    SELECT l.line_id::text, a.account_code || ' ' || a.label, l.day, l.words, round(l.amount / 10::numeric ^ u.minor_unit, u.minor_unit),
        l.currency_code, h.person, coalesce(h.other, false), CASE WHEN p.file THEN 'there' WHEN p.many > 0 THEN 'asked'
          WHEN l.amount > 0 OR n.line_id IS NOT NULL THEN 'none' ELSE 'missing' END, p.record, coalesce(p.many, 0)::numeric
      FROM platform.bank_lines l
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN held h ON h.account_id = l.account_id AND l.day >= h.from_day AND (h.until_day IS NULL OR l.day < h.until_day)
      LEFT JOIN put p ON p.line_id = l.line_id
      LEFT JOIN needless n ON n.line_id = l.line_id
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live
        AND EXISTS (SELECT FROM seen s WHERE s.every OR (s.account_id = l.account_id AND l.day >= s.from_day AND (s.until_day IS NULL OR l.day < s.until_day))); END $$;

-- One line that this person may see, or nothing: gone, of another company and not theirs are one answer.
CREATE FUNCTION north_star_internal.bank_line_seen(company uuid, released uuid, pinned_fence bigint, line uuid) RETURNS SETOF platform.bank_lines
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.* FROM platform.bank_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.line_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1, $4) AND l.live
      AND EXISTS (SELECT FROM north_star_internal.bank_lines_seen($1, $2, $3) s
        WHERE s.every OR (s.account_id = l.account_id AND l.day >= s.from_day AND (s.until_day IS NULL OR l.day < s.until_day)))
$$;

-- What a person reads before the yes. NULL for who may not.
--   holder  whose accounts are, for who may say it
--   paper   the lines a record is on, and those nearest to what it says
--   may     only whether this person is told of any line
--   lineId  one line, whom it is held by, and what is on it. For who may match: the entries of its papers, and
--           with `entityId` whether a record of that type goes into the books, what stands against one that does,
--           and whether one was asked for already (`gone`: and was removed since)
--   did     what a form of theirs did already
--   importId  how many papers a person put on the lines of a statement, and of how many lines something was made
CREATE FUNCTION platform.bank_paper_lookup(company uuid, released uuid, pinned_fence bigint, arguments jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  sees jsonb; kind text; record uuid; one jsonb; part jsonb; every boolean; BEGIN
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF arguments ? 'holder' THEN
    IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile') THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('lines', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id::text)
          = (t, e, company, arguments->>'account') AND l.live AND l.day >= (arguments->>'from')::date
        AND l.day < coalesce((SELECT min(h.from_day) FROM platform.bank_account_holders h WHERE (h.tenant_id, h.environment_id, h.company_id, h.account_id)
          = (t, e, company, l.account_id) AND h.back_at IS NULL AND h.from_day > (arguments->>'from')::date), 'infinity')),
      'names', (SELECT r.names FROM north_star_internal.bank_records(released, company, arguments->>'entityId', arguments->>'relationId',
          ARRAY[(arguments->>'recordId')::uuid]) r),
      'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', a.account_id, 'code', a.account_code, 'label', a.label,
        -- Costs on it wait for its money where they are counted by when paid (0404).
        'waits', a.kind_role_id = 'northstar.ledger:role.accrued_liability',
        'held', (SELECT coalesce(jsonb_agg(jsonb_build_object('holderId', h.holder_id, 'entityId', h.entity_id, 'recordId', h.record_id,
            'relationId', h.relation_id, 'from', to_char(h.from_day, 'YYYY-MM-DD')) ORDER BY h.from_day), '[]') FROM platform.bank_account_holders h
          WHERE (h.tenant_id, h.environment_id, h.company_id, h.account_id) = (t, e, company, a.account_id) AND h.back_at IS NULL)) ORDER BY a.account_code), '[]')
      FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active
        AND (north_star_internal.bank_has_lines(company, a.account_id) OR a.account_id::text = arguments->>'account'))); END IF;
  -- How many papers are on the lines of a statement that is to be taken back.
  IF arguments ? 'importId' THEN
    IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('papers', (SELECT count(*) FROM north_star_internal.bank_papers(released, company, NULL, NULL) p JOIN platform.bank_lines l
        ON (l.tenant_id, l.environment_id, l.line_id) = (t, e, p.line_id) WHERE p.way = 'tied' AND l.import_id = north_star_internal.bank_uuid(arguments->'importId')),
      'made', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.import_id)
        = (t, e, company, north_star_internal.bank_uuid(arguments->'importId')) AND l.live AND north_star_internal.bank_line_made(l.line_id, false))); END IF;
  -- What this person's own form did, also where they may no longer see the line.
  IF arguments ? 'did' THEN
    RETURN (SELECT jsonb_build_object('entityId', p.entity_id, 'recordId', p.record_id, 'way', CASE WHEN p.removed_key::text = arguments->>'did' THEN 'off' ELSE 'tied' END)
      FROM platform.bank_line_papers p WHERE (p.tenant_id, p.environment_id, p.company_id) = (t, e, company)
        AND nullif(current_setting('north_star.principal_id', true), '')::uuid = CASE WHEN p.removed_key::text = arguments->>'did' THEN p.removed_by ELSE p.added_by END
        AND arguments->>'did' IN (p.added_key::text, p.removed_key::text) LIMIT 1); END IF;
  SELECT jsonb_agg(to_jsonb(s)) INTO sees FROM north_star_internal.bank_lines_seen(company, released, pinned_fence) s;
  IF sees IS NULL THEN RETURN NULL; END IF;
  IF arguments ? 'may' THEN RETURN '{}'; END IF;
  IF arguments ? 'lineId' THEN
    SELECT jsonb_build_object('lineId', l.line_id, 'day', to_char(l.day, 'YYYY-MM-DD'), 'words', l.words, 'amount', l.amount::text, 'currency', l.currency_code,
        'minorUnit', u.minor_unit, 'account', a.account_code || ' ' || a.label, 'person', (SELECT h.person FROM north_star_internal.bank_holders(released, company) h
          WHERE h.account_id = l.account_id AND l.day >= h.from_day AND (h.until_day IS NULL OR l.day < h.until_day)),
        'papers', (SELECT count(*) FROM north_star_internal.bank_papers(released, company, ARRAY[l.line_id], NULL) p))
      || CASE WHEN (sees#>>'{0,every}')::boolean THEN jsonb_build_object('entries', (SELECT coalesce(jsonb_agg(DISTINCT x.id), '[]')
          FROM (SELECT p.entity_id, p.record_id, d.design FROM north_star_internal.bank_papers(released, company, ARRAY[l.line_id], NULL) p
            CROSS JOIN LATERAL north_star_internal.bank_paper_design(released, p.entity_id) d(design)) p
          CROSS JOIN LATERAL jsonb_array_elements_text(north_star_internal.bank_paper_part(p.design, company, p.entity_id, p.record_id)->'entries') x(id))) ELSE '{}' END
      || CASE WHEN (sees#>>'{0,every}')::boolean AND arguments ? 'entityId' THEN (SELECT jsonb_build_object('posts', k.posts,
          'twice', CASE WHEN k.posts THEN north_star_internal.bank_counts_twice(company, l.line_id, '{"booked":"will","entries":[],"left":[]}') END,
          'asked', (SELECT CASE WHEN north_star_internal.row_made_back(company, m.record_type_id, m.record_id) = 'archived' THEN 'gone' ELSE 'there' END FROM platform.row_makes m
            WHERE (m.tenant_id, m.environment_id, m.company_id, m.thing, m.row_key, m.record_type_id)
              = (t, e, company, 'northstar.bank:thing.line', l.line_id::text, arguments->>'entityId') AND m.live AND NOT m.books))
        FROM (SELECT north_star_internal.bank_type_posts(released, arguments->>'entityId') AS posts) k) ELSE '{}' END INTO one
      FROM north_star_internal.bank_line_seen(company, released, pinned_fence, north_star_internal.bank_uuid(arguments->'lineId')) l
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code;
    RETURN coalesce(one, '{"refused":"bank.lineNotThere"}'); END IF;
  IF NOT arguments ? 'paper' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  kind := arguments#>>'{paper,entityId}'; record := north_star_internal.bank_uuid(arguments#>'{paper,recordId}');
  part := north_star_internal.bank_paper_part(north_star_internal.bank_paper_design(released, kind), company, kind, record);
  -- Who holds an account is told nothing of the books: that a line cannot take the paper, and no number.
  every := (sees#>>'{0,every}')::boolean;
  RETURN (WITH seen AS MATERIALIZED (SELECT * FROM jsonb_to_recordset(sees) AS s(every boolean, account_id uuid, from_day date, until_day date)),
      put AS MATERIALIZED (SELECT * FROM north_star_internal.bank_papers(released, company, NULL, NULL)),
      amounts AS MATERIALIZED (SELECT abs(x.v::numeric) AS v FROM jsonb_array_elements_text(coalesce(arguments->'amounts', '[]')) x(v)),
      days AS MATERIALIZED (SELECT x.v::date AS v FROM jsonb_array_elements_text(coalesce(arguments->'days', '[]')) x(v)),
      mine AS MATERIALIZED (SELECT l.line_id, l.day, l.words, l.amount, l.currency_code, u.minor_unit, a.account_code || ' ' || a.label AS account,
          (SELECT count(*) FROM put p WHERE p.line_id = l.line_id) AS papers,
          EXISTS (SELECT FROM put p WHERE (p.line_id, p.entity_id, p.record_id) = (l.line_id, kind, record)) AS on_it,
          EXISTS (SELECT FROM put p WHERE (p.line_id, p.entity_id, p.record_id, p.way) = (l.line_id, kind, record, 'asked')) AS asked,
          EXISTS (SELECT FROM amounts x WHERE x.v * 10::numeric ^ u.minor_unit = abs(l.amount)) AND l.currency_code = coalesce(arguments->>'currency', l.currency_code) AS alike,
          coalesce((SELECT min(abs(l.day - d.v)) FROM days d), 0) AS apart
        FROM platform.bank_lines l JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
        JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
        WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live
          AND EXISTS (SELECT FROM seen s WHERE s.every OR (s.account_id = l.account_id AND l.day >= s.from_day AND (s.until_day IS NULL OR l.day < s.until_day)))),
      told AS (SELECT m.*, row_number() OVER (ORDER BY m.alike DESC, m.apart, m.day DESC, m.line_id) AS nth FROM mine m WHERE NOT m.on_it),
      said AS (SELECT m.on_it, m.nth, jsonb_build_object('lineId', m.line_id, 'day', to_char(m.day, 'YYYY-MM-DD'), 'words', m.words, 'amount', m.amount::text,
            'currency', m.currency_code, 'minorUnit', m.minor_unit, 'account', m.account, 'papers', m.papers, 'asked', m.asked, 'alike', m.alike, 'apart', m.apart,
            'twice', CASE WHEN m.nth > 0 THEN CASE WHEN every THEN north_star_internal.bank_counts_twice(company, m.line_id, part)
              WHEN north_star_internal.bank_counts_twice(company, m.line_id, part) IS NOT NULL THEN 'no' END END) AS line
        FROM (SELECT line_id, day, words, amount, currency_code, minor_unit, account, papers, on_it, asked, alike, apart, 0::bigint AS nth FROM mine WHERE on_it
          UNION ALL SELECT line_id, day, words, amount, currency_code, minor_unit, account, papers, on_it, asked, alike, apart, nth FROM told WHERE nth <= 50) m)
    SELECT jsonb_build_object('on', coalesce(jsonb_agg(s.line) FILTER (WHERE s.on_it), '[]'), 'lines', coalesce(jsonb_agg(s.line ORDER BY s.nth) FILTER (WHERE NOT s.on_it), '[]'),
      'open', (SELECT count(*) FROM told), 'booked', CASE WHEN every THEN part->>'booked' END) FROM said s); END $$;

-- Puts a record on a line, or takes it off. One that was asked for from the line was made there, and only the
-- undo of that takes it off. `operation` is the one that changes records of
-- this type: its right is asked here, in this company, and the line as the person sees it.
CREATE FUNCTION platform.bank_paper_apply(company uuid, released uuid, pinned_fence bigint, operation text, record uuid, args jsonb, form uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; op jsonb; kind text; l platform.bank_lines; found_id uuid; found_way text; twice text; BEGIN
  IF jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - ARRAY['act','lineId'] <> '{}' OR form IS NULL
     OR coalesce(args->>'act', '') NOT IN ('tied', 'off') THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT x INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') x
    WHERE x->>'operationId' = operation AND x->>'lifecycle' = 'active' AND x#>>'{effect,kind}' = 'updateRecordEffect';
  kind := op#>>'{effect,entity,targetId}';
  IF kind IS NULL OR NOT north_star_internal.file_import_reader(op->>'permissionId', kind, company)
     OR NOT EXISTS (SELECT FROM north_star_internal.bank_records(released, company, kind, NULL, ARRAY[record])) THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT * INTO l FROM north_star_internal.bank_line_seen(company, released, pinned_fence, north_star_internal.bank_uuid(args->'lineId'));
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.lineNotThere'; END IF;
  -- The line stays while something is put on it, and two people meet at the line.
  PERFORM north_star_internal.bank_account_lock(company, l.account_id, true);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bank.paper:' || t || ':' || e || ':' || l.line_id, 0));
  SELECT p.paper_id INTO found_id FROM platform.bank_line_papers p WHERE (p.tenant_id, p.environment_id) = (t, e)
    AND (CASE args->>'act' WHEN 'off' THEN (p.removed_by, p.removed_key) = (who, form) ELSE (p.added_by, p.added_key) = (who, form) END);
  IF FOUND THEN RETURN found_id; END IF;
  IF NOT EXISTS (SELECT FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.line_id) = (t, e, l.line_id) AND x.live) THEN
    RAISE EXCEPTION 'bank.lineNotThere'; END IF;
  SELECT p.paper_id, p.way INTO found_id, found_way FROM north_star_internal.bank_papers(released, company, ARRAY[l.line_id], record) p
    WHERE (p.entity_id, p.record_id) = (kind, record) LIMIT 1;
  IF args->>'act' = 'off' THEN
    IF found_id IS NULL THEN RAISE EXCEPTION 'bank.paperNotThere'; END IF;
    IF found_way = 'asked' THEN RAISE EXCEPTION 'bank.paperAsked'; END IF;
    UPDATE platform.bank_line_papers p SET removed_at = clock_timestamp(), removed_by = who, removed_key = form
      WHERE (p.tenant_id, p.environment_id, p.paper_id) = (t, e, found_id);
    RETURN found_id; END IF;
  IF found_id IS NOT NULL THEN RAISE EXCEPTION 'bank.paperThere'; END IF;
  twice := north_star_internal.bank_counts_twice(company, l.line_id, north_star_internal.bank_paper_part(north_star_internal.bank_paper_design(released, kind), company, kind, record));
  -- The numbers of the books are for who may match, not for who holds the account.
  IF twice IS NOT NULL AND NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN RAISE EXCEPTION 'bank.paperNotNow'; END IF;
  IF twice IS NOT NULL THEN RAISE EXCEPTION 'bank.countsTwice: %', twice; END IF;
  INSERT INTO platform.bank_line_papers (tenant_id, environment_id, company_id, line_id, entity_id, record_id, added_by, added_key)
    VALUES (t, e, company, l.line_id, kind, record, who, form) RETURNING paper_id INTO found_id;
  RETURN found_id; END $$;

REVOKE ALL ON FUNCTION north_star_internal.bank_holder_rows_guard(), north_star_internal.bank_owes(uuid,uuid),
  north_star_internal.bank_records(uuid,uuid,text,text,uuid[]), north_star_internal.bank_holders(uuid,uuid),
  north_star_internal.bank_lines_seen(uuid,uuid,bigint), north_star_internal.bank_papers(uuid,uuid,uuid[],uuid),
  north_star_internal.bank_entry_counts(uuid,uuid), north_star_internal.bank_type_posts(uuid,text),
  north_star_internal.bank_paper_design(uuid,text), north_star_internal.bank_paper_settled_by(jsonb,uuid,uuid),
  north_star_internal.bank_paper_part(jsonb,uuid,text,uuid),
  north_star_internal.bank_counts_twice(uuid,uuid,jsonb), north_star_internal.bank_match_beside_paper(), north_star_internal.bank_post_beside_line(),
  north_star_internal.bank_say_holder(uuid,uuid,jsonb,uuid), north_star_internal.bank_source_papers(uuid,uuid,bigint,boolean),
  north_star_internal.bank_line_seen(uuid,uuid,bigint,uuid), platform.bank_paper_lookup(uuid,uuid,bigint,jsonb),
  platform.bank_paper_apply(uuid,uuid,bigint,text,uuid,jsonb,uuid) FROM PUBLIC;
-- On the owner's list.
GRANT EXECUTE ON FUNCTION north_star_internal.bank_source_papers(uuid,uuid,bigint,boolean) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.bank_paper_lookup(uuid,uuid,bigint,jsonb),
  platform.bank_paper_apply(uuid,uuid,bigint,text,uuid,jsonb,uuid) TO north_star_runtime;
