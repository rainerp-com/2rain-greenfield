-- SALES-TAX-T7A: supplier bills with tax (docs/execution/packets/SALES-TAX-T7A.md).
-- Provisional number. It names no record type, rate or place.
--
-- 1. The tax a supplier printed, one figure for each tax by its name, stands
--    instead of ours within a limit the company wrote down itself. The evidence
--    keeps both. Review and assessment read the stored draft by one function.
-- 2. A bill that clears what arrived may bear tax when every cent is claimed:
--    the goods keep their cost, the clearing is as without tax, the tax stands
--    on its own account. Anything not claimed is refused by the tax's name.
-- 3. A supplier's credit for goods sent back gives back the tax its bill was
--    issued with, line for line, never more, the last one exactly the rest.
-- 4. A journal line typed by hand on an account chosen for a tax names that tax
--    and says claimed back or payment.
-- No role, permission, ledger role, account kind or grant to a person is new.
--
-- Lock order: as before. An issue takes the bill's own tax row (a credit) while
-- it assesses, and the arrivals after it, as a void does.

ALTER TABLE platform.document_tax_component_totals
  ADD COLUMN computed_tax numeric CHECK (computed_tax >= 0);
COMMENT ON COLUMN platform.document_tax_component_totals.computed_tax IS
  'Our own figure where the one in tax was typed as printed by the supplier; else null.';

-- What the draft says the supplier printed; NULL when nothing was typed.
CREATE FUNCTION north_star_internal.open_item_printed_tax(binding jsonb, storage jsonb, item_id uuid, company uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE printed text; BEGIN
  IF NOT coalesce(binding->'tax' ? 'printedTaxFieldId', false) THEN RETURN NULL; END IF;
  EXECUTE format('SELECT %I::text FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    north_star_internal.bill_issue_storage_field(storage, binding#>>'{item,entityId}', binding#>>'{tax,printedTaxFieldId}'),
    north_star_internal.bill_issue_storage_table(storage, binding#>>'{item,entityId}'))
    INTO printed USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), item_id, company;
  RETURN nullif(btrim(printed, E' \t\r\n'), ''); END $$;

-- The figures of a supplier's document with the printed taxes in place of ours.
-- printed: "Name amount" for each tax, apart by a comma, a semicolon or a new
-- line. A tax that is not named keeps our figure. What is claimed follows the
-- printed figure in the share it was claimed in; a tax without a number of
-- ours stays unclaimed. Nothing is guessed: whatever cannot be read refuses.
CREATE FUNCTION north_star_internal.tax_printed_figures(figures jsonb, printed text, limit_minor integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  doc_scale integer := (figures->>'scale')::integer; part text; typed text[]; amount numeric; named text[]; tax jsonb; ours numeric; claimed numeric;
  components jsonb := '[]'; one jsonb; stated jsonb := '{}'; said jsonb := '[]'; sum_tax numeric; split text[]; at integer; BEGIN
  IF printed IS NULL OR figures IS NULL THEN RETURN figures; END IF;
  IF figures->>'direction' IS DISTINCT FROM 'input' OR limit_minor IS NULL OR limit_minor < 0 THEN
    RAISE EXCEPTION 'tax.printedUnavailable'; END IF;
  -- A tax whose own name holds a comma or a semicolon is taken out whole first,
  -- the longest name before a shorter one, and put back once the text is apart.
  SELECT array_agg(k.label ORDER BY length(k.label) DESC, k.label) INTO split FROM jsonb_array_elements(figures->'components') c
    JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, c->>'componentId') WHERE k.label ~ '[,;]';
  IF printed ~ '[\x01\x02]' THEN RAISE EXCEPTION 'tax.printedUnreadable'; END IF;
  FOR at IN 1 .. coalesce(cardinality(split), 0) LOOP
    printed := regexp_replace(printed, regexp_replace(regexp_replace(btrim(split[at]), '([^[:alnum:][:space:]])', '\\\1', 'g'), '[[:space:]]+', '[[:space:]]+', 'g'),
      E'\x01' || at || E'\x02', 'gi'); END LOOP;
  FOR part IN SELECT btrim(x, E' \t\r') FROM regexp_split_to_table(printed, E'[,;\n]') x LOOP
    CONTINUE WHEN part = '';
    typed := regexp_match(part, '^(.*[^[:space:]:=])[[:space:]:=]+([0-9]{1,15}([.][0-9]{1,6})?)$');
    IF typed IS NULL THEN RAISE EXCEPTION 'tax.printedUnreadable'; END IF;
    IF typed[1] ~ '^\x01[0-9]+\x02$' THEN typed[1] := split[btrim(typed[1], E'\x01\x02')::integer];
    ELSIF typed[1] ~ '[\x01\x02]' THEN RAISE EXCEPTION 'tax.printedUnreadable'; END IF;
    amount := typed[2]::numeric;
    IF amount <> round(amount, doc_scale) THEN RAISE EXCEPTION 'tax.printedUnreadable'; END IF;
    SELECT array_agg(k.component_id ORDER BY k.component_id) INTO named FROM jsonb_array_elements(figures->'components') c
      JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, c->>'componentId')
      WHERE lower(regexp_replace(btrim(k.label), '[[:space:]]+', ' ', 'g')) = lower(regexp_replace(typed[1], '[[:space:]]+', ' ', 'g'));
    IF named IS NULL THEN RAISE EXCEPTION 'tax.printedUnknown: %', typed[1]; END IF;
    IF cardinality(named) > 1 THEN RAISE EXCEPTION 'tax.printedAmbiguous: %', typed[1]; END IF;
    IF stated ? named[1] THEN RAISE EXCEPTION 'tax.printedTwice: %', typed[1]; END IF;
    stated := stated || jsonb_build_object(named[1], round(amount, doc_scale)::text); END LOOP;
  IF stated = '{}' THEN RETURN figures; END IF;
  FOR tax IN SELECT c || jsonb_build_object('name', k.label) FROM jsonb_array_elements(figures->'components') WITH ORDINALITY x(c, n)
      JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, c->>'componentId') ORDER BY n LOOP
    one := tax - 'name';
    IF stated ? (tax->>'componentId') THEN
      amount := (stated->>(tax->>'componentId'))::numeric; ours := (tax->>'tax')::numeric;
      IF (tax->>'unrounded')::numeric = 0 AND amount <> 0 THEN RAISE EXCEPTION 'tax.printedNotBorne: %', tax->>'name'; END IF;
      IF abs(amount - ours) * power(10::numeric, doc_scale) > limit_minor THEN
        RAISE EXCEPTION 'tax.printedOverLimit: % % % %', amount, ours, round(limit_minor * power(10::numeric, -doc_scale), doc_scale), tax->>'name'; END IF;
      SELECT CASE WHEN tax->>'registrationId' IS NULL OR (tax->>'unrounded')::numeric = 0 THEN 0
          -- Our own figure typed again moves no cent.
          WHEN amount = ours THEN (tax->>'recoverable')::numeric
          ELSE amount * sum((p->>'unrounded')::numeric * (p->>'recoverable')::numeric) / (100 * (tax->>'unrounded')::numeric) END INTO claimed
        FROM jsonb_array_elements(figures->'parts') p WHERE p->>'componentId' = tax->>'componentId';
      one := one || jsonb_build_object('tax', amount::text, 'recoverable', round(claimed, doc_scale)::text, 'computed', ours::text);
      said := said || jsonb_build_array(jsonb_build_object('name', tax->'name', 'printed', amount::text, 'computed', ours::text)); END IF;
    components := components || jsonb_build_array(one); END LOOP;
  SELECT sum((c->>'tax')::numeric) INTO sum_tax FROM jsonb_array_elements(components) c;
  RETURN figures || jsonb_build_object('components', components, 'printed', said, 'taxTotal', sum_tax::text,
    'grandTotal', ((figures->>'subtotal')::numeric + sum_tax)::text); END $$;

-- 0085's split of what is not claimed over the lines. A printed tax is split in
-- the same shares, to exactly the printed cents: whole-number division, so no
-- rounding can lose or add one.
CREATE FUNCTION north_star_internal.tax_allocate_printed(figures jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
DECLARE doc_scale integer := (figures->>'scale')::integer; factor numeric := power(10::numeric, doc_scale);
  split jsonb := north_star_internal.tax_allocate_input(figures)->'parts'; allocated jsonb; BEGIN
  IF NOT figures ? 'printed' THEN RETURN jsonb_set(figures, '{parts}', split); END IF;
  WITH weights AS (
    SELECT part, c.computed <> c.tax AS stated, c."componentId" AS component_id, (part->>'lineId')::uuid AS line_id,
      (c.tax - c.recoverable) * factor AS target,
      (part->>'unrounded')::numeric * CASE WHEN c."registrationId" IS NULL THEN 100 ELSE 100 - (part->>'recoverable')::numeric END AS weight
    FROM jsonb_array_elements(split) part JOIN jsonb_to_recordset(figures->'components')
      AS c("componentId" text, tax numeric, recoverable numeric, computed numeric, "registrationId" uuid) ON c."componentId" = part->>'componentId'
  ), shares AS (
    SELECT *, nullif(sum(weight) OVER (PARTITION BY component_id), 0) AS whole_weight FROM weights
  ), ranked AS (
    SELECT *, coalesce(div(target * weight, whole_weight), 0) AS whole, coalesce(mod(target * weight, whole_weight), 0) AS remainder FROM shares
  ), placed AS (
    SELECT *, target - sum(whole) OVER (PARTITION BY component_id) AS outstanding,
      row_number() OVER (PARTITION BY component_id ORDER BY remainder DESC, line_id) AS position FROM ranked
  )
  SELECT coalesce(jsonb_agg(CASE WHEN stated THEN part || jsonb_build_object('nonRecoverable',
      round((whole + CASE WHEN remainder > 0 AND position <= outstanding THEN 1 ELSE 0 END) / factor, doc_scale)::text) ELSE part END
      ORDER BY line_id, component_id), '[]') INTO allocated FROM placed;
  RETURN jsonb_set(figures, '{parts}', allocated); END $$;

-- The rows of one assessment, from its figures. Granted to no one.
CREATE FUNCTION north_star_internal.tax_keep_evidence(figures jsonb, entity text, record uuid, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  assessment uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.tax_require_writer();
  INSERT INTO platform.document_tax_assessments(tenant_id, environment_id, assessment_id, company_id, document_entity_id,
      record_id, invocation_id, direction, effect, currency_code, tax_point, tax_point_source, scale,
      subtotal, tax_total, grand_total, credited_assessment_id)
    VALUES (t, e, assessment, (figures->>'companyId')::uuid, entity, record, invocation, figures->>'direction', figures->>'effect',
      figures->>'currency', (figures->>'taxPoint')::date, figures->>'taxPointSource', (figures->>'scale')::integer, (figures->>'subtotal')::numeric,
      (figures->>'taxTotal')::numeric, (figures->>'grandTotal')::numeric, (figures->>'creditedAssessment')::uuid);
  INSERT INTO platform.document_tax_lines(tenant_id, environment_id, assessment_id, line_id, code_id, code_version, base, credited_line_id)
    SELECT t, e, assessment, (l->>'lineId')::uuid, (l->>'codeId')::uuid, (l->>'version')::integer, (l->>'base')::numeric, (l->>'creditedLine')::uuid
      FROM jsonb_array_elements(figures->'lines') l;
  INSERT INTO platform.document_tax_line_components(tenant_id, environment_id, assessment_id, line_id, component_id,
      rate_percent, recoverable_percent, unrounded, exemption_scope, exemption_reason, non_recoverable)
    SELECT t, e, assessment, (d->>'lineId')::uuid, d->>'componentId', (d->>'rate')::numeric,
        (d->>'recoverable')::numeric, (d->>'unrounded')::numeric, d->>'scope', d->>'reason', (d->>'nonRecoverable')::numeric
      FROM jsonb_array_elements(figures->'parts') d;
  INSERT INTO platform.document_tax_component_totals(tenant_id, environment_id, assessment_id, component_id,
      jurisdiction_id, taxable_base, exempt_base, unrounded, tax, recoverable, registration_id, computed_tax)
    SELECT t, e, assessment, c->>'componentId', c->>'jurisdictionId', (c->>'taxableBase')::numeric,
        (c->>'exemptBase')::numeric, (c->>'unrounded')::numeric, (c->>'tax')::numeric, (c->>'recoverable')::numeric,
        (c->>'registrationId')::uuid, (c->>'computed')::numeric
      FROM jsonb_array_elements(figures->'components') c;
  IF figures->>'direction' = 'input' AND EXISTS (
      SELECT FROM platform.document_tax_component_totals c
      LEFT JOIN platform.document_tax_line_components p USING (tenant_id, environment_id, assessment_id, component_id)
      WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (t, e, assessment)
      GROUP BY c.component_id, c.tax, c.recoverable
      HAVING count(p.non_recoverable) <> count(*) OR sum(p.non_recoverable) IS DISTINCT FROM c.tax - c.recoverable)
    THEN RAISE EXCEPTION 'tax.allocationMismatch'; END IF;
  RETURN north_star_internal.tax_assessment_json(t, e, assessment); END $$;

-- tax_assess_document (0085) for a supplier's document with printed taxes: the
-- same locks, the same reckoning, then the printed figures. Granted to no one.
CREATE FUNCTION north_star_internal.tax_assess_printed(company uuid, entity text, record uuid, invocation uuid,
  requested_effect text, currency text, declared_point date, document_date date,
  doc_scale integer, lines jsonb, exemptions jsonb, printed text, limit_minor integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  figures jsonb; locked_registrations uuid[]; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (company IS NOT NULL AND record IS NOT NULL AND invocation IS NOT NULL AND jsonb_typeof(lines) = 'array'
      AND entity ~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$' AND length(entity) <= 200) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  PERFORM 1 FROM platform.tax_catalog_codes c
    WHERE (c.tenant_id, c.environment_id) = (t, e)
      AND c.code IN (SELECT x->>'code' FROM jsonb_array_elements(lines) x WHERE jsonb_typeof(x) = 'object')
    ORDER BY c.code_id FOR SHARE;
  SELECT ARRAY(SELECT r.registration_id FROM platform.tax_registrations r
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)
    ORDER BY r.registration_id FOR SHARE) INTO locked_registrations;
  figures := north_star_internal.tax_compute_document(company, 'input', requested_effect, currency,
    declared_point, document_date, doc_scale, lines, exemptions);
  IF EXISTS (SELECT FROM jsonb_array_elements(figures->'components') c
      WHERE (c->>'registrationId')::uuid <> ALL(locked_registrations) AND c->>'registrationId' IS NOT NULL)
    THEN RAISE EXCEPTION 'tax.registrationChanged'; END IF;
  RETURN north_star_internal.tax_keep_evidence(north_star_internal.tax_allocate_printed(
    north_star_internal.tax_printed_figures(figures, printed, limit_minor)), entity, record, invocation); END $$;

-- The tax this very issue was assessed with, as its posting body reads it, for
-- the claim that names the entry before it is written. No tax: no components.
CREATE FUNCTION north_star_internal.open_item_assessed_tax(entity text, record uuid, company uuid, invocation uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT jsonb_build_object(
      'components', (SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', c.component_id, 'tax', c.tax::text,
          'recoverable', c.recoverable::text) ORDER BY c.component_id), '[]') FROM platform.document_tax_component_totals c
        WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id)),
      'allocations', (SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', p.line_id, 'componentId', p.component_id,
          'nonRecoverable', p.non_recoverable::text)), '[]') FROM platform.document_tax_line_components p
        WHERE (p.tenant_id, p.environment_id, p.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id)))
    FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id, a.company_id, a.invocation_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2, $3, $4)), '{"components":[]}') $$;

-- The bill whose goods a supplier's credit takes back, and for each credit line
-- the bill line those goods were billed on. A credit gives back the tax of one
-- bill; without tax on any of them it stays as free as it was. Lines that wait
-- for nothing are refused in words by the plan: no bill is named for them here.
CREATE FUNCTION north_star_internal.supplier_credit_tax_lines(item jsonb, storage jsonb, item_id uuid, company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  goods jsonb; bills jsonb; lines jsonb; BEGIN
  goods := coalesce(north_star_internal.open_item_post_facts(jsonb_build_object('item', item), storage, item_id, company)#>'{returnedGoods,lines}', '[]');
  IF goods = '[]' OR EXISTS (SELECT FROM jsonb_array_elements(goods) g WHERE g->>'billId' IS NULL OR g->>'credited' IS NULL) THEN
    RETURN jsonb_build_object('entity', NULL, 'invoice', NULL, 'lines', '[]'::jsonb); END IF;
  SELECT jsonb_agg(b ORDER BY b.taxed DESC, b.record) INTO bills FROM (SELECT DISTINCT g->>'billEntity' AS entity, g->>'billId' AS record,
      north_star_internal.tax_live_assessment(company, g->>'billEntity', (g->>'billId')::uuid) IS NOT NULL AS taxed FROM jsonb_array_elements(goods) g) b;
  IF jsonb_array_length(bills) > 1 AND (bills#>>'{0,taxed}')::boolean THEN RAISE EXCEPTION 'supplierCredit.taxTwoBills'; END IF;
  SELECT jsonb_agg(jsonb_build_object('lineId', g->>'lineId', 'creditedLine', billed.line, 'base', g->>'credited') ORDER BY g->>'lineId') INTO lines
    FROM jsonb_array_elements(goods) g CROSS JOIN LATERAL (SELECT min(s.bill_line_id::text)::uuid AS line
      FROM platform.stock_return_credits_due d JOIN platform.bill_clearing_settlements s
        ON (s.tenant_id, s.environment_id, s.company_id, s.claim_id, s.movement_id) = (t, e, company, d.bill_claim_id, d.receipt_movement_id)
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.movement_id) = (t, e, company, (g->>'movementId')::uuid)) billed;
  -- One arrival billed on two lines of different tax: which of them came back
  -- cannot be told, so it is asked and never guessed.
  IF EXISTS (SELECT FROM jsonb_array_elements(goods) g JOIN platform.stock_return_credits_due d
        ON (d.tenant_id, d.environment_id, d.company_id, d.movement_id) = (t, e, company, (g->>'movementId')::uuid)
      JOIN platform.bill_clearing_settlements s
        ON (s.tenant_id, s.environment_id, s.company_id, s.claim_id, s.movement_id) = (t, e, company, d.bill_claim_id, d.receipt_movement_id)
      JOIN platform.document_tax_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (t, e, s.bill_line_id)
        AND l.assessment_id = north_star_internal.tax_live_assessment(company, g->>'billEntity', (g->>'billId')::uuid)
      GROUP BY g->>'lineId' HAVING count(DISTINCT (l.code_id, l.code_version, (SELECT coalesce(jsonb_agg(p.component_id ORDER BY p.component_id), '[]')
        FROM platform.document_tax_line_components p WHERE (p.tenant_id, p.environment_id, p.assessment_id, p.line_id) =
          (t, e, l.assessment_id, l.line_id) AND p.exemption_scope IS NOT NULL))) > 1) THEN RAISE EXCEPTION 'supplierCredit.taxLinesDiffer'; END IF;
  RETURN jsonb_build_object('entity', bills#>>'{0,entity}', 'invoice', bills#>>'{0,record}', 'lines', lines); END $$;

-- What a hand line on a tax's account is for. The tax itself is the line's
-- qualifier, as on every other line of that account; a reversal mirrors the
-- qualifier and means what the entry it reverses meant.
CREATE TABLE platform.ledger_hand_tax_lines (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  entry_id uuid NOT NULL, line_number integer NOT NULL,
  component_id text NOT NULL,
  tax_use text NOT NULL CHECK (tax_use IN ('claimedBack', 'payment')),
  PRIMARY KEY (tenant_id, environment_id, entry_id, line_number),
  FOREIGN KEY (tenant_id, environment_id, entry_id, line_number)
    REFERENCES platform.ledger_lines (tenant_id, environment_id, entry_id, line_number),
  FOREIGN KEY (tenant_id, environment_id, component_id)
    REFERENCES platform.tax_components (tenant_id, environment_id, component_id)
);
CREATE TRIGGER ledger_hand_tax_lines_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.ledger_hand_tax_lines FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

CREATE FUNCTION north_star_internal.ledger_hand_tax_line_agrees() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.line_number, l.qualifier)
      = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entry_id, NEW.line_number, NEW.component_id)) THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER ledger_hand_tax_lines_agree BEFORE INSERT ON platform.ledger_hand_tax_lines
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_hand_tax_line_agrees();

-- The taxes an account is about: those it is chosen for, those it was ever
-- chosen for, and those already booked on it. An account that was a tax's and
-- still holds its money is never an ordinary one.
CREATE FUNCTION north_star_internal.ledger_account_taxes(company uuid, account uuid) RETURNS SETOF text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e)
  SELECT b.qualifier FROM scope, platform.ledger_account_bindings b WHERE (b.tenant_id, b.environment_id, b.company_id, b.account_id) = (t, e, $1, $2)
    AND b.qualifier IS NOT NULL AND b.role_id IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable')
  UNION SELECT r.qualifier FROM scope, platform.ledger_account_map_receipts r WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, $1)
    AND $2 IN (r.account_id, r.prior_account_id) AND r.qualifier IS NOT NULL
    AND r.role_id IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable')
  UNION SELECT l.qualifier FROM scope, platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id) = (t, e, $1, $2)
    AND l.qualifier IS NOT NULL AND l.role_id IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable') $$;

-- One typed line: NULL when its account is no tax's and the line names none.
CREATE FUNCTION north_star_internal.ledger_hand_tax(company uuid, account uuid, fields jsonb, line jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  typed text := nullif(regexp_replace(btrim(line->>'taxName'), '[[:space:]]+', ' ', 'g'), ''); found record; hand_use text; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.ledger_account_taxes(company, account)) THEN
    IF typed IS NOT NULL OR line->>'taxUse' IS NOT NULL THEN RAISE EXCEPTION 'ledger.handTaxElsewhere: %', line->>'account'; END IF;
    RETURN NULL; END IF;
  IF fields IS NULL THEN RAISE EXCEPTION 'ledger.handTaxNoPlace: %', line->>'account'; END IF;
  hand_use := CASE line->>'taxUse' WHEN fields->>'claimedBackOptionId' THEN 'claimedBack' WHEN fields->>'paymentOptionId' THEN 'payment' END;
  IF typed IS NULL OR hand_use IS NULL THEN RAISE EXCEPTION 'ledger.handTaxMissing: %', line->>'account'; END IF;
  SELECT count(*) AS n, min(k.component_id) AS id, min(k.label) AS name INTO found FROM platform.tax_components k
    WHERE (k.tenant_id, k.environment_id) = (t, e) AND lower(regexp_replace(btrim(k.label), '[[:space:]]+', ' ', 'g')) = lower(typed)
      AND k.component_id IN (SELECT north_star_internal.ledger_account_taxes(company, account));
  IF found.n = 0 THEN RAISE EXCEPTION 'ledger.handTaxUnknown: %', line->>'account'; END IF;
  IF found.n > 1 THEN RAISE EXCEPTION 'ledger.handTaxAmbiguous: %', line->>'account'; END IF;
  RETURN jsonb_build_object('qualifier', found.id, 'taxUse', hand_use, 'name', found.name); END $$;

-- 0297's own text; a supplier's credit for goods sent back finds the bill and
-- the bill lines of those goods itself.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_credit_tax_lines(item jsonb, storage jsonb, item_id uuid, company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  head jsonb; line jsonb; invoice uuid; lines jsonb; BEGIN
  IF item ? 'returned' THEN RETURN north_star_internal.supplier_credit_tax_lines(item, storage, item_id, company); END IF;
  head := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  line := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  EXECUTE format('SELECT %I FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    head#>>ARRAY['at', item#>>'{credits,invoiceRelationId}'], head->>'table') INTO invoice USING t, e, item_id, company;
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''lineId'',l.record_id,''creditedLine'',l.%I,''base'',l.%I::text)
      ORDER BY l.record_id),''[]'') FROM north_star_module.%I l
    WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.archived_at IS NULL',
    line#>>ARRAY['at', item#>>'{credits,lineRelationId}'], line#>>ARRAY['at', item#>>'{lines,amountFieldId}'],
    line->>'table', line#>>ARRAY['at', item#>>'{lines,relationId}']) INTO lines USING t, e, company, item_id;
  RETURN jsonb_build_object('invoice', invoice, 'lines', lines); END $$;

-- 0297's reckoning of a credit; `own_direction` 'input' is a supplier's credit
-- for goods sent back: the same rule on the bill's evidence, all of it claimed.
DROP FUNCTION north_star_internal.tax_compute_credit(uuid,text,uuid,uuid,text,date,integer,jsonb);
CREATE OR REPLACE FUNCTION north_star_internal.tax_compute_credit(company uuid, credited_entity text, credited uuid, own uuid,
  currency text, document_date date, doc_scale integer, lines jsonb, own_direction text DEFAULT 'output')
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice platform.document_tax_assessments; line_rows jsonb := '[]'; parts jsonb := '[]'; totals jsonb := '[]';
  sub numeric; tax_sum numeric; over text; BEGIN
  IF (t IS NOT NULL AND e IS NOT NULL AND company IS NOT NULL AND credited IS NOT NULL AND own IS NOT NULL
      AND own_direction IN ('output', 'input') AND currency ~ '^[A-Z]{3}$' AND doc_scale BETWEEN 0 AND 6 AND document_date IS NOT NULL AND isfinite(document_date)
      AND jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) BETWEEN 1 AND 500) IS NOT TRUE
     OR EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE (l->>'base' ~ '^[0-9]{1,30}(\.[0-9]{1,18})?$' AND l->>'creditedLine' IS NOT NULL) IS NOT TRUE) THEN
    RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE (l->>'base')::numeric <> round((l->>'base')::numeric, doc_scale)) THEN
    RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  SELECT sum((l->>'base')::numeric) INTO sub FROM jsonb_array_elements(lines) l;
  SELECT a.* INTO invoice FROM platform.document_tax_assessments a WHERE (a.tenant_id, a.environment_id, a.assessment_id)
    = (t, e, north_star_internal.tax_live_assessment(company, credited_entity, credited));
  IF invoice.assessment_id IS NOT NULL THEN
    IF (invoice.currency_code, invoice.scale, invoice.direction, invoice.effect) IS DISTINCT FROM (currency, doc_scale, own_direction, 'charge'::text)
       OR EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE NOT EXISTS (SELECT FROM platform.document_tax_lines d
          WHERE (d.tenant_id, d.environment_id, d.assessment_id, d.line_id) = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid))) THEN
      RAISE EXCEPTION 'tax.creditedDocumentUnavailable'; END IF;
    SELECT jsonb_agg(jsonb_build_object('lineId', l->>'lineId', 'creditedLine', d.line_id, 'codeId', d.code_id, 'code', c.code,
        'version', d.code_version, 'base', l->>'base') ORDER BY l->>'lineId') INTO line_rows
      FROM jsonb_array_elements(lines) l
      JOIN platform.document_tax_lines d ON (d.tenant_id, d.environment_id, d.assessment_id, d.line_id)
        = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid)
      JOIN platform.tax_catalog_codes c ON (c.tenant_id, c.environment_id, c.code_id) = (t, e, d.code_id);
    SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', l->>'lineId', 'componentId', p.component_id,
        'rate', p.rate_percent::text, 'recoverable', p.recoverable_percent::text, 'base', l->>'base',
        'scope', p.exemption_scope, 'reason', p.exemption_reason,
        'nonRecoverable', CASE own_direction WHEN 'input' THEN round(0::numeric, doc_scale)::text END,
        'unrounded', (CASE WHEN p.exemption_scope IS NULL THEN (l->>'base')::numeric * p.rate_percent * 0.01 ELSE 0 END)::text)
        ORDER BY l->>'lineId', p.component_id), '[]') INTO parts
      FROM jsonb_array_elements(line_rows) l
      JOIN platform.document_tax_line_components p ON (p.tenant_id, p.environment_id, p.assessment_id, p.line_id)
        = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid);
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', g.component_id, 'jurisdictionId', k.jurisdiction_id,
        'taxableBase', g.taxable::text, 'exemptBase', g.exempt::text, 'unrounded', g.unrounded::text,
        'tax', given.tax::text, 'recoverable', (CASE own_direction WHEN 'input' THEN given.tax ELSE round(0::numeric, doc_scale) END)::text,
        'registrationId', k.registration_id,
        'left', (k.tax - before.tax)::text) || CASE own_direction WHEN 'output' THEN '{}'::jsonb ELSE jsonb_build_object(
          'claimed', k.tax = k.recoverable, 'overBill', before.unrounded + g.unrounded > k.unrounded) END ORDER BY g.component_id), '[]') INTO totals
      FROM (SELECT d->>'componentId' AS component_id,
          coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NULL), 0) AS taxable,
          coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NOT NULL), 0) AS exempt,
          sum((d->>'unrounded')::numeric) AS unrounded
        FROM jsonb_array_elements(parts) d GROUP BY 1) g
      JOIN platform.document_tax_component_totals k ON (k.tenant_id, k.environment_id, k.assessment_id, k.component_id)
        = (t, e, invoice.assessment_id, g.component_id)
      -- What the credits that stand gave back of this tax: before the rounding, and in cents.
      CROSS JOIN LATERAL (SELECT coalesce(sum(b.unrounded), 0) AS unrounded, coalesce(sum(b.tax), 0) AS tax
        FROM platform.document_tax_component_totals b JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
        WHERE (a.tenant_id, a.environment_id, a.credited_assessment_id, b.component_id) = (t, e, invoice.assessment_id, g.component_id)
          AND a.record_id <> own AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
            WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id))) before
      -- A supplier's credit that takes back the last of what was taxed takes
      -- exactly the rest, so a figure the bill printed goes back to the cent.
      CROSS JOIN LATERAL (SELECT CASE
          WHEN own_direction = 'input' AND before.unrounded + g.unrounded >= k.unrounded THEN k.tax - before.tax
          WHEN own_direction = 'input' AND round(before.unrounded + g.unrounded, doc_scale) > k.tax THEN k.tax - before.tax
          ELSE greatest(round(before.unrounded + g.unrounded, doc_scale) - before.tax, round(0::numeric, doc_scale)) END AS tax) given;
    SELECT CASE WHEN (c->>'claimed')::boolean THEN 'taxOverBill: ' ELSE 'taxNotClaimed: ' END || n.label INTO over FROM jsonb_array_elements(totals) c
      JOIN platform.tax_components n ON (n.tenant_id, n.environment_id, n.component_id) = (t, e, c->>'componentId')
      WHERE NOT (c->>'claimed')::boolean OR (c->>'overBill')::boolean ORDER BY n.label LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'supplierCredit.%', over; END IF; END IF;
  SELECT coalesce(sum((c->>'tax')::numeric), 0) INTO tax_sum FROM jsonb_array_elements(totals) c;
  RETURN jsonb_build_object('companyId', company, 'direction', own_direction, 'effect', 'credit', 'currency', currency,
    'taxPoint', coalesce(invoice.tax_point, document_date)::text,
    'taxPointSource', CASE WHEN invoice.assessment_id IS NULL THEN 'documentDate' ELSE 'creditedDocument' END,
    'creditedAssessment', invoice.assessment_id, 'scale', doc_scale,
    'subtotal', sub::text, 'taxTotal', tax_sum::text, 'grandTotal', (sub + tax_sum)::text,
    'lines', line_rows, 'parts', parts, 'components', totals); END $$;

-- 0297's own text, its rows written by the one function above.
DROP FUNCTION north_star_internal.tax_assess_credit(uuid,text,uuid,uuid,text,uuid,text,date,integer,jsonb);
CREATE OR REPLACE FUNCTION north_star_internal.tax_assess_credit(company uuid, entity text, record uuid, invocation uuid,
  credited_entity text, credited uuid, currency text, document_date date, doc_scale integer, lines jsonb, own_direction text DEFAULT 'output')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  figures jsonb; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (record IS NOT NULL AND invocation IS NOT NULL
      AND entity ~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$' AND length(entity) <= 200) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  PERFORM 1 FROM platform.document_tax_assessments a WHERE (a.tenant_id, a.environment_id, a.assessment_id)
    = (t, e, north_star_internal.tax_live_assessment(company, credited_entity, credited)) FOR UPDATE;
  figures := north_star_internal.tax_compute_credit(company, credited_entity, credited, record, currency, document_date, doc_scale, lines, own_direction);
  RETURN north_star_internal.tax_keep_evidence(figures, entity, record, invocation); END $$;

-- 0297's preview, with the tax a supplier printed.
CREATE OR REPLACE FUNCTION platform.open_item_post_preview(released uuid, operation text, item_id uuid, company uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; facts jsonb; assessment jsonb; exemptions jsonb; tax jsonb; minor smallint; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := CASE WHEN op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' THEN op#>'{openItem,issue}'
    ELSE op->'openItem' END; tax := binding->'tax';
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'),item_id,company);
  -- First use provisions the period and map together; an existing period never repairs a missing map.
  IF NOT EXISTS (SELECT FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company)) THEN
    PERFORM north_star_internal.ledger_provision_company(company); END IF;
  IF tax ? 'fromInvoice' THEN
    SELECT north_star_internal.tax_compute_credit(company,coalesce(c->>'entity',binding#>>'{item,credits,invoice,entityId}'),(c->>'invoice')::uuid,item_id,
      facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),(binding#>>'{item,scale}')::int,c->'lines',tax->>'direction') INTO assessment
      FROM (SELECT north_star_internal.open_item_credit_tax_lines(binding->'item',north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.storage-target'),item_id,company) AS c) stored
      -- A credit without an invoice, a date or a line is refused in words by the plan.
      WHERE c->>'invoice' IS NOT NULL AND facts->>'day' IS NOT NULL AND jsonb_array_length(c->'lines')>0;
    IF binding#>>'{item,direction}'='payable' THEN facts := facts || jsonb_build_object('allocations',coalesce(assessment->'parts','[]')); END IF;
  ELSIF tax IS NOT NULL THEN
    SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
    IF (binding#>>'{item,scale}')::int <> minor THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',component,'scope','line','lineId',l->>'lineId','reason',l->>'reason')),'[]')
      INTO exemptions FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
      regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component<>'';
    SELECT north_star_internal.tax_compute_document(company,tax->>'direction',tax->>'effect',facts->>'currency',(facts->>'taxPoint')::date,
      (facts->>'day')::date,(binding#>>'{item,scale}')::int,
      (SELECT jsonb_agg(jsonb_build_object('lineId',l->>'lineId','code',l->>'code','base',l->>'base')) FROM jsonb_array_elements(facts->'lines') l),
      exemptions) INTO assessment;
    IF binding#>>'{item,direction}'='payable' THEN
      assessment := north_star_internal.tax_printed_figures(assessment,north_star_internal.open_item_printed_tax(binding,
        north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),item_id,company),
        (tax->>'printedTaxLimitMinor')::int);
      facts := facts || jsonb_build_object('allocations',north_star_internal.tax_allocate_printed(assessment)->'parts'); END IF; END IF;
  RETURN north_star_internal.open_item_post_plan(binding,company,item_id,facts,coalesce(assessment->'components','[]'))
    -- What a person reads beside the entry: each printed figure and ours.
    || CASE WHEN assessment ? 'printed' THEN jsonb_build_object('printedTax',assessment->'printed') ELSE '{}'::jsonb END; END $$;

-- 0297's assessment of a confirmed issue, with the tax a supplier printed.
CREATE OR REPLACE FUNCTION platform.open_item_assess_tax(grant_key uuid, company uuid, entity text, record uuid, requested_direction text, requested_effect text, currency text, declared_point date, document_date date, doc_scale integer, lines jsonb, exemptions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; binding jsonb; credit jsonb; storage jsonb; printed text; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_issue'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN
    RAISE EXCEPTION 'openItem.taxUnbound'; END IF;
  binding := north_star_internal.open_item_post_binding(g.release_id,g.operation_id,g.capability_id);
  IF binding->>'bindingVersion'='openItem.issue/v2'
     AND NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code=currency AND c.minor_unit=doc_scale) THEN
    RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
  -- What a credit takes back is read here from the stored lines, never taken
  -- from the caller.
  IF binding->'tax' ? 'fromInvoice' THEN
    credit := north_star_internal.open_item_credit_tax_lines(binding->'item',north_star_internal.ledger_release_projection(g.release_id,
      'northstar.compiler:projection-family.storage-target'),record,company);
    RETURN north_star_internal.tax_assess_credit(company, entity, record, g.invocation_id, coalesce(credit->>'entity', binding#>>'{item,credits,invoice,entityId}'),
      (credit->>'invoice')::uuid, currency, document_date, doc_scale, credit->'lines', binding#>>'{tax,direction}'); END IF;
  -- So is what the supplier printed: from the draft, never from the caller.
  IF binding->'tax' ? 'printedTaxFieldId' THEN
    storage := north_star_internal.ledger_release_projection(g.release_id,'northstar.compiler:projection-family.storage-target');
    printed := north_star_internal.open_item_printed_tax(binding,storage,record,company);
    IF printed IS NOT NULL THEN
      RETURN north_star_internal.tax_assess_printed(company, entity, record, g.invocation_id, requested_effect, currency,
        declared_point, document_date, doc_scale, lines, exemptions, printed, (binding#>>'{tax,printedTaxLimitMinor}')::int); END IF; END IF;
  RETURN north_star_internal.tax_assess_document(company, entity, record, g.invocation_id, requested_direction,
    requested_effect, currency, declared_point, document_date, doc_scale, lines, exemptions); END $$;

-- 0297's posting body; a supplier's credit is checked against the bill's
-- evidence as a customer's credit is against the invoice's.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; tax jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; assessment platform.document_tax_assessments; components jsonb := '[]'; subtotal numeric; tax_sum numeric := 0;
  plan jsonb; entry uuid; credit jsonb; again jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
      OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
      OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id);
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' THEN
    PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    RETURN; END IF;
  IF g.capability_id <> 'northstar.openitem:capability.open_item_issue' THEN RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  item := binding->'item'; tax := binding->'tax';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  IF (facts->>'currentWrite')::boolean IS DISTINCT FROM true
      OR (facts->>'revision')::bigint IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1
      OR facts->>'state' IS DISTINCT FROM (CASE WHEN (facts->>'total')::numeric=0 THEN item#>>'{states,settled}' ELSE item#>>'{states,open}' END)
      THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  IF NOT EXISTS (SELECT FROM platform.open_item_issued_numbers n WHERE
      (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id,n.sequence_id)=(t,e,company,item_id,g.invocation_id,item#>>'{number,sequenceId}')) THEN
    RAISE EXCEPTION 'openItemPost.unboundNumber'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  PERFORM FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company) FOR SHARE;
  PERFORM FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id,s.environment_id,s.item_id)=(t,e,open_item_post.item_id)
      AND s.released_at IS NULL AND (s.earned_through IS NULL OR s.earned_through > north_star_internal.ledger_civil_date(facts->>'day'))) THEN
    RAISE EXCEPTION 'openItemPost.unearnedSuppliedLine'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  IF tax IS NOT NULL THEN
    SELECT a.* INTO assessment FROM platform.document_tax_assessments a WHERE
      (a.tenant_id,a.environment_id,a.document_entity_id,a.record_id,a.invocation_id,a.company_id)=(t,e,item->>'entityId',item_id,g.invocation_id,company)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,a.assessment_id));
    IF NOT FOUND OR (assessment.currency_code,assessment.scale,assessment.direction,assessment.effect,assessment.subtotal,
          CASE WHEN tax ? 'fromInvoice' THEN NULL ELSE assessment.tax_point END)
        IS DISTINCT FROM (facts->>'currency',(item->>'scale')::int,CASE item->>'direction' WHEN 'payable' THEN 'input' ELSE 'output' END,tax->>'effect',subtotal,
          CASE WHEN tax ? 'fromInvoice' THEN NULL ELSE north_star_internal.ledger_civil_date(coalesce(facts->>'taxPoint',facts->>'day')) END)
        OR NOT tax ? 'fromInvoice' AND assessment.tax_point_source IS DISTINCT FROM (CASE WHEN facts->>'taxPoint' IS NULL THEN 'documentDate' ELSE 'declared' END)
        THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF tax ? 'fromInvoice' THEN
      -- The evidence is that of the invoice this credit names, line for line,
      -- and says what the same reckoning says now.
      credit := north_star_internal.open_item_credit_tax_lines(item,storage,item_id,company);
      again := north_star_internal.tax_compute_credit(company,coalesce(credit->>'entity',item#>>'{credits,invoice,entityId}'),(credit->>'invoice')::uuid,item_id,
        facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),(item->>'scale')::int,credit->'lines',tax->>'direction')->'components';
      IF assessment.credited_assessment_id IS DISTINCT FROM north_star_internal.tax_live_assessment(company,coalesce(credit->>'entity',item#>>'{credits,invoice,entityId}'),(credit->>'invoice')::uuid)
         OR (assessment.credited_assessment_id IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(credit->'lines') l FULL JOIN
          (SELECT * FROM platform.document_tax_lines d WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) d
            ON d.line_id=(l->>'lineId')::uuid
          WHERE (d.credited_line_id,d.base) IS DISTINCT FROM ((l->>'creditedLine')::uuid,(l->>'base')::numeric)))
         OR (SELECT coalesce(jsonb_object_agg(c->>'componentId',trim_scale((c->>'tax')::numeric)),'{}') FROM jsonb_array_elements(again) c)
           IS DISTINCT FROM (SELECT coalesce(jsonb_object_agg(c.component_id,trim_scale(c.tax)),'{}') FROM platform.document_tax_component_totals c
            WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id)) THEN
        RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    ELSIF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l FULL JOIN
        (SELECT d.line_id,d.base,c.code FROM platform.document_tax_lines d JOIN platform.tax_catalog_codes c USING (tenant_id,environment_id,code_id)
          WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) assessed
        ON assessed.line_id=(l->>'lineId')::uuid
        WHERE assessed.line_id IS NULL OR l IS NULL OR assessed.base IS DISTINCT FROM (l->>'base')::numeric
          OR assessed.code IS DISTINCT FROM l->>'code') THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF NOT tax ? 'fromInvoice' AND EXISTS (SELECT FROM
        (SELECT (l->>'lineId')::uuid AS line_id, component AS component_id, l->>'reason' AS reason
          FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
            regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component <> '') stored
        FULL JOIN (SELECT c.line_id,c.component_id,c.exemption_scope,c.exemption_reason FROM platform.document_tax_line_components c
          WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id) AND c.exemption_scope IS NOT NULL) assessed
          USING (line_id,component_id)
        WHERE (stored.line_id,'line'::text,stored.reason) IS DISTINCT FROM (assessed.line_id,assessed.exemption_scope,assessed.exemption_reason)) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF assessment.direction='input' THEN
      -- Enumerate the frozen code version's components so even a missing zero-cost row refuses.
      SELECT facts || jsonb_build_object('allocations',coalesce(jsonb_agg(jsonb_build_object('lineId',d.line_id,
          'componentId',k.component_id,'nonRecoverable',p.non_recoverable::text)), '[]'))
        INTO facts FROM platform.document_tax_lines d JOIN platform.tax_catalog_version_components k
          ON (k.tenant_id,k.environment_id,k.code_id,k.version)=(d.tenant_id,d.environment_id,d.code_id,d.code_version)
        LEFT JOIN platform.document_tax_line_components p
          ON (p.tenant_id,p.environment_id,p.assessment_id,p.line_id,p.component_id)=(d.tenant_id,d.environment_id,d.assessment_id,d.line_id,k.component_id)
        WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id); END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',c.component_id,'tax',c.tax::text,'recoverable',c.recoverable::text) ORDER BY c.component_id),'[]'),
      coalesce(sum(c.tax),0) INTO components,tax_sum FROM platform.document_tax_component_totals c
      WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id);
    IF (tax_sum,tax_sum,subtotal+tax_sum) IS DISTINCT FROM (assessment.tax_total,(facts->>'taxTotal')::numeric,assessment.grand_total) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  IF subtotal IS NULL OR (subtotal,subtotal+tax_sum) IS DISTINCT FROM ((facts->>'subtotal')::numeric,(facts->>'total')::numeric) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts,components);
  -- The plan keeps each line within what was billed, so this can not happen; it
  -- is asked all the same, because a cent too much would be paid out.
  IF EXISTS (SELECT FROM jsonb_array_elements(again) c WHERE (c->>'tax')::numeric > (c->>'left')::numeric) THEN
    RAISE EXCEPTION 'tax.creditOverDocument'; END IF;
  IF g.input#>>'{arguments,postingDigest}' IS DISTINCT FROM plan->>'postingDigest' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  IF plan->>'disposition'='posted' THEN
    entry := north_star_internal.ledger_write_entry(released,company,'posting',jsonb_build_object('civil',facts->>'day'),facts->>'currency',plan->'legs',
      jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
        'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
        'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key),NULL); END IF;
  INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,entry,facts->>'currency',nullif(plan->>'disposition','posted')); END $$;

-- 0181's comparison, on the amounts before tax: a bill with tax takes the same
-- way. Whether its tax may stand apart is asked by the plan below.
CREATE OR REPLACE FUNCTION north_star_internal.bill_issue_exact_review(
  binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=binding#>'{item,posting,counterRole,stockLines}';
  child jsonb; receipt_type text; quantity_column text; parent_column text; terms jsonb;
  supplier text; matched jsonb; hit jsonb; saved_line jsonb; posted jsonb;
  quantities jsonb; cur text:=facts->>'currency'; scale smallint;
  saved jsonb; claims jsonb:='[]'; grp record; share record; BEGIN
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR binding#>>'{item,direction}' IS DISTINCT FROM 'payable'
     OR binding#>>'{item,side}' IS DISTINCT FROM 'debit'
     OR stock IS NULL
     OR NOT EXISTS (SELECT FROM platform.stock_accounting_companies s
       WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company))
     OR jsonb_typeof(facts->'lines') IS DISTINCT FROM 'array' OR facts->'lines'='[]'::jsonb
     -- Every line is a receipt-linked stock line: no charge, no mixed line.
     OR EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
       WHERE l->>'lineId' IS NULL OR l->>'receipt' IS NULL OR l->>'item' IS NULL
          OR NOT north_star_internal.open_item_stock_line(company,l)) THEN
    RETURN jsonb_build_object('refused','billClaim.notStockRoute'); END IF;
  terms:=north_star_internal.bill_issue_exact_terms(binding,storage);
  IF terms IS NULL THEN RETURN jsonb_build_object('refused','billClaim.matchUndeclared'); END IF;

  -- The receipt comparison, read from the saved records: each receipt line's
  -- one live origin is the order line the bill line names, on an order from
  -- the bill's supplier, for the same item, in the same unit.
  EXECUTE format('SELECT %I::text FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    terms->>'billParty',terms->>'billTable') INTO supplier USING t,e,item_id,company;
  EXECUTE format('SELECT jsonb_agg(jsonb_build_object(''id'',l->>''lineId'',''item'',l->>''item'',
      ''receipt'',l->>''receipt'',''origins'',coalesce(a.n,0),''orderId'',a.parent,''orderLineId'',a.line,
      ''billOrder'',bl.%2$I::text,''billUnit'',bl.%3$I::text,
      ''receiptOrigin'',rl.%6$I::text,''receiptItem'',rl.%7$I::text,''receiptUnit'',rl.%8$I::text,
      ''orderLineParent'',ol.%10$I::text,''orderItem'',ol.%11$I::text,''orderUnit'',ol.%12$I::text,
      ''orderSupplier'',o.%14$I::text,''receiptHeader'',a.header,''billPrice'',bl.%15$I::text,
      ''orderCurrency'',o.%16$I::text) ORDER BY l->>''lineId'')
    FROM jsonb_array_elements($4) l
    LEFT JOIN north_star_module.%1$I bl
      ON (bl.tenant_id,bl.environment_id,bl.record_id,bl.legal_entity_id,bl.%4$I)=($1,$2,(l->>''lineId'')::uuid,$3,$5)
        AND bl.archived_at IS NULL
    LEFT JOIN LATERAL (SELECT count(*) OVER () AS n,a.source_parent_id AS parent,a.source_line_id AS line,
        a.target_header_id AS header
      FROM platform.progress_allocations a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.link_id,a.target_line_id)=
            ($1,$2,$3,$6,$7,(l->>''receipt'')::uuid)
        AND a.compensates IS NULL AND NOT a.reduces
        AND NOT EXISTS (SELECT FROM platform.progress_allocations u WHERE u.compensates=a.allocation_id)
      LIMIT 1) a ON true
    LEFT JOIN north_star_module.%5$I rl
      ON (rl.tenant_id,rl.environment_id,rl.record_id,rl.legal_entity_id)=($1,$2,(l->>''receipt'')::uuid,$3)
        AND rl.archived_at IS NULL
    LEFT JOIN north_star_module.%9$I ol
      ON (ol.tenant_id,ol.environment_id,ol.record_id,ol.legal_entity_id)=($1,$2,a.line,$3) AND ol.archived_at IS NULL
    LEFT JOIN north_star_module.%13$I o
      ON (o.tenant_id,o.environment_id,o.record_id,o.legal_entity_id)=($1,$2,a.parent,$3) AND o.archived_at IS NULL',
    terms->>'lineTable',terms->>'lineOrder',terms->>'lineUnit',terms->>'lineParent',
    terms->>'receiptTable',terms->>'receiptOrigin',terms->>'receiptItem',terms->>'receiptUnit',
    terms->>'orderLineTable',terms->>'orderLineParent',terms->>'orderLineItem',terms->>'orderLineUnit',
    terms->>'orderTable',terms->>'orderParty',terms->>'linePrice',terms->>'orderCurrency')
    INTO matched USING t,e,company,facts->'lines',item_id,terms->>'measureId',terms->>'linkId';
  FOR hit IN SELECT x FROM jsonb_array_elements(matched) x LOOP
    IF (hit->>'origins')::int<>1 THEN RETURN jsonb_build_object('refused','billClaim.originAmbiguous'); END IF;
    IF supplier IS NULL OR hit->>'orderSupplier' IS DISTINCT FROM supplier THEN
      RETURN jsonb_build_object('refused','billClaim.supplierMismatch'); END IF;
    IF (hit->>'billOrder',hit->>'receiptOrigin',hit->>'orderLineParent')
       IS DISTINCT FROM (hit->>'orderLineId',hit->>'orderLineId',hit->>'orderId') THEN
      RETURN jsonb_build_object('refused','billClaim.orderLineMismatch'); END IF;
    IF (hit->>'receiptItem',hit->>'orderItem') IS DISTINCT FROM (hit->>'item',hit->>'item') THEN
      RETURN jsonb_build_object('refused','billClaim.itemMismatch'); END IF;
    IF hit->>'billUnit' IS NULL OR (hit->>'receiptUnit',hit->>'orderUnit') IS DISTINCT FROM (hit->>'billUnit',hit->>'billUnit') THEN
      RETURN jsonb_build_object('refused','billClaim.unitMismatch'); END IF;
    IF cur IS NULL OR hit->>'orderCurrency' IS DISTINCT FROM cur THEN
      RETURN jsonb_build_object('refused','billClaim.currencyMismatch'); END IF; END LOOP;

  SELECT c INTO child FROM jsonb_array_elements(storage->'entities') c
    WHERE c->>'entityId'=binding#>>'{item,lines,entityId}' AND c ? 'legalEntity';
  SELECT f->>'physicalName' INTO quantity_column FROM jsonb_array_elements(child->'columns') f
    WHERE f->>'canonicalFieldId'=stock->>'quantityFieldId';
  SELECT r#>>'{relationColumn,physicalName}' INTO parent_column FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=binding#>>'{item,lines,relationId}' AND r->>'sourceEntityId'=child->>'entityId'
      AND r->>'targetEntityId'=binding#>>'{item,entityId}' AND r->>'ownership'='parentScopedChild';
  SELECT r->>'targetEntityId' INTO receipt_type FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=stock->>'receiptLink' AND r->>'sourceEntityId'=child->>'entityId';
  SELECT c.minor_unit INTO scale FROM platform.ledger_currencies c WHERE c.currency_code=cur;
  IF quantity_column IS NULL OR parent_column IS NULL OR receipt_type IS NULL OR scale IS NULL THEN
    RETURN jsonb_build_object('refused','billClaim.matchUndeclared'); END IF;
  EXECUTE format('SELECT jsonb_object_agg(record_id,trim_scale(%I::numeric)::text)
    FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL',quantity_column,child->>'physicalTableName',parent_column)
    INTO quantities USING t,e,item_id,company;

  -- The same movement resolution as 0177, but an ambiguous or missing credit
  -- is "not this route", never an error in a preview.
  SELECT jsonb_agg(jsonb_build_object('id',l->>'lineId','quantity',quantities->>(l->>'lineId'),
      'cents',north_star_internal.ledger_minor_units((l->>'base')::numeric,scale),
      'movement',m.ids[1],'credits',coalesce(cardinality(m.ids),0)) ORDER BY l->>'lineId')
    INTO saved FROM jsonb_array_elements(facts->'lines') l
    CROSS JOIN LATERAL (
      SELECT array_agg(r.movement_id) AS ids FROM platform.stock_clearing_entitlements r
      JOIN platform.inventory_movement_facts f
        ON (f.tenant_id,f.environment_id,f.company_id,f.transaction_id,f.movement_id)=
           (r.tenant_id,r.environment_id,r.company_id,r.transaction_id,r.movement_id)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.currency_code)=(t,e,company,cur)
        AND f.source_line_entity_id=receipt_type
        AND r.source_line_id=(l->>'receipt')::uuid AND r.item_id=(l->>'item')::uuid) m;
  IF EXISTS (SELECT FROM jsonb_array_elements(saved) s
      WHERE (s->>'credits')::int<>1 OR s->>'quantity' IS NULL
        OR s->>'quantity' !~ '^(0|[1-9][0-9]{0,19})([.][0-9]{1,18})?$' OR (s->>'quantity')::numeric<=0
        OR (s->>'cents')::bigint<=0) THEN
    RETURN jsonb_build_object('refused','billClaim.receiptCredit'); END IF;

  -- Held-free, full quantity: each receipt is unretired and this bill takes
  -- all of what is still open on it, at exactly its share of the cost.
  FOR grp IN
    SELECT r.movement_id,r.clearing_account_id,r.original_entry_id,r.original_line_number,
           r.quantity-used.units AS open_quantity,(r.amount_minor-used.cents)::bigint AS open_minor,
           EXISTS (SELECT FROM platform.stock_clearing_retirements x
             WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,company,r.movement_id)) AS retired,
           lines.billed,lines.cents,lines.items
    FROM (SELECT (s->>'movement')::uuid AS movement_id,sum((s->>'quantity')::numeric) AS billed,
            sum((s->>'cents')::bigint) AS cents,
            jsonb_agg(jsonb_build_object('id',s->>'id','quantity',s->>'quantity')) AS items
          FROM jsonb_array_elements(saved) s GROUP BY 1) lines
    JOIN platform.stock_clearing_entitlements r
      ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,company,lines.movement_id)
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(s.quantity),0) AS units,coalesce(sum(s.clearing_minor),0) AS cents
      FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,company,r.movement_id)
        AND s.reversal_of IS NULL AND NOT EXISTS (
          SELECT FROM platform.bill_clearing_settlements undo
          WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(t,e,company,s.settlement_id))
    ) used
    ORDER BY r.movement_id LOOP
    IF grp.retired OR grp.open_quantity<=0 OR grp.open_minor<=0 THEN
      RETURN jsonb_build_object('refused','billClaim.receiptClosed'); END IF;
    IF grp.billed<>grp.open_quantity THEN
      RETURN jsonb_build_object('refused','billClaim.partialQuantity'); END IF;
    IF grp.cents<>grp.open_minor THEN
      RETURN jsonb_build_object('refused','billClaim.partialCost'); END IF;
    FOR share IN SELECT * FROM north_star_internal.bill_clearing_relief(grp.open_quantity,grp.open_minor,grp.items) LOOP
      IF share.clearing_minor IS DISTINCT FROM (SELECT (s->>'cents')::bigint FROM jsonb_array_elements(saved) s
          WHERE s->>'id'=share.bill_line_id::text) THEN
        RETURN jsonb_build_object('refused','billClaim.lineShare'); END IF;
      SELECT x INTO hit FROM jsonb_array_elements(matched) x WHERE x->>'id'=share.bill_line_id::text;
      claims:=claims || jsonb_build_array(jsonb_build_object(
        'lineId',share.bill_line_id,'movementId',grp.movement_id,
        'quantity',(SELECT s->>'quantity' FROM jsonb_array_elements(saved) s WHERE s->>'id'=share.bill_line_id::text),
        'clearingMinor',share.clearing_minor::text,'clearingAccountId',grp.clearing_account_id,
        'originalEntryId',grp.original_entry_id,'originalLine',grp.original_line_number,
        'openQuantity',trim_scale(grp.open_quantity)::text,'openMinor',grp.open_minor::text,
        'supplierId',supplier,'orderId',hit->>'orderId','orderLineId',hit->>'orderLineId',
        'receiptLineId',hit->>'receipt','unit',hit->>'billUnit')); END LOOP; END LOOP;
  IF jsonb_array_length(claims)<>jsonb_array_length(facts->'lines') THEN
    RETURN jsonb_build_object('refused','billClaim.linesChanged'); END IF;

  -- The matcher's own read of each posted receipt (0171), then its line
  -- checks (match-variance.ts): the posted currency and unit, the saved amount
  -- as quantity x unit price rounded once at the currency scale, and no price
  -- difference from the receipt's unit cost, so nothing can be held.
  FOR hit IN SELECT x FROM jsonb_array_elements(matched) x LOOP
    SELECT s INTO saved_line FROM jsonb_array_elements(saved) s WHERE s->>'id'=hit->>'id';
    SELECT jsonb_agg(to_jsonb(p)) INTO posted FROM north_star_internal.match_posted_source(company,
      terms->>'receiptEntity',terms->>'receiptLineEntity',(hit->>'receiptHeader')::uuid,(hit->>'receipt')::uuid,
      terms->>'measureId',terms->>'linkId',terms->>'orderEntity',(hit->>'orderId')::uuid,
      (hit->>'orderLineId')::uuid,(hit->>'item')::uuid) p;
    IF jsonb_array_length(coalesce(posted,'[]'))<>1 OR posted->0->>'movement_id' IS DISTINCT FROM saved_line->>'movement' THEN
      RETURN jsonb_build_object('refused','billClaim.sourceUnavailable'); END IF;
    IF posted->0->>'currency' IS DISTINCT FROM cur THEN
      RETURN jsonb_build_object('refused','billClaim.currencyMismatch'); END IF;
    IF posted->0->>'unit_id' IS DISTINCT FROM hit->>'billUnit' THEN
      RETURN jsonb_build_object('refused','billClaim.unitMismatch'); END IF;
    IF hit->>'billPrice' IS NULL OR hit->>'billPrice' !~ '^[0-9]{1,24}([.][0-9]{1,18})?$'
       OR posted->0->>'unit_cost' !~ '^[0-9]{1,24}([.][0-9]{1,18})?$'
       OR round((saved_line->>'quantity')::numeric*(hit->>'billPrice')::numeric*power(10::numeric,scale)) IS DISTINCT FROM (saved_line->>'cents')::numeric THEN
      RETURN jsonb_build_object('refused','billClaim.amountMismatch'); END IF;
    IF (hit->>'billPrice')::numeric<>(posted->0->>'unit_cost')::numeric THEN
      RETURN jsonb_build_object('refused','billClaim.priceVariance'); END IF; END LOOP;
  RETURN jsonb_build_object('claims',(SELECT jsonb_agg(c ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c)); END $$;

-- 0181's plan of a bill that clears what arrived; tax claimed in full stands
-- on its own account beside the clearing.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claim_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  claims jsonb:=facts->'billClaims'; saved jsonb:=facts-'billClaims'; plan jsonb; control jsonb; clearing jsonb; roles jsonb;
  taxes jsonb; unclaimed text; BEGIN
  IF claims IS NULL THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  IF (components<>'[]'::jsonb AND NOT binding ? 'tax')
     OR (SELECT array_agg(l->>'lineId' ORDER BY l->>'lineId') FROM jsonb_array_elements(saved->'lines') l)
        IS DISTINCT FROM (SELECT array_agg(c->>'lineId' ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c) THEN
    RAISE EXCEPTION 'billClaim.linesChanged'; END IF;
  -- The goods keep the cost they came in at only when every cent of the tax is
  -- claimed. What the rest does to that cost is the accountant's to say.
  SELECT k.label INTO unclaimed FROM jsonb_array_elements(components) c JOIN platform.tax_components k
      ON (k.tenant_id,k.environment_id,k.component_id)=(t,e,c->>'componentId')
    WHERE (c->>'tax')::numeric IS DISTINCT FROM (c->>'recoverable')::numeric ORDER BY k.label LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'billClaim.taxNotClaimed: %',unclaimed; END IF;
  -- Price each claimed line under its stored clearing account's own role, not
  -- an expense role: the counter plan then checks dates, scale, books and the
  -- payable exactly as for any bill, and its counter legs are replaced below.
  SELECT coalesce(jsonb_agg(DISTINCT to_jsonb(a.kind_role_id)),'[]') INTO roles
    FROM jsonb_array_elements(claims) x JOIN platform.ledger_accounts a
      ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(x->>'clearingAccountId')::uuid);
  plan:=north_star_internal.open_item_post_counter_plan(
    jsonb_set(jsonb_set(binding,'{item,posting,counterRole}',
      (binding#>'{item,posting,counterRole}')-'stockLines'-'stockLineFieldId'),
      '{item,posting,counterRole,allowedRoleIds}',
      coalesce(binding#>'{item,posting,counterRole,allowedRoleIds}','[]') || roles),company,item_id,
    saved || jsonb_build_object('lines',(SELECT jsonb_agg(l || jsonb_build_object('role',a.kind_role_id) ORDER BY l->>'lineId')
      FROM jsonb_array_elements(saved->'lines') l
      JOIN jsonb_array_elements(claims) x ON x->>'lineId'=l->>'lineId'
      JOIN platform.ledger_accounts a
        ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(x->>'clearingAccountId')::uuid))),
    components);
  -- No journal, no clearing: the stock guard decides as before.
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  SELECT l INTO STRICT control FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'='northstar.ledger:role.payable';
  SELECT coalesce(jsonb_agg(l),'[]') INTO taxes FROM jsonb_array_elements(plan->'legs') l
    WHERE l->>'roleId'='northstar.ledger:role.tax_recoverable' AND l->>'side'='D';
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,
      'amount',c.amount::text,'side','D') ORDER BY a.account_id) INTO clearing
    FROM (SELECT (x->>'clearingAccountId')::uuid AS account_id,sum((x->>'clearingMinor')::bigint) AS amount
          FROM jsonb_array_elements(claims) x GROUP BY 1) c
    JOIN platform.ledger_accounts a
      ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  IF control->>'side' IS DISTINCT FROM 'C'
     OR jsonb_array_length(coalesce(clearing,'[]')) IS DISTINCT FROM
        (SELECT count(DISTINCT x->>'clearingAccountId')::int FROM jsonb_array_elements(claims) x)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((x->>'clearingMinor')::bigint) FROM jsonb_array_elements(claims) x)
       + (SELECT coalesce(sum((l->>'amount')::bigint),0) FROM jsonb_array_elements(taxes) l)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'amount')::bigint) FROM jsonb_array_elements(plan->'legs') l
          WHERE l->>'side'='D') THEN
    RAISE EXCEPTION 'billClaim.exactCostRequired'; END IF;
  clearing:=clearing || taxes;
  -- The approver confirms the claims through the digest only. The runtime's
  -- review shows the ledger legs, never the receipts, splits or balances; the
  -- post settles from its own locked facts.
  plan:=(plan-'postingDigest') || jsonb_build_object('legs',clearing || jsonb_build_array(control));
  RETURN plan || jsonb_build_object('postingDigest',
    encode(sha256(convert_to((plan || jsonb_build_object('claims',claims))::text,'UTF8')),'hex')); END $$;

-- 0182's claim of the cleared arrivals, on the plan with the assessed tax.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claimed(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; plan jsonb; claim uuid; taxed jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id); END IF;
  -- BC-2: a claimed bill's void claims its exact mirror, then undoes every
  -- settlement of the issue, in the same writer call.
  IF binding->>'bindingVersion' = 'openItem.void/v1' AND EXISTS (SELECT FROM platform.bill_clearing_claims c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id,c.reason_code)=
            (t,e,binding#>>'{item,entityId}',item_id,'openItem.issue')) THEN
    PERFORM north_star_internal.bill_void_exact(grant_key,released,operation,item_id,binding);
    RETURN; END IF;
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    -- The moved v2 body refuses any such grant itself; anything else is v1 or void.
    IF binding->>'bindingVersion' = 'openItem.issue/v2' THEN
      PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    ELSE PERFORM north_star_internal.open_item_post_v1(grant_key,released,operation,item_id); END IF;
    RETURN; END IF;
  item := binding->'item';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NOT NULL THEN facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company); END IF;
  IF facts ? 'billClaims' THEN
    -- The compared records, then the receipts in movement order, then the
    -- claims again from a fresh snapshot: a supplier, order, unit or bill that
    -- changed after approval changes them, so the confirmed digest no longer
    -- matches and nothing is claimed.
    PERFORM north_star_internal.bill_issue_exact_lock(binding,storage,company,facts->'billClaims');
    PERFORM FROM north_star_internal.bill_lock_receipts(company,facts->>'currency',
      ARRAY(SELECT DISTINCT (c->>'movementId')::uuid FROM jsonb_array_elements(facts->'billClaims') c));
    facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
    IF NOT facts ? 'billClaims' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
    taxed := north_star_internal.open_item_assessed_tax(item->>'entityId',item_id,company,g.invocation_id);
    plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts || taxed-'components',taxed->'components');
    IF plan->>'disposition'='posted' AND g.input#>>'{arguments,postingDigest}' = plan->>'postingDigest' THEN
      -- The provenance is the confirmed body's own (0102), so the claim's
      -- digest is the entry's digest or the writer refuses.
      INSERT INTO platform.bill_clearing_claims
        (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
        VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,released,
          north_star_internal.ledger_entry_digest(company,'posting',facts->>'currency',
            north_star_internal.ledger_civil_date(facts->>'day'),plan->'legs',
            jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
              'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
              'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key)))
        RETURNING claim_id INTO claim; END IF; END IF;
  PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
  -- After the one writer call, so the confirmed body's own plan sees the
  -- receipts as approved. The deferred check below ties both to the entry.
  IF claim IS NOT NULL THEN
    INSERT INTO platform.bill_clearing_settlements
      (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
       quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
      SELECT t,e,company,claim,(c->>'movementId')::uuid,(c->>'lineId')::uuid,facts->>'currency',
        (c->>'quantity')::numeric,(c->>'clearingMinor')::bigint,(c->>'clearingMinor')::bigint,0,0
      FROM jsonb_array_elements(facts->'billClaims') c ORDER BY c->>'lineId'; END IF; END $$;

-- 0251's plan; the tax of the bill goes back to the account it was claimed on.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_credit_plan(binding jsonb,company uuid,item_id uuid,facts jsonb,components jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  goods jsonb:=facts->'returnedGoods'; plan jsonb; control jsonb; clearing jsonb; lines jsonb; over jsonb; total bigint; difference bigint; minor smallint; taxes jsonb; booked jsonb := '[]'; tax_leg jsonb; kept uuid[]; retired text;
  variance constant text:='northstar.ledger:role.purchase_price_variance'; BEGIN
  IF NOT (binding->'item') ? 'returned' THEN
    RETURN north_star_internal.open_item_post_base_plan(binding,company,item_id,facts,components); END IF;
  -- A release without tax on this credit (one before tax was turned on, put
  -- back) would give back the price and keep the tax: refused, never in silence.
  IF NOT binding ? 'tax' AND (components IS DISTINCT FROM '[]'::jsonb OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l
      JOIN platform.document_tax_assessments a ON (a.tenant_id,a.environment_id,a.assessment_id)=
        (t,e,north_star_internal.tax_live_assessment(company,l->>'billEntity',(l->>'billId')::uuid)) WHERE a.tax_total>0)) THEN
    RAISE EXCEPTION 'supplierCredit.taxed'; END IF;
  IF goods IS NULL OR goods->>'returnId' IS NULL OR goods->'lines'='[]'::jsonb THEN RAISE EXCEPTION 'supplierCredit.returnMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'document' IS DISTINCT FROM goods->>'returnId') THEN
    RAISE EXCEPTION 'supplierCredit.lineOfAnotherReturn'; END IF;
  -- A company without stock in its books: nothing ever waits there, billed or not.
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies s WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company)) THEN
    RAISE EXCEPTION 'supplierCredit.stockNotInBooks'; END IF;
  -- Not billed when they went back, or sent back before stock was in the books.
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE NOT l ? 'movementId') THEN RAISE EXCEPTION 'supplierCredit.nothingWaits'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l GROUP BY l->>'movementId' HAVING count(*)>1) THEN
    RAISE EXCEPTION 'supplierCredit.lineTwice'; END IF;
  IF goods->>'supplier' IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'supplier' IS DISTINCT FROM goods->>'supplier') THEN
    RAISE EXCEPTION 'supplierCredit.supplierDiffers'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'currency' IS DISTINCT FROM facts->>'currency') THEN
    RAISE EXCEPTION 'supplierCredit.currencyDiffers'; END IF;
  IF facts->>'day' IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE (facts->>'day')::date<(l->>'day')::date) THEN
    RAISE EXCEPTION 'supplierCredit.beforeReturn'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE coalesce((l->>'quantity')::numeric,0)<=0) THEN
    RAISE EXCEPTION 'supplierCredit.quantityMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE coalesce((l->>'credited')::numeric,0)<=0) THEN
    RAISE EXCEPTION 'supplierCredit.amountMissing'; END IF;
  SELECT l INTO over FROM jsonb_array_elements(goods->'lines') l
    WHERE (l->>'quantity')::numeric>(l->>'sentBack')::numeric-(l->>'usedUnits')::numeric ORDER BY l->>'lineId' LIMIT 1;
  IF over IS NOT NULL THEN RAISE EXCEPTION 'supplierCredit.moreThanReturned: % %',
    trim_scale((over->>'sentBack')::numeric-(over->>'usedUnits')::numeric),trim_scale((over->>'quantity')::numeric); END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  -- A difference needs its account: without one the credit is refused, even where
  -- this one happens to have none, so a company sets it up once.
  IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,variance) AND a.active) THEN
    RAISE EXCEPTION 'supplierCredit.accountMissing'; END IF;
  SELECT jsonb_agg(l||jsonb_build_object('creditedMinor',north_star_internal.ledger_minor_units((l->>'credited')::numeric,minor)::text,
      'clearingMinor',north_star_internal.stock_live_part((l->>'sentBack')::numeric,(l->>'dueMinor')::numeric,
        (l->>'usedUnits')::numeric,(l->>'usedMinor')::numeric,(l->>'quantity')::numeric)::text) ORDER BY l->>'lineId') INTO lines
    FROM jsonb_array_elements(goods->'lines') l;
  -- The plan of any credit checks dates, books, scale and the payable; its one
  -- counter leg is replaced by what the goods wait at, and what is between.
  plan:=north_star_internal.open_item_post_base_plan(binding,company,item_id,facts-'returnedGoods',components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RAISE EXCEPTION 'supplierCredit.notInBooks'; END IF;
  SELECT l INTO STRICT control FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'='northstar.ledger:role.payable';
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,'amount',c.amount::text,'side','C') ORDER BY a.account_id)
      FILTER (WHERE c.amount>0),sum(c.amount) INTO clearing,total
    FROM (SELECT (l->>'accountId')::uuid AS account_id,sum((l->>'clearingMinor')::bigint) AS amount FROM jsonb_array_elements(lines) l GROUP BY 1) c
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  IF total IS DISTINCT FROM (SELECT sum((l->>'clearingMinor')::bigint) FROM jsonb_array_elements(lines) l) THEN
    RAISE EXCEPTION 'supplierCredit.accountInactive'; END IF;
  SELECT coalesce(jsonb_agg(l),'[]') INTO taxes FROM jsonb_array_elements(plan->'legs') l
    WHERE l->>'roleId'='northstar.ledger:role.tax_recoverable' AND l->>'side'='C';
  IF control->>'side' IS DISTINCT FROM 'D'
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l)
       + (SELECT coalesce(sum((l->>'amount')::bigint),0) FROM jsonb_array_elements(taxes) l)
     OR (SELECT count(*) FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance)<>1
     OR jsonb_array_length(plan->'legs')<>2+jsonb_array_length(taxes) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  difference:=total-(SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l);
  -- Each tax goes back to the account the bill booked it on, whatever account is
  -- chosen for it today (as 0297 does for a customer's credit).
  FOR tax_leg IN SELECT l FROM jsonb_array_elements(taxes) l LOOP
    SELECT array_agg(DISTINCT l.account_id),min(a.account_code||' '||a.label) FILTER (WHERE NOT a.active) INTO kept,retired
      FROM (SELECT DISTINCT g->>'billEntity' AS entity,(g->>'billId')::uuid AS record FROM jsonb_array_elements(goods->'lines') g) b
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code,x.entry_kind)=
        (t,e,company,b.entity,b.record,'openItem.issue','posting')
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id,l.role_id,l.qualifier,l.side)=
        (t,e,x.entry_id,tax_leg->>'roleId',tax_leg->>'qualifier','D')
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,l.account_id);
    IF coalesce(cardinality(kept),0)<>1 THEN RAISE EXCEPTION 'supplierCredit.taxAccount'; END IF;
    IF retired IS NOT NULL THEN RAISE EXCEPTION 'supplierCredit.taxAccountRetired: %',retired; END IF;
    booked:=booked||jsonb_build_array(tax_leg||jsonb_build_object('accountId',kept[1])); END LOOP;
  plan:=(plan-'postingDigest')||jsonb_build_object('returnedGoods',goods||jsonb_build_object('lines',lines,'differenceMinor',difference::text),
    'legs',jsonb_build_array(control)||coalesce(clearing,'[]')||booked||CASE WHEN difference=0 THEN '[]'::jsonb ELSE (
      SELECT jsonb_build_array(l||jsonb_build_object('amount',abs(difference)::text,'side',CASE WHEN difference>0 THEN 'D' ELSE 'C' END))
        FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance) END);
  RETURN plan||jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0251's claim of the credited goods, on the plan with the assessed tax.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_scheduled(grant_key uuid,released uuid,operation text,item_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; company uuid; facts jsonb; plan jsonb; claim uuid; taxed jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding:=north_star_internal.open_item_post_binding(released,operation,g.capability_id); END IF;
  item:=binding->'item';
  IF binding->>'bindingVersion'='openItem.void/v1' AND EXISTS (SELECT FROM platform.supplier_credit_claims c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id,c.reason_code)=(t,e,item->>'entityId',item_id,'credit.issue')) THEN
    PERFORM north_star_internal.supplier_credit_void(grant_key,released,operation,item_id,binding); RETURN; END IF;
  IF NOT coalesce(item ? 'returned',false) OR binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue' OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    PERFORM north_star_internal.open_item_post_claimed(grant_key,released,operation,item_id); RETURN; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',north_star_internal.bill_issue_storage_table(storage,item->>'entityId')) INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL ORDER BY record_id FOR SHARE',
    north_star_internal.bill_issue_storage_table(storage,item#>>'{lines,entityId}'),
    north_star_internal.bill_issue_storage_relation(storage,item#>>'{lines,relationId}',item#>>'{lines,entityId}')) USING t,e,item_id,company;
  -- Refused in words before a lock is taken, then read and planned again after it:
  -- another credit, or goods in stock again, change the plan and so its digest.
  taxed:=north_star_internal.open_item_assessed_tax(item->>'entityId',item_id,company,g.invocation_id);
  facts:=north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  PERFORM north_star_internal.open_item_post_plan(binding,company,item_id,facts||taxed-'components',taxed->'components');
  PERFORM FROM north_star_internal.bill_lock_receipts(company,facts->>'currency',
    ARRAY(SELECT DISTINCT (l->>'receiptMovement')::uuid FROM jsonb_array_elements(facts#>'{returnedGoods,lines}') l));
  facts:=north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  plan:=north_star_internal.open_item_post_plan(binding,company,item_id,facts||taxed-'components',taxed->'components');
  IF plan->>'postingDigest' IS DISTINCT FROM g.input#>>'{arguments,postingDigest}' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  INSERT INTO platform.supplier_credit_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
    VALUES (t,e,company,item->>'entityId',item_id,'credit.issue',grant_key,released,
      north_star_internal.ledger_entry_digest(company,'posting',facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),plan->'legs',
        jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
          'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
          'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key)))
    RETURNING claim_id INTO claim;
  PERFORM north_star_internal.open_item_post_claimed(grant_key,released,operation,item_id);
  INSERT INTO platform.stock_return_credit_uses(tenant_id,environment_id,company_id,claim_id,movement_id,line_id,kind,currency_code,
      quantity,clearing_minor,credited_minor,difference_minor)
    SELECT t,e,company,claim,(l->>'movementId')::uuid,(l->>'lineId')::uuid,'credit',facts->>'currency',(l->>'quantity')::numeric,
        (l->>'clearingMinor')::bigint,(l->>'creditedMinor')::bigint,(l->>'clearingMinor')::bigint-(l->>'creditedMinor')::bigint
      FROM jsonb_array_elements(plan#>'{returnedGoods,lines}') l ORDER BY l->>'lineId'; END $$;

-- 0154's reading of a journal draft. A line on an account chosen for a tax says
-- which tax and what for; the review shows it and its digest covers it.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_manual_plan(released uuid,operation text,company uuid,draft_id uuid,
  expected_revision bigint,reviewing boolean,OUT revision bigint,OUT state text,OUT currency text,OUT civil text,OUT lines jsonb,
  OUT rows jsonb,OUT posting_digest text,OUT reverse_on text) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  b record; doc record; minor smallint; line jsonb; account uuid; side text; account_role text;
  bound jsonb := '[]'; dim jsonb; cost_link jsonb; source_read jsonb; target_expr text := 'NULL::uuid'; role_class text; member jsonb;
  catalog jsonb; dimension_catalog jsonb; storage jsonb; target_sql text; label text; labels jsonb; amount_text text;
  refusal text; target text; i integer;
  identity_col text; revision_col text; archived_col text; state_col text; parent_col text;
  reverse_expr text := 'NULL::text'; tax_expr text := ''; tax jsonb; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released,operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header,b.binding#>>'{state,field}');
  parent_col := b.relation#>>'{relationColumn,physicalName}';
  lines := '[]'; rows := '[]';
  -- ME-3a: X21's one cost-object binding is the costObject kind of the same
  -- list; a v3 binding carries one to four kinds sorted by dimension ID.
  IF b.binding ? 'costObject' THEN
    bound := jsonb_build_array(jsonb_build_object('dimensionId','costObject') || (b.binding->'costObject'));
  ELSIF b.binding ? 'dimensions' THEN bound := b.binding->'dimensions'; END IF;
  -- REVERSE-1: an optional reverse-on date, read only when the binding declares it.
  IF b.binding#>>'{roles,reverseOn}' IS NOT NULL THEN
    reverse_expr := format('to_char(h.%I, ''YYYY-MM-DD'')',
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,reverseOn}')); END IF;
  -- SALES-TAX-T7A: which tax a line is about and what it does, where the journal has the two fields.
  IF b.binding ? 'handTax' THEN
    tax_expr := format(', ''taxName'', l.%I, ''taxUse'', l.%I',
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{handTax,taxFieldId}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{handTax,useFieldId}')); END IF;
  IF reviewing THEN
    IF jsonb_array_length(bound) = 0 OR NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id,ptr.environment_id,ptr.release_id)=(tenant,environment,released))
      OR NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.journal_post','northstar.ledger:capability.journal')
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=operation
        AND north_star_internal.ledger_may(company,op->>'permissionId',b.header->>'entityId'))
      THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
    catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'); END IF;
  IF jsonb_array_length(bound) > 0 THEN
    target_expr := 'jsonb_build_array(';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      refusal := CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END;
      SELECT r INTO STRICT cost_link FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.storage-target')->'relations') r WHERE r->>'relationId'=dim->>'relationId';
      SELECT v INTO source_read FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.query-catalog')#>CASE WHEN b.binding ? 'costObject' THEN '{ledgerCostObjects,sources}'::text[]
          ELSE '{ledgerDimensions,sources}'::text[] END) v WHERE v->>'operationId'=operation
          AND (b.binding ? 'costObject' OR v->>'dimensionId'=dim->>'dimensionId');
      IF NOT north_star_internal.ledger_may(company,source_read#>>'{read,permissionId}',source_read#>>'{read,resourceId}')
        THEN RAISE EXCEPTION '%', refusal; END IF;
      IF reviewing AND (NOT north_star_internal.ledger_may(company,source_read#>>'{headerRead,permissionId}',source_read#>>'{headerRead,resourceId}')
          OR NOT north_star_internal.ledger_may(company,source_read#>>'{lineRead,permissionId}',source_read#>>'{lineRead,resourceId}'))
        THEN RAISE EXCEPTION '%', refusal; END IF;
      bound := jsonb_set(bound, ARRAY[(i-1)::text], dim || jsonb_build_object('link', cost_link));
      target_expr := target_expr || CASE WHEN i > 1 THEN ',' ELSE '' END || format('%s.%I',
        CASE dim->>'scope' WHEN 'header' THEN 'h' ELSE 'l' END, cost_link#>>'{relationColumn,physicalName}'); END LOOP;
    target_expr := target_expr || ')'; END IF;
  -- The one read, a statement of its own after the lock: the header and its
  -- live lines in line-number order.
  EXECUTE format(
    'SELECT h.%1$I AS revision, h.%2$I AS state, h.%3$I AS kind, h.%4$I AS currency,'
    ' to_char(h.%5$I, ''YYYY-MM-DD'') AS civil, %17$s AS reverse_on, (SELECT coalesce(jsonb_agg(jsonb_build_object(''number'', l.%6$I,'
    ' ''account'', l.%7$I, ''side'', l.%8$I, ''amount'', l.%9$I, ''targets'', %16$s%18$s) ORDER BY l.%6$I), ''[]'') FROM north_star_module.%10$I l'
    ' WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.legal_entity_id = $4 AND l.%11$I = $3 AND l.%12$I IS NULL) AS lines'
    ' FROM north_star_module.%13$I h WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.legal_entity_id = $4'
    ' AND h.%14$I = $3 AND h.%15$I IS NULL',
    revision_col, state_col,
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,kind}'),
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,currency}'),
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,date}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,number}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,account}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,side}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,amount}'),
    b.line->>'physicalTableName', parent_col, b.line#>>'{archive,archivedAtColumn}',
    b.header->>'physicalTableName', identity_col, archived_col, target_expr, reverse_expr, tax_expr)
    INTO doc USING tenant, environment, draft_id, company;
  IF doc.state IS DISTINCT FROM b.binding#>>'{state,from}' THEN RAISE EXCEPTION 'ledger.notReady'; END IF;
  IF expected_revision IS NOT NULL AND doc.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF doc.kind = b.binding#>>'{options,opening}' THEN RAISE EXCEPTION 'ledger.openingNotYet'; END IF;
  IF doc.kind IS DISTINCT FROM b.binding#>>'{options,manual}' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF doc.reverse_on IS NOT NULL AND north_star_internal.ledger_civil_date(doc.reverse_on) <= north_star_internal.ledger_civil_date(doc.civil) THEN RAISE EXCEPTION 'ledger.reverseOnNotAfter'; END IF;
  -- Never silently: a reverse-on date posts only through a review card that names it
  -- (a cost-object or dimension binding has one; its digest covers the date).
  IF doc.reverse_on IS NOT NULL AND cost_link IS NULL THEN RAISE EXCEPTION 'ledger.reverseOnNeedsReview'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF jsonb_array_length(doc.lines) < 2 OR jsonb_array_length(doc.lines) > 200 THEN
    RAISE EXCEPTION 'ledger.lineCount'; END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(doc.lines) LOOP
    SELECT a.account_id,r.role_class,r.role_id INTO account,role_class,account_role FROM platform.ledger_accounts a
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (tenant, environment, company, line->>'account');
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    side := CASE line->>'side' WHEN b.binding#>>'{options,debit}' THEN 'D'
      WHEN b.binding#>>'{options,credit}' THEN 'C' END;
    IF side IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    tax := north_star_internal.ledger_hand_tax(company, account, b.binding->'handTax', line);
    member := '{}'; labels := '[]';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      cost_link := dim->'link'; target := line->'targets'->>(i-1);
      refusal := CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END;
      IF target IS NULL AND NOT (cost_link#>>'{relationColumn,nullable}')::boolean
        THEN RAISE EXCEPTION '%', refusal; END IF;
      label := CASE WHEN role_class IN ('income','expense') THEN 'Unassigned' ELSE '' END;
      IF target IS NOT NULL AND (dim->>'scope'='line' OR role_class IN ('income','expense')) THEN
        IF dim->>'dimensionId' = 'costObject' THEN
          member := member || jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',cost_link->>'targetEntityId',
            'recordId',target));
        ELSE
          member := member || jsonb_build_object('dimensions',coalesce(member->'dimensions','[]') || jsonb_build_array(jsonb_build_object(
            'dimensionId',dim->>'dimensionId','entityId',cost_link->>'targetEntityId','recordId',target))); END IF;
        IF reviewing THEN
          IF role_class NOT IN ('income','expense') THEN
            RAISE EXCEPTION '%', CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectRole' ELSE 'ledger.dimensionRole' END; END IF;
          target_sql := CASE WHEN dim->>'dimensionId' = 'costObject'
            THEN north_star_internal.ledger_cost_target_sql(catalog,storage,company,cost_link->>'targetEntityId')
            ELSE north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,dim->>'dimensionId',
              cost_link->>'targetEntityId') END;
          IF target_sql IS NULL THEN RAISE EXCEPTION '%', refusal; END IF;
          EXECUTE target_sql INTO label USING tenant,environment,company,target::uuid;
          IF label IS NULL THEN RAISE EXCEPTION '%', refusal; END IF; END IF; END IF;
      labels := labels || to_jsonb(label); END LOOP;
    IF reviewing THEN
      amount_text := round((line->>'amount')::numeric,minor)::text;
      rows := rows || jsonb_build_array(jsonb_build_array((line->>'account') || coalesce(' (' || (tax->>'name') || ', '
        || CASE tax->>'taxUse' WHEN 'claimedBack' THEN 'claimed back' ELSE 'payment' END || ')', ''),
        CASE side WHEN 'D' THEN amount_text ELSE '' END,CASE side WHEN 'C' THEN amount_text ELSE '' END) || labels); END IF;
    IF jsonb_array_length(bound) > 0 THEN member := member || jsonb_build_object('expectedRoleId',account_role); END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', account, 'side', side,
      'amount', north_star_internal.ledger_minor_units((line->>'amount')::numeric, minor)) || member || coalesce(tax - 'name', '{}')); END LOOP;
  revision := doc.revision; state := doc.state; currency := doc.currency; civil := doc.civil; reverse_on := doc.reverse_on;
  -- Byte-identical for a draft without a reverse-on date.
  IF jsonb_array_length(bound) > 0 THEN
    posting_digest := encode(sha256(convert_to((jsonb_build_array(company,draft_id,revision,civil,currency,lines) ||
      CASE WHEN reverse_on IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(reverse_on) END)::text,'UTF8')),'hex'); END IF;
  RETURN; END $$;

-- 0154's post of a journal, keeping what each hand line on a tax account is for.
CREATE OR REPLACE FUNCTION platform.ledger_apply_document_post(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  draft_id uuid; invocation uuid; locked text; b record; company uuid; doc record; entry uuid; entry_no bigint; changed integer;
  violated text; state_col text; revision_col text; archived_col text; identity_col text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR (input ? 'arguments' AND jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  draft_id := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.general_ledger',
    released, expected_fence, operation, request_key, input, channel);
  -- Lock 1 and 2: the pointer and the policy epoch.
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (tenant, environment, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(tenant, environment);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header, b.binding#>>'{state,field}');
  -- Lock 3: the posted record's header. A line writer holds it FOR SHARE.
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2'
      ' AND %I = $3 AND %I IS NULL FOR NO KEY UPDATE',
      b.header->>'physicalTableName', identity_col, archived_col)
    INTO company USING tenant, environment, draft_id;
  IF company IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  -- Lock 4: authority for the header's stored company, then its master row.
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF north_star_internal.ledger_company_live(company, true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT * INTO doc FROM north_star_internal.ledger_manual_plan(released,operation,company,draft_id,(input->>'expectedRevision')::bigint,false);
  IF doc.posting_digest IS NOT NULL THEN
    IF input->'arguments' IS DISTINCT FROM jsonb_build_object('postingDigest',doc.posting_digest)
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  ELSIF input ? 'arguments' AND input->'arguments' <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  <<journal>> BEGIN
    entry := north_star_internal.ledger_write_entry(released, company, 'manual', jsonb_build_object('civil', doc.civil),
      doc.currency, (SELECT jsonb_agg(l - 'taxUse' ORDER BY n) FROM jsonb_array_elements(doc.lines) WITH ORDINALITY x(l, n)), jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1,
        'sourceTypeId', b.header->>'entityId', 'recordId', draft_id, 'sourceHeaderRevision', doc.revision), NULL);
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
    IF violated = 'ledger_entries_document_key' THEN RAISE EXCEPTION 'ledger.documentPosted'; END IF;
    RAISE; END;
  INSERT INTO platform.ledger_hand_tax_lines(tenant_id, environment_id, company_id, entry_id, line_number, component_id, tax_use)
    SELECT tenant, environment, company, entry, n::integer, l->>'qualifier', l->>'taxUse'
      FROM jsonb_array_elements(doc.lines) WITH ORDINALITY x(l, n) WHERE l ? 'taxUse';
  -- REVERSE-1: the obligation is a row in the original's transaction, never a second entry.
  -- No closed-books check here: the plan refused reverse_on <= date, the writer refused
  -- date <= closed_through, and it holds the company row FOR SHARE (lock 3) until commit.
  IF doc.reverse_on IS NOT NULL THEN
    INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id,
        currency_code, reverse_on, state)
      VALUES (tenant, environment, company, entry, doc.currency, north_star_internal.ledger_civil_date(doc.reverse_on), 'due'); END IF;
  -- The state flip: exactly one row, pinned by record, company, revision,
  -- state and liveness.
  EXECUTE format('UPDATE north_star_module.%I SET %I = $5, %I = %I + 1 WHERE tenant_id = $1 AND environment_id = $2'
      ' AND legal_entity_id = $4 AND %I = $3 AND %I = $6 AND %I = $7 AND %I IS NULL',
      b.header->>'physicalTableName', state_col, revision_col, revision_col, identity_col, revision_col, state_col,
      archived_col)
    USING tenant, environment, draft_id, company, b.binding#>>'{state,to}', doc.revision, doc.state;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'ledger.documentChanged'; END IF;
  PERFORM north_star_internal.record_transitions(b.header->>'physicalTableName', identity_col,
    state_col, b.header->>'entityId', company, draft_id, doc.state, b.binding#>>'{state,to}');
  SELECT x.entry_number INTO entry_no FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (tenant, environment, entry);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', doc.revision + 1, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'state', 'old', doc.state, 'new', b.binding#>>'{state,to}'),
      jsonb_build_object('fact', 'entryNumber', 'old', NULL, 'new', entry_no::text)) ||
      CASE WHEN doc.reverse_on IS NULL THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('fact', 'reverseOn', 'old', NULL, 'new', doc.reverse_on)) END); END $$;

-- 0189's plan of a step between two companies, for its review and its post; a
-- tax's account is booked by a journal that names the tax. A reversal mirrors.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_intercompany_plan(from_company uuid, to_company uuid, amount bigint,
  offset_from uuid, offset_to uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  from_pair platform.ledger_intercompany_accounts; to_pair platform.ledger_intercompany_accounts; BEGIN
  SELECT * INTO from_pair FROM platform.ledger_intercompany_accounts d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.counterparty_company_id) = (t, e, from_company, to_company);
  SELECT * INTO to_pair FROM platform.ledger_intercompany_accounts d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.counterparty_company_id) = (t, e, to_company, from_company);
  IF from_pair.company_id IS NULL OR to_pair.company_id IS NULL THEN RAISE EXCEPTION 'ledger.intercompanyNotDesignated'; END IF;
  -- The step never offsets against a designated account (a manual journal
  -- still can; the consolidated read then shows the difference).
  IF offset_from IS NULL OR offset_to IS NULL OR EXISTS (SELECT FROM platform.ledger_intercompany_accounts d
      WHERE (d.tenant_id, d.environment_id) = (t, e)
      AND ((d.company_id = from_company AND offset_from IN (d.due_from_account_id, d.due_to_account_id))
        OR (d.company_id = to_company AND offset_to IN (d.due_from_account_id, d.due_to_account_id))))
    THEN RAISE EXCEPTION 'ledger.intercompanyOffsetRefused'; END IF;
  -- SALES-TAX-T7A: this step has no place to name a tax. The journal has.
  IF EXISTS (SELECT FROM north_star_internal.ledger_account_taxes(from_company, offset_from))
     OR EXISTS (SELECT FROM north_star_internal.ledger_account_taxes(to_company, offset_to)) THEN
    RAISE EXCEPTION 'ledger.intercompanyTaxAccount'; END IF;
  RETURN jsonb_build_object(
    from_company::text, jsonb_build_array(
      jsonb_build_object('accountId', from_pair.due_from_account_id, 'side', 'D', 'amount', amount),
      jsonb_build_object('accountId', offset_from, 'side', 'C', 'amount', amount)),
    to_company::text, jsonb_build_array(
      jsonb_build_object('accountId', offset_to, 'side', 'D', 'amount', amount),
      jsonb_build_object('accountId', to_pair.due_to_account_id, 'side', 'C', 'amount', amount))); END $$;

-- 0277's list of kinds the real sign-in never opens, with the journal's tax.
CREATE OR REPLACE FUNCTION north_star_internal.staff_kind_never_opened(kind text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (kind=ANY(ARRAY['changeSet','saveStaffRole','saveWorkflow','saveLogicBlock','removeCompanyRule',
    'addPostingRule','endPostingRule','declareOpenItemPosting','declareDocumentTax','declareJournalTax',
    'declareCustomerLink','amendSignatureConsent','retireSignatureSlot',
    'narrowPermission','unNarrowPermission','declarePermissionByName'])) IS NOT FALSE $$;

-- The runtime calls the released entry points only.
DO $access$ DECLARE routine regprocedure; BEGIN
  FOR routine IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'north_star_internal'::regnamespace
      AND p.proname = ANY (ARRAY['open_item_printed_tax', 'tax_printed_figures', 'tax_allocate_printed', 'tax_keep_evidence', 'tax_assess_printed',
        'open_item_assessed_tax', 'supplier_credit_tax_lines', 'tax_compute_credit', 'tax_assess_credit', 'ledger_hand_tax', 'ledger_account_taxes', 'ledger_hand_tax_line_agrees']) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, north_star_runtime, north_star_module_runtime', routine); END LOOP; END $access$;
ALTER TABLE platform.ledger_hand_tax_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_hand_tax_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.ledger_hand_tax_lines FROM PUBLIC, north_star_runtime, north_star_module_runtime;
