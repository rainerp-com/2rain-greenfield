-- CURRENCY-1 slice 2, the use itself (docs/execution/packets/CURRENCY-1.md, section 4).
--
-- 1. platform.open_item_settlements (made in 0439): beside each use of a paper that carries a rate, what each of
--    the two papers let go of at home, the entry that booked the difference, and the entry that
--    took it back. Nothing stands there for home money. No login reads or writes it.
-- 2. platform.open_item_settle: run by the one act that puts a payment on its paper, after its
--    rows. It works the shares out from what is stored, never from the caller, and books the
--    gain or loss as one entry of home money. Taken back, the stored cents are turned round.
-- 3. A payment from or to an account in the money of the books: what really left or arrived is
--    typed, and the two entries go through the account in between.
-- 4. A credit takes the rate of the paper it is for, and what that paper lets go of.
-- 5. At commit: no use of such a paper without its row, no entry without its uses, and a paper
--    of which nothing is owed carries nothing.

-- What a posted paper carries: its own line on what is owed, and what of it is left after the
-- uses that stand. No row for a paper that is in no entry.
CREATE FUNCTION north_star_internal.currency_paper(company uuid, entity text, record uuid)
RETURNS TABLE (entry uuid, day date, currency text, account uuid, amount bigint, home bigint, left_amount bigint, left_home bigint, follows uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.entry_id, x.accounting_date, x.currency_code, l.account_id, l.amount, l.home_amount,
      l.amount - coalesce(u.amount, 0)::bigint, l.home_amount - coalesce(u.home, 0)::bigint, x.follows_entry
    FROM platform.open_item_post_dispositions d
    JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (d.tenant_id, d.environment_id, d.entry_id)
    JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
      AND l.role_id IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable')
    LEFT JOIN LATERAL (SELECT sum(s.amount) AS amount, sum(CASE WHEN s.source_id = $3 AND s.source_entity = $2 THEN s.source_home ELSE s.target_home END) AS home
      FROM platform.open_item_settlements s WHERE (s.tenant_id, s.environment_id, s.company_id) = (d.tenant_id, d.environment_id, $1)
        AND s.undone_on IS NULL AND ((s.source_id = $3 AND s.source_entity = $2) OR (s.target_id = $3 AND s.target_entity = $2))) u ON true
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2, $3)
      AND d.reason_code IN ('openItem.issue', 'openItem.carryIn') $$;

-- What a use lets go of on both papers, one row for each target, in the order they were named.
-- `pending` is what a target is worth at home that the same press is about to post.
CREATE FUNCTION north_star_internal.currency_use_shares(company uuid, source_type text, source uuid, target_type text, uses jsonb)
RETURNS TABLE (n integer, target uuid, amount bigint, source_home bigint, target_home bigint, control uuid, result text, day date)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE s record; p record; one record; BEGIN
  SELECT * INTO s FROM north_star_internal.currency_paper(company, source_type, source);
  IF s.entry IS NULL THEN RAISE EXCEPTION 'openItemPost.carryInRequired'; END IF;
  FOR one IN SELECT o.n::integer AS n, (o.u->>'target')::uuid AS target, (o.u->>'amount')::bigint AS amount, (o.u->>'pending')::bigint AS pending
      FROM jsonb_array_elements(uses) WITH ORDINALITY o(u, n) ORDER BY o.n LOOP
    SELECT * INTO p FROM north_star_internal.currency_paper(company, target_type, one.target);
    IF p.entry IS NULL AND one.pending IS NOT NULL THEN
      p.entry := NULL; p.currency := s.currency; p.account := s.account; p.day := s.day; p.left_amount := one.amount; p.left_home := one.pending;
    ELSIF p.entry IS NULL THEN RAISE EXCEPTION 'openItemPost.carryInRequired'; END IF;
    IF p.currency <> s.currency OR one.amount <= 0 OR one.amount > s.left_amount OR one.amount > p.left_amount THEN
      RAISE EXCEPTION 'ledger.settlementDiverged'; END IF;
    n := one.n; target := one.target; amount := one.amount; control := p.account; day := greatest(s.day, p.day);
    target_home := north_star_internal.currency_let_go(p.left_home, one.amount, p.left_amount);
    source_home := north_star_internal.currency_let_go(s.left_home, one.amount, s.left_amount);
    -- A credit lets go of what its own paper does; the odd cent of a rest stays with the rest.
    IF s.follows = p.entry AND one.amount < s.left_amount AND target_home <= s.left_home THEN source_home := target_home; END IF;
    s.left_amount := s.left_amount - one.amount; s.left_home := s.left_home - source_home;
    -- What left us is worth more than the bill carried: a loss. What came is worth more: a gain.
    SELECT r.result INTO result FROM north_star_internal.currency_use_result(
      CASE (SELECT a.kind_role_id FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, control))
        WHEN 'northstar.ledger:role.payable' THEN 'payable' ELSE 'receivable' END, source_home, target_home) r;
    RETURN NEXT; END LOOP; END $$;

-- The lines of an entry that books the difference of these uses, or turns it back: every account
-- once on a side, in home money alone. Worked out from the stored rows wherever it is asked.
CREATE FUNCTION north_star_internal.currency_use_lines(company uuid, granted uuid, back boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH each AS (SELECT s.control_account_id, s.result_account_id, k.role_class, s.source_home - s.target_home AS more, a.kind_role_id = 'northstar.ledger:role.payable' AS owing
      FROM platform.open_item_settlements s
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (s.tenant_id, s.environment_id, s.company_id, s.control_account_id)
      JOIN platform.ledger_accounts r ON (r.tenant_id, r.environment_id, r.company_id, r.account_id) = (s.tenant_id, s.environment_id, s.company_id, s.result_account_id)
      JOIN platform.ledger_core_roles k ON k.role_id = r.kind_role_id
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
        AND CASE WHEN $3 THEN s.undo_grant ELSE s.grant_id END = $2),
  -- A debit counts up. Owed to us: more came than was carried, and the account is short of it.
  moved AS (SELECT control_account_id AS account, sum(CASE WHEN owing THEN -more ELSE more END) AS net, 1 AS nth FROM each GROUP BY 1
    UNION ALL SELECT result_account_id, sum(CASE WHEN owing THEN more ELSE -more END), CASE role_class WHEN 'income' THEN 2 ELSE 3 END FROM each GROUP BY 1, role_class)
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', m.account, 'side', CASE WHEN (m.net > 0) <> $3 THEN 'D' ELSE 'C' END, 'home', abs(m.net)::bigint)
      ORDER BY m.nth, m.account), '[]') FROM moved m WHERE m.net <> 0 $$;

-- The rows a grant names, as the design's own table holds them now, and what is still owed on
-- each paper there. The caller never says an amount: it is read here.
CREATE FUNCTION north_star_internal.currency_uses_stored(storage jsonb, binding jsonb, ids uuid[])
RETURNS TABLE (n integer, id uuid, company uuid, source uuid, target uuid, amount numeric, archived boolean, fresh boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE lines jsonb; relation text; BEGIN
  SELECT h INTO STRICT lines FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = binding#>>'{application,entityId}';
  relation := 'SELECT r#>>''{relationColumn,physicalName}'' FROM jsonb_array_elements($1) r WHERE r->>''relationId'' = $2';
  DECLARE paying text; paid text; BEGIN
    EXECUTE relation INTO STRICT paying USING storage->'relations', binding#>>'{application,sourceRelationId}';
    EXECUTE relation INTO STRICT paid USING storage->'relations', binding#>>'{application,targetRelationId}';
    RETURN QUERY EXECUTE format('SELECT o.n::integer, a.record_id, a.legal_entity_id, a.%I, a.%I, a.%I::numeric, a.archived_at IS NOT NULL, a.xmin = pg_current_xact_id_if_assigned()::xid'
      ' FROM unnest($3) WITH ORDINALITY o(id, n) JOIN north_star_module.%I a ON (a.tenant_id, a.environment_id, a.record_id) = ($1, $2, o.id) ORDER BY o.n',
      paying, paid, north_star_internal.ledger_bound_column(lines, binding#>>'{application,amountFieldId}'), lines->>'physicalTableName')
      USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), ids; END; END $$;

-- What the record itself says is still owed on it, in minor units.
CREATE FUNCTION north_star_internal.currency_owed(storage jsonb, item jsonb, record uuid, currency text) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE paper jsonb; owed numeric; BEGIN
  SELECT h INTO STRICT paper FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT (h.%I * 10::numeric ^ c.minor_unit) FROM north_star_module.%I h, platform.ledger_currencies c'
    ' WHERE (h.tenant_id, h.environment_id, h.record_id, c.currency_code) = ($1, $2, $3, $4)',
    north_star_internal.ledger_bound_column(paper, item->>'balanceFieldId'), paper->>'physicalTableName')
    INTO owed USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), record, currency;
  RETURN owed::bigint; END $$;

-- Run by the one act that puts a payment on its paper, or takes it off, behind its rows and under
-- the locks of both papers, which that act holds. In home money it does nothing.
CREATE FUNCTION platform.open_item_settle(grant_key uuid, released uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; applying boolean; company uuid; paying uuid; books platform.ledger_companies; chosen platform.currency_setups;
  ids uuid[]; paper record; lines jsonb; day date; entry uuid; n integer; one record; storage jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- Nobody here has another currency: nothing carries a rate, nothing more is read, and a use that
  -- is not in order is told in the words of before.
  IF NOT EXISTS (SELECT FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id) = (t, e)) THEN RETURN; END IF;
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id, a.environment_id, a.grant_id) = (t, e, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
      OR g.capability_id NOT IN ('northstar.openitem:capability.open_item_apply', 'northstar.openitem:capability.open_item_unapply')
      OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  applying := g.capability_id = 'northstar.openitem:capability.open_item_apply';
  binding := north_star_internal.open_item_post_binding(released, g.operation_id, g.capability_id);
  paying := (g.input->>'recordId')::uuid;
  ids := CASE WHEN applying THEN ARRAY(SELECT (l->>'applicationId')::uuid FROM jsonb_array_elements(g.input#>'{arguments,lines}') WITH ORDINALITY o(l, n) ORDER BY o.n)
    ELSE ARRAY(SELECT o.id::uuid FROM jsonb_array_elements_text(g.input#>'{arguments,applicationIds}') WITH ORDINALITY o(id, n) ORDER BY o.n) END;
  SELECT min(u.company::text)::uuid, count(*) INTO company, n FROM north_star_internal.currency_uses_stored(storage, binding, ids) u
    WHERE u.source = paying AND u.fresh AND u.archived <> applying;
  IF n <> cardinality(ids) THEN RAISE EXCEPTION 'ledger.settlementDiverged'; END IF;
  SELECT * INTO paper FROM north_star_internal.currency_paper(company, binding#>>'{source,entityId}', paying);
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  -- Home money, or a paper that is in no entry: nothing carries a rate.
  IF paper.entry IS NULL OR books.home_currency IS NULL OR books.home_currency = paper.currency THEN RETURN; END IF;
  IF applying THEN
    SELECT * INTO chosen FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company) ORDER BY s.revision DESC LIMIT 1;
    INSERT INTO platform.open_item_settlements (tenant_id, environment_id, company_id, application_entity, application_id, source_entity, source_id,
        target_entity, target_id, currency_code, amount, source_home, target_home, control_account_id, result_account_id, grant_id)
      SELECT t, e, company, binding#>>'{application,entityId}', ids[w.n], binding#>>'{source,entityId}', paying, binding#>>'{target,entityId}', w.target,
          paper.currency, w.amount, w.source_home, w.target_home, w.control,
          CASE w.result WHEN 'gain' THEN chosen.gain_account_id WHEN 'loss' THEN chosen.loss_account_id END, grant_key
        FROM north_star_internal.currency_use_shares(company, binding#>>'{source,entityId}', paying, binding#>>'{target,entityId}',
          (SELECT jsonb_agg(jsonb_build_object('target', u.target, 'amount', north_star_internal.ledger_minor_units(u.amount, c.minor_unit)) ORDER BY u.n)
            FROM north_star_internal.currency_uses_stored(storage, binding, ids) u JOIN platform.ledger_currencies c ON c.currency_code = paper.currency)) w;
    SELECT max(p.day) INTO day FROM platform.open_item_settlements s
      CROSS JOIN LATERAL (SELECT x.day FROM north_star_internal.currency_paper(company, s.source_entity, s.source_id) x
        UNION ALL SELECT x.day FROM north_star_internal.currency_paper(company, s.target_entity, s.target_id) x) p
      WHERE (s.tenant_id, s.environment_id, s.grant_id) = (t, e, grant_key);
    -- Of the period of the payment (IAS 21.28); in a closed month its end has told it already.
    day := greatest(day, books.books_start, books.closed_through + 1);
  ELSE
    day := north_star_internal.ledger_business_day(company, clock_timestamp());
    SELECT greatest(day, max(x.accounting_date)) INTO day FROM platform.open_item_settlements s
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (s.tenant_id, s.environment_id, s.consequence_entry)
      WHERE (s.tenant_id, s.environment_id, s.application_entity) = (t, e, binding#>>'{application,entityId}') AND s.application_id = ANY (ids);
    UPDATE platform.open_item_settlements s SET undone_on = day, undo_grant = grant_key, undo_xact = pg_current_xact_id()
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.application_entity, s.source_id) = (t, e, company, binding#>>'{application,entityId}', paying)
        AND s.application_id = ANY (ids) AND s.undone_on IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> cardinality(ids) THEN RAISE EXCEPTION 'ledger.settlementMissing'; END IF; END IF;
  -- What the rows say is left is what the records say is owed.
  FOR one IN SELECT DISTINCT p.record, p.source, p.entity FROM platform.open_item_settlements s
      CROSS JOIN LATERAL (VALUES (s.source_id, true, s.source_entity), (s.target_id, false, s.target_entity)) p(record, source, entity)
      WHERE (s.tenant_id, s.environment_id) = (t, e) AND CASE WHEN applying THEN s.grant_id ELSE s.undo_grant END = grant_key LOOP
    IF north_star_internal.currency_owed(storage, binding->CASE WHEN one.source THEN 'source' ELSE 'target' END, one.record, paper.currency)
        IS DISTINCT FROM (SELECT p.left_amount FROM north_star_internal.currency_paper(company, one.entity, one.record) p) THEN
      RAISE EXCEPTION 'ledger.settlementDiverged'; END IF; END LOOP;
  lines := north_star_internal.currency_use_lines(company, grant_key, NOT applying);
  IF lines = '[]' THEN RETURN; END IF;
  -- A press may go on: with the void of a paper that was just taken off, or with its next use. Its
  -- papers are held, so the books row is the next lock; where an entry was written before it, or
  -- a plan stands, there is nothing to add.
  IF coalesce(current_setting('north_star.ledger_entry_written', true), '') = '' THEN
    PERFORM north_star_internal.currency_paper_plan(company, NULL, ARRAY(SELECT DISTINCT p.record FROM platform.open_item_settlements s
      CROSS JOIN LATERAL (VALUES (s.source_id), (s.target_id)) p(record)
      WHERE (s.tenant_id, s.environment_id) = (t, e) AND CASE WHEN applying THEN s.grant_id ELSE s.undo_grant END = grant_key), NULL); END IF;
  entry := north_star_internal.ledger_write_entry(released, company, 'manual', jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), paper.currency,
    (SELECT jsonb_agg(jsonb_build_object('accountId', l->'accountId', 'side', l->'side', 'amount', 0) ORDER BY o.n) FROM jsonb_array_elements(lines) WITH ORDINALITY o(l, n)),
    jsonb_build_object('operationReceiptId', g.invocation_id, 'entryOrdinal', 1, 'grantId', grant_key,
      'reasonCode', CASE WHEN applying THEN 'settlement.exchange' ELSE 'settlement.exchangeBack' END), NULL);
  IF applying THEN
    UPDATE platform.open_item_settlements s SET consequence_entry = entry WHERE (s.tenant_id, s.environment_id, s.grant_id) = (t, e, grant_key) AND s.result_account_id IS NOT NULL;
  ELSE
    UPDATE platform.open_item_settlements s SET undo_entry = entry WHERE (s.tenant_id, s.environment_id, s.undo_grant) = (t, e, grant_key) AND s.result_account_id IS NOT NULL; END IF; END $$;

-- At commit, for each row: both papers still add up, and the entry it names is what its rows say.
CREATE FUNCTION north_star_internal.open_item_settlement_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.open_item_settlements; p record; BEGIN
  SELECT * INTO s FROM platform.open_item_settlements x WHERE (x.tenant_id, x.environment_id, x.application_entity, x.application_id)
    = (NEW.tenant_id, NEW.environment_id, NEW.application_entity, NEW.application_id);
  FOR p IN SELECT q.* FROM north_star_internal.currency_paper(s.company_id, s.source_entity, s.source_id) q
      UNION ALL SELECT q.* FROM north_star_internal.currency_paper(s.company_id, s.target_entity, s.target_id) q LOOP
    IF p.left_amount < 0 OR p.left_home < 0 OR (p.left_amount = 0 AND p.left_home <> 0) THEN RAISE EXCEPTION 'ledger.settlementDiverged'; END IF; END LOOP;
  IF s.result_account_id IS NOT NULL AND (s.consequence_entry IS NULL AND north_star_internal.currency_use_lines(s.company_id, s.grant_id, false) <> '[]'
      OR s.undone_on IS NOT NULL AND s.undo_entry IS NULL AND north_star_internal.currency_use_lines(s.company_id, s.undo_grant, true) <> '[]') THEN
    RAISE EXCEPTION 'ledger.settlementHalf'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER open_item_settlements_whole AFTER INSERT OR UPDATE ON platform.open_item_settlements
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_settlement_whole();

-- An entry for such a difference belongs to the uses that name it, and to nothing else.
CREATE FUNCTION north_star_internal.open_item_settlement_named() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.open_item_settlements s WHERE (s.tenant_id, s.environment_id, s.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
      AND CASE NEW.reason_code WHEN 'settlement.exchange' THEN s.consequence_entry ELSE s.undo_entry END = NEW.entry_id) THEN
    RAISE EXCEPTION 'ledger.settlementHalf'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER ledger_entries_settlement_named AFTER INSERT ON platform.ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reason_code IN ('settlement.exchange', 'settlement.exchangeBack'))
  EXECUTE FUNCTION north_star_internal.open_item_settlement_named();

-- No use of a paper that carries a rate without its row, and none taken back without saying so:
-- asked at commit of every used-up yes, whoever wrote the rows (0153, 0183).
ALTER FUNCTION north_star_internal.open_item_verify_legs(platform.open_item_approval_grants) RENAME TO open_item_verify_legs_v2;
CREATE FUNCTION north_star_internal.open_item_verify_legs(g platform.open_item_approval_grants) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; applying boolean := g.capability_id = 'northstar.openitem:capability.open_item_apply'; BEGIN
  PERFORM north_star_internal.open_item_verify_legs_v2(g);
  IF NOT applying AND g.capability_id <> 'northstar.openitem:capability.open_item_unapply' THEN RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id) = (g.tenant_id, g.environment_id)) THEN RETURN; END IF;
  binding := north_star_internal.open_item_post_binding(g.release_id, g.operation_id, g.capability_id);
  IF EXISTS (SELECT FROM platform.open_item_post_dispositions d JOIN platform.ledger_companies c ON (c.tenant_id, c.environment_id, c.company_id) = (d.tenant_id, d.environment_id, d.company_id)
        WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (g.tenant_id, g.environment_id, binding#>>'{source,entityId}', (g.input->>'recordId')::uuid)
          AND d.reason_code IN ('openItem.issue', 'openItem.carryIn') AND d.entry_id IS NOT NULL AND c.home_currency <> d.currency_code)
     AND (SELECT count(*) FROM platform.open_item_settlements s WHERE (s.tenant_id, s.environment_id) = (g.tenant_id, g.environment_id)
        AND CASE WHEN applying THEN s.grant_id ELSE s.undo_grant END = g.grant_id)
       <> jsonb_array_length(coalesce(g.input#>'{arguments,lines}', g.input#>'{arguments,applicationIds}')) THEN
    RAISE EXCEPTION 'ledger.settlementMissing'; END IF; END $$;

-- What a person reads before the yes: the shares, the gain and the loss of the uses they are about
-- to make, or to take back. It asks the right of that very act.
CREATE FUNCTION platform.open_item_settle_preview(released uuid, operation text, company uuid, paying uuid, uses jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; paper record; home platform.ledger_currencies; minor smallint; told jsonb; amounts jsonb; closed date; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId' = operation AND o->>'lifecycle' = 'active';
  binding := CASE WHEN op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' THEN op#>'{openItem,apply}' ELSE op->'openItem' END;
  IF binding->>'bindingVersion' NOT IN ('openItem.apply/v1', 'openItem.unapply/v1') IS NOT FALSE
     OR NOT EXISTS (SELECT FROM unnest(ARRAY[binding#>>'{source,entityId}', binding#>>'{application,entityId}', op#>>'{openItem,issue,item,entityId}']) r(id)
       WHERE r.id IS NOT NULL AND north_star_internal.ledger_may(company, op->>'permissionId', r.id)) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  SELECT * INTO paper FROM north_star_internal.currency_paper(company, binding#>>'{source,entityId}', paying);
  SELECT c.* INTO home FROM platform.ledger_companies b JOIN platform.ledger_currencies c ON c.currency_code = b.home_currency
    WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company);
  IF paper.entry IS NULL OR home.currency_code IS NULL OR home.currency_code = paper.currency THEN RETURN NULL; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = paper.currency;
  SELECT jsonb_agg(o.u || jsonb_build_object('amount', north_star_internal.ledger_minor_units((o.u->>'amount')::numeric, minor)) ORDER BY o.n) INTO amounts
    FROM jsonb_array_elements(uses) WITH ORDINALITY o(u, n) WHERE binding->>'bindingVersion' = 'openItem.apply/v1';
  -- The later day of the papers is closed: it is booked on the first day that is open.
  SELECT b.closed_through INTO closed FROM platform.ledger_companies b WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company);
  IF closed IS NOT NULL AND amounts IS NOT NULL AND closed < (SELECT max(w.day) FROM north_star_internal.currency_use_shares(company, binding#>>'{source,entityId}', paying,
      binding#>>'{target,entityId}', amounts) w) THEN closed := NULL; END IF;
  WITH each AS (SELECT w.result, abs(w.source_home - w.target_home) AS home, r.account
      FROM north_star_internal.currency_use_shares(company, binding#>>'{source,entityId}', paying, binding#>>'{target,entityId}', coalesce(amounts, '[]')) w
      LEFT JOIN LATERAL (SELECT CASE w.result WHEN 'gain' THEN s.gain_account_id ELSE s.loss_account_id END AS account FROM platform.currency_setups s
        WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company) ORDER BY s.revision DESC LIMIT 1) r ON true
      WHERE binding->>'bindingVersion' = 'openItem.apply/v1' AND w.result IS NOT NULL
    UNION ALL SELECT CASE WHEN k.role_class = 'income' THEN 'loss' ELSE 'gain' END, abs(s.source_home - s.target_home), s.result_account_id
      FROM platform.open_item_settlements s JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
          = (s.tenant_id, s.environment_id, s.company_id, s.result_account_id) JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      WHERE binding->>'bindingVersion' = 'openItem.unapply/v1' AND (s.tenant_id, s.environment_id, s.company_id, s.source_id) = (t, e, company, paying)
        AND s.undone_on IS NULL AND uses @> to_jsonb(ARRAY[jsonb_build_object('id', s.application_id)]))
  SELECT coalesce(jsonb_agg(jsonb_build_object('result', x.result, 'amount', round(x.home / 10::numeric ^ home.minor_unit, home.minor_unit)::text,
      'account', a.account_code || ' ' || a.label) ORDER BY x.result, a.account_code), '[]') INTO told
    FROM (SELECT y.result, y.account, sum(y.home) AS home FROM each y GROUP BY 1, 2) x
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, x.account);
  RETURN jsonb_build_object('currency', home.currency_code, 'results', told)
    || CASE WHEN closed IS NULL OR amounts IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('bookedOn', to_char(closed + 1, 'YYYY-MM-DD')) END; END $$;

-- The paper a credit is for: the one its own link names, or the one the same press uses it on (a
-- write-off names none). The setting only says which; that the credit is then used on it, whole,
-- in this very transaction is asked at commit (currency_entry_checked).
CREATE FUNCTION north_star_internal.currency_credited(company uuid, entity text, record uuid, only_linked boolean) RETURNS TABLE (of_entity text, of_record uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  released uuid; item jsonb; storage jsonb; paper jsonb; named text; BEGIN
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
  SELECT i INTO item FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    CROSS JOIN LATERAL (SELECT coalesce(o#>'{openItem,item}', o#>'{openItem,issue,item}') AS i) x
    WHERE i->>'entityId' = entity AND i#>>'{credits,invoiceRelationId}' IS NOT NULL LIMIT 1;
  IF item IS NOT NULL THEN
    storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
    SELECT h INTO STRICT paper FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = entity AND h ? 'legalEntity';
    EXECUTE format('SELECT h.%I FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.legal_entity_id, h.record_id) = ($1, $2, $3, $4)',
      (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = item#>>'{credits,invoiceRelationId}'),
      paper->>'physicalTableName') INTO of_record USING t, e, company, record;
    IF of_record IS NOT NULL THEN of_entity := item#>>'{credits,invoice,entityId}'; RETURN NEXT; RETURN; END IF; END IF;
  IF only_linked THEN RETURN; END IF;
  named := nullif(current_setting('north_star.credit_used_on', true), '');
  IF named IS NULL THEN RETURN; END IF;
  SELECT d.entity_id, d.record_id INTO of_entity, of_record FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.record_id::text) = (t, e, company, named)
      AND d.reason_code IN ('openItem.issue', 'openItem.carryIn') AND d.entry_id IS NOT NULL;
  IF of_record IS NULL THEN RAISE EXCEPTION 'ledger.creditUsedOn'; END IF;
  RETURN NEXT; END $$;

-- What a paper in another currency is worth at home when it is issued. Money, a bill and an
-- invoice: at the rate of its day. A credit: what the paper it is for lets go of, and what is over
-- at the rate of that paper.
CREATE FUNCTION north_star_internal.currency_paper_worth(company uuid, entity text, record uuid, currency text, day date, lines jsonb)
RETURNS TABLE (rate numeric, rate_day date, factor_id uuid, from_what text, follows uuid, home_total numeric)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE home text; whole numeric; owed bigint; credited record; p record; x platform.ledger_entries; f platform.dated_factors; part bigint; BEGIN
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company);
  SELECT coalesce(sum((l->>'amount')::bigint) FILTER (WHERE l->>'side' = 'D'), 0),
      sum((l->>'amount')::bigint) FILTER (WHERE l->>'roleId' IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable'))
    INTO whole, owed FROM jsonb_array_elements(lines) l;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' IN
      ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds', 'northstar.ledger:role.currency_clearing')) THEN
    SELECT * INTO credited FROM north_star_internal.currency_credited(company, entity, record, false);
    IF credited.of_record IS NOT NULL THEN SELECT * INTO p FROM north_star_internal.currency_paper(company, credited.of_entity, credited.of_record); 
      IF p.entry IS NOT NULL AND p.currency = currency_paper_worth.currency THEN
        SELECT * INTO STRICT x FROM platform.ledger_entries y WHERE (y.tenant_id, y.environment_id, y.entry_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p.entry);
        part := least(owed, p.left_amount);
        RETURN QUERY SELECT x.rate, x.rate_day, x.rate_factor_id, 'credited', x.entry_id,
          CASE WHEN part > 0 THEN north_star_internal.currency_let_go(p.left_home, part, p.left_amount) ELSE 0 END
            + north_star_internal.currency_home_total(whole - part, x.rate, currency_paper_worth.currency, home);
        RETURN; END IF; END IF; END IF;
  f := north_star_internal.currency_rate_for(company, currency_paper_worth.currency, day);
  RETURN QUERY SELECT f.factor, f.factor_date, f.factor_id, 'rate', NULL::uuid,
    north_star_internal.currency_home_total(whole, f.factor, currency_paper_worth.currency, home); END $$;

-- The most a credit can be worth at home: the share of what its paper carried before this credit was
-- used on it, and what is over at the rate of that paper. Two cents are left for the shares of
-- several uses in one press. Asked at commit (currency_entry_checked).
CREATE FUNCTION north_star_internal.currency_credit_most(company uuid, paper_entry uuid, credit uuid, whole numeric, rate numeric, currency text, home text) RETURNS numeric
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT 2 + CASE WHEN u.held <= 0 THEN 0 ELSE north_star_internal.currency_let_go(u.carried, least($4, u.held), u.held) END
      + north_star_internal.currency_home_total(greatest($4 - u.held, 0), $5, $6, $7)
    FROM platform.open_item_post_dispositions d
    CROSS JOIN LATERAL north_star_internal.currency_paper($1, d.entity_id, d.record_id) p
    CROSS JOIN LATERAL (SELECT p.left_amount + coalesce(sum(s.amount), 0) AS held, p.left_home + coalesce(sum(s.target_home), 0) AS carried
      FROM platform.open_item_settlements s WHERE (s.tenant_id, s.environment_id, s.company_id, s.target_id) = (d.tenant_id, d.environment_id, $1, d.record_id)
        AND s.undone_on IS NULL AND (s.source_id = $3 OR s.settled_xact = pg_current_xact_id_if_assigned())) u
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.entry_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2)
      AND d.reason_code IN ('openItem.issue', 'openItem.carryIn') $$;

-- The two parts of the plan of a payment whose account is in the money of the books: the account
-- in between, and what the bank shows. Refused where that amount is not said yet.
CREATE FUNCTION north_star_internal.currency_cash_between(company uuid, item_id uuid, cash uuid, currency text, OUT between_id uuid, OUT moved bigint, OUT home text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); a platform.ledger_accounts; n integer; typed numeric; BEGIN
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, cash);
  IF coalesce(a.takes_currency, home) <> home THEN RAISE EXCEPTION 'ledger.accountCurrency: %, %, %', a.account_code || ' ' || a.label, a.takes_currency, currency; END IF;
  typed := north_star_internal.currency_cash_moved(item_id);
  IF typed IS NULL THEN RAISE EXCEPTION 'ledger.cashMovedNeeded: %, %, %', a.account_code || ' ' || a.label, home, currency; END IF;
  SELECT count(*), min(x.account_id::text)::uuid INTO n, between_id FROM platform.ledger_accounts x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.kind_role_id) = (t, e, company, 'northstar.ledger:role.currency_clearing') AND x.active;
  IF n <> 1 THEN RAISE EXCEPTION 'ledger.clearingAccount: %', n; END IF;
  moved := north_star_internal.ledger_minor_units(typed, (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = home)); END $$;

-- Stores, for the entry the writer is about to write, which money changed its currency with it.
CREATE FUNCTION north_star_internal.currency_paper_exchange(company uuid, currency text, day date, lines jsonb, provenance jsonb) RETURNS platform.currency_exchanges
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; owed jsonb; between_line jsonb; cash uuid; b record; made platform.currency_exchanges; out_of_us boolean; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id, a.environment_id, a.grant_id) = (t, e, (provenance->>'grantId')::uuid)
    AND a.consumed_xact = pg_current_xact_id() AND a.input->>'recordId' = provenance->>'recordId';
  SELECT l INTO owed FROM jsonb_array_elements(lines) l WHERE l->>'roleId' IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable');
  SELECT l INTO between_line FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.currency_clearing';
  IF g.grant_id IS NULL OR owed IS NULL OR between_line IS NULL OR jsonb_array_length(lines) <> 2 THEN RAISE EXCEPTION 'ledger.exchangeUnbound'; END IF;
  cash := north_star_internal.open_item_chosen_cash((provenance->>'recordId')::uuid);
  IF cash IS NULL THEN RAISE EXCEPTION 'ledger.exchangeUnbound'; END IF;
  SELECT * INTO b FROM north_star_internal.currency_cash_between(company, (provenance->>'recordId')::uuid, cash, currency);
  IF b.between_id <> (between_line->>'accountId')::uuid THEN RAISE EXCEPTION 'ledger.exchangeUnbound'; END IF;
  -- It leaves our account where the paper takes off what is owed by us, or gives back what was owed to us.
  out_of_us := owed->>'side' = 'D';
  INSERT INTO platform.currency_exchanges (tenant_id, environment_id, company_id, exchange_id, moved_on, from_account_id, to_account_id, between_account_id,
      from_currency, to_currency, left_amount, arrived_amount, home_amount, principal_id, invocation_id, paper_entity, paper_id)
    VALUES (t, e, company, gen_random_uuid(), day, CASE WHEN out_of_us THEN cash ELSE (owed->>'accountId')::uuid END, CASE WHEN out_of_us THEN (owed->>'accountId')::uuid ELSE cash END,
      b.between_id, CASE WHEN out_of_us THEN b.home ELSE currency END, CASE WHEN out_of_us THEN currency ELSE b.home END,
      CASE WHEN out_of_us THEN b.moved ELSE (owed->>'amount')::bigint END, CASE WHEN out_of_us THEN (owed->>'amount')::bigint ELSE b.moved END, b.moved,
      nullif(current_setting('north_star.principal_id', true), '')::uuid, g.invocation_id, provenance->>'sourceTypeId', (provenance->>'recordId')::uuid)
    RETURNING * INTO made;
  RETURN made; END $$;

-- Before the first entry of a press that will write more than one: the paper and its use, or the
-- paper and the money that changed its currency. It takes the books row alone, so nothing behind
-- it is waited for, and says so to the writer.
CREATE FUNCTION north_star_internal.currency_paper_plan(company uuid, series text, papers uuid[], undoing uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF EXISTS (SELECT FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) = (t, e, pg_current_xact_id())
      AND s.began_at = transaction_timestamp()) THEN RETURN; END IF;
  IF coalesce(current_setting('north_star.ledger_entry_written', true), '') <> '' THEN RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) AND c.books_start IS NOT NULL FOR NO KEY UPDATE;
  IF FOUND THEN INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences, mirrors, currency_papers)
    VALUES (t, e, company, '{}', CASE WHEN series IS NULL THEN '{}' ELSE ARRAY[series] END, CASE WHEN undoing IS NULL THEN '{}' ELSE ARRAY[undoing] END, papers); END IF; END $$;

-- The post of a paper, with what belongs to it in another currency around it. In home money, and
-- for a company without other currencies, it is the one of before (0375) and nothing else.
ALTER FUNCTION platform.open_item_post(uuid, uuid, text, uuid) RENAME TO open_item_post_alone;
ALTER FUNCTION platform.open_item_post_alone(uuid, uuid, text, uuid) SET SCHEMA north_star_internal;
CREATE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; x platform.currency_exchanges; d platform.open_item_post_dispositions; storage jsonb; paper jsonb;
  company uuid; currency text; issuing boolean; entry uuid; day date; half integer; told jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id, a.environment_id, a.grant_id) = (t, e, grant_key);
  -- No company of this place has another currency: the plain way, and no question asked.
  IF g.grant_id IS NULL OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.input->>'recordId' IS DISTINCT FROM item_id::text
      OR NOT EXISTS (SELECT FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id) = (t, e)) THEN
    PERFORM north_star_internal.open_item_post_alone(grant_key, released, operation, item_id); RETURN; END IF;
  binding := north_star_internal.open_item_post_binding(released, operation, g.capability_id);
  issuing := g.capability_id = 'northstar.openitem:capability.open_item_issue';
  IF issuing THEN
    storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
    SELECT h INTO STRICT paper FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = binding#>>'{item,entityId}' AND h ? 'legalEntity';
    EXECUTE format('SELECT h.legal_entity_id, h.%I::text FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.record_id) = ($1, $2, $3)',
      north_star_internal.ledger_bound_column(paper, binding#>>'{item,currencyFieldId}'), paper->>'physicalTableName') INTO company, currency USING t, e, item_id;
    IF (g.input->'arguments' ? 'cashMoved' OR EXISTS (SELECT FROM platform.open_item_approval_grants a WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.consumed_xact)
          = (t, e, g.invocation_id, g.consumed_xact) AND a.capability_id = 'northstar.openitem:capability.open_item_apply'))
        AND EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) AND c.home_currency <> currency) THEN
      PERFORM north_star_internal.currency_paper_plan(company, binding#>>'{item,number,sequenceId}', ARRAY[item_id], NULL); END IF;
  ELSE
    SELECT * INTO x FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.paper_id, r.paper_entity) = (t, e, item_id, binding#>>'{item,entityId}');
    IF x.exchange_id IS NOT NULL THEN
      PERFORM north_star_internal.currency_paper_plan(x.company_id, NULL, ARRAY[item_id], (SELECT p.entry_id FROM platform.open_item_post_dispositions p
        WHERE (p.tenant_id, p.environment_id, p.entity_id, p.record_id, p.reason_code) = (t, e, x.paper_entity, x.paper_id, 'openItem.issue'))); END IF; END IF;
  PERFORM north_star_internal.open_item_post_alone(grant_key, released, operation, item_id);
  SELECT * INTO d FROM platform.open_item_post_dispositions p WHERE (p.tenant_id, p.environment_id, p.grant_id) = (t, e, grant_key);
  IF issuing THEN
    SELECT * INTO x FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.paper_id, r.paper_entity, r.claimed_xact)
      = (t, e, item_id, binding#>>'{item,entityId}', pg_current_xact_id()); END IF;
  IF x.exchange_id IS NULL OR d.entry_id IS NULL THEN RETURN; END IF;
  -- The other half, in the money of the books, on the account the bank shows it on.
  SELECT y.accounting_date INTO day FROM platform.ledger_entries y WHERE (y.tenant_id, y.environment_id, y.entry_id) = (t, e, d.entry_id);
  told := jsonb_build_object('operationReceiptId', g.invocation_id, 'entryOrdinal', 2, 'exchangeId', x.exchange_id);
  IF issuing THEN
    half := CASE WHEN x.from_currency = d.currency_code THEN 1 ELSE 2 END;
    UPDATE platform.currency_exchanges r SET from_entry = CASE half WHEN 1 THEN d.entry_id END, to_entry = CASE half WHEN 2 THEN d.entry_id END
      WHERE (r.tenant_id, r.environment_id, r.exchange_id) = (t, e, x.exchange_id);
    entry := north_star_internal.ledger_write_entry(released, x.company_id, 'manual', jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')),
      CASE half WHEN 1 THEN x.to_currency ELSE x.from_currency END,
      CASE half WHEN 1 THEN jsonb_build_array(jsonb_build_object('accountId', x.to_account_id, 'side', 'D', 'amount', x.arrived_amount), jsonb_build_object('accountId', x.between_account_id, 'side', 'C', 'amount', x.arrived_amount))
        ELSE jsonb_build_array(jsonb_build_object('accountId', x.between_account_id, 'side', 'D', 'amount', x.left_amount), jsonb_build_object('accountId', x.from_account_id, 'side', 'C', 'amount', x.left_amount)) END,
      told || jsonb_build_object('reasonCode', 'currency.exchange', 'homeAmount', x.home_amount), NULL);
    UPDATE platform.currency_exchanges r SET from_entry = coalesce(r.from_entry, entry), to_entry = coalesce(r.to_entry, entry)
      WHERE (r.tenant_id, r.environment_id, r.exchange_id) = (t, e, x.exchange_id);
  ELSE
    half := CASE WHEN x.from_currency = d.currency_code THEN 1 ELSE 2 END;
    UPDATE platform.currency_exchanges r SET undone_on = day, undo_reason = nullif(g.input#>>'{arguments,reason}', ''), undo_invocation = g.invocation_id, undo_xact = pg_current_xact_id(),
        undo_from_entry = CASE half WHEN 1 THEN d.entry_id END, undo_to_entry = CASE half WHEN 2 THEN d.entry_id END
      WHERE (r.tenant_id, r.environment_id, r.exchange_id) = (t, e, x.exchange_id);
    entry := CASE half WHEN 1 THEN x.to_entry ELSE x.from_entry END;
    entry := north_star_internal.ledger_write_entry(released, x.company_id, 'manual', jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')),
      CASE half WHEN 1 THEN x.to_currency ELSE x.from_currency END,
      (SELECT jsonb_agg(jsonb_build_object('accountId', l.account_id, 'side', CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END, 'amount', l.amount) ORDER BY l.line_number)
        FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, entry)),
      told || jsonb_build_object('reasonCode', 'currency.exchangeVoid', 'takesBackEntry', entry), NULL);
    UPDATE platform.currency_exchanges r SET undo_from_entry = coalesce(r.undo_from_entry, entry), undo_to_entry = coalesce(r.undo_to_entry, entry)
      WHERE (r.tenant_id, r.environment_id, r.exchange_id) = (t, e, x.exchange_id); END IF; END $$;

-- One paper alone needs a plan too where its use may write a second entry (0272 is the text of before).
CREATE OR REPLACE FUNCTION platform.ledger_plan_entries(released uuid, company uuid, slips integer, items uuid[], invoices integer, sequences text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; item_table text; period_table text; series text; held uuid[]; several boolean; stored north_star_internal.ledger_entry_plans; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF t IS NULL OR e IS NULL OR released IS NULL OR company IS NULL OR items IS NULL OR sequences IS NULL
     OR (slips >= 0 AND invoices >= 0) IS NOT TRUE THEN RAISE EXCEPTION 'ledger.invalidPlan'; END IF;
  SELECT * INTO stored FROM north_star_internal.ledger_entry_plans s
    WHERE (s.tenant_id, s.environment_id, s.planned_xact) = (t, e, pg_current_xact_id()) AND s.began_at = transaction_timestamp();
  IF stored.company_id <> company THEN RAISE EXCEPTION 'ledger.planOneCompany'; END IF;
  -- Asked again for what is held already (a list opens itself, then its action): nothing to do.
  IF stored.items @> items AND stored.sequences @> sequences THEN RETURN; END IF;
  -- Enrolled in between: the slip then writes an entry nobody planned, which is refused.
  several := invoices + CASE WHEN EXISTS (SELECT FROM platform.stock_accounting_companies b
      WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company)) THEN slips ELSE 0 END > 1
    -- CURRENCY-1: ticked papers of such a company: each may bring the gain or loss of its use with
    -- it. A list that also moves goods does as it did before: beside a slip that books nothing one
    -- paper is one entry, and a plan would ask of it what only stock in the books has.
    OR (invoices > 0 AND slips = 0 AND EXISTS (SELECT FROM platform.currency_setups k WHERE (k.tenant_id, k.environment_id, k.company_id) = (t, e, company)));
  -- A second and wider plan, or a plan after an entry, would take locks out of order.
  -- The counter's own row says that an entry was written, also when the setting was cleared.
  IF stored.company_id IS NOT NULL OR (several AND (coalesce(current_setting('north_star.ledger_entry_written', true), '') <> ''
      OR EXISTS (SELECT FROM platform.ledger_entry_counters n WHERE (n.tenant_id, n.environment_id) = (t, e)
        AND n.last_number > 0 AND n.xmin = pg_current_xact_id()::xid))) THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  -- The key Issue by hand takes for a series (issue-locks.ts), sorted as there.
  FOR series IN SELECT DISTINCT 'northstar.openitem:number:' || t || ':' || e || ':' || company || ':' || q FROM unnest(sequences) q ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(series, 0)); END LOOP;
  IF NOT several THEN RETURN; END IF;
  IF cardinality(items) > 0 THEN
    storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
    SELECT i->>'physicalTableName' INTO item_table FROM jsonb_array_elements(storage->'entities') f
      JOIN jsonb_array_elements(storage->'entities') i ON i->>'entityId' = split_part(f->>'entityId', ':', 1) || ':entity.item'
      WHERE f ? 'factStorage';
    SELECT p->>'physicalTableName' INTO period_table FROM jsonb_array_elements(storage->'entities') p WHERE p ? 'periodLock';
    IF item_table IS NULL OR period_table IS NULL THEN RAISE EXCEPTION 'ledger.invalidPlan'; END IF;
    EXECUTE format('SELECT array_agg(i.record_id) FROM (SELECT record_id FROM north_star_module.%I'
      ' WHERE (tenant_id, environment_id) = ($1, $2) AND record_id = ANY($3) ORDER BY record_id FOR NO KEY UPDATE) i', item_table)
      INTO held USING t, e, items;
    EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id, legal_entity_id) = ($1, $2, $3)'
      ' AND archived_at IS NULL FOR NO KEY UPDATE) p', period_table) USING t, e, company; END IF;
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR NO KEY UPDATE;
  -- A company without books has no row to hold, and no entry is written for it.
  IF FOUND THEN INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences)
    VALUES (t, e, company, coalesce(held, '{}'), sequences); END IF; END $$;

-- The card takes home money only, and only where that is Canadian dollars (0117): what a paper with
-- a rate lets go of is worked out in one place alone, and the card is not there.
CREATE FUNCTION north_star_internal.card_home_money() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
      AND c.home_currency <> 'CAD') THEN RAISE EXCEPTION 'card.currencyUnsupported'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER card_home_money BEFORE INSERT ON platform.card_collections FOR EACH ROW EXECUTE FUNCTION north_star_internal.card_home_money();

-- What a posting rule is about to book in another currency when a record takes the step it posts on:
-- the whole, its rate and what that is worth at home, or the refusal the entry would meet. Read
-- before the yes by whoever may take that very step. Nothing where the rule books home money. `answers`:
-- what the step itself fills in, by field, which stands in the record when it is booked and not yet now.
CREATE FUNCTION platform.posting_rule_worth_read(released uuid, operation text, record uuid, answers jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; rule jsonb; storage jsonb; header jsonb; child jsonb; parent text; doc record; leg jsonb; amount numeric; debits numeric := 0; credits numeric := 0; minor smallint; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  -- Home money first: where nobody has set up a second currency there is nothing to read, and no design to
  -- open for it; the entry itself refuses what is not in the money of the books. For one company it is asked
  -- as soon as its record is known, below.
  IF NOT EXISTS (SELECT FROM platform.currency_setups k WHERE (k.tenant_id, k.environment_id) = (t, e)) THEN RETURN NULL; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId' = operation AND o->>'lifecycle' = 'active';
  SELECT r INTO rule FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')#>'{postingRules,rules}', '[]')) r
    WHERE r->>'sourceTypeId' = op#>>'{effect,entity,targetId}' AND r#>>'{post,transitionId}' = op#>>'{effect,transition,targetId}' AND NOT coalesce((r->>'retired')::boolean, false);
  IF rule IS NULL THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = rule->>'sourceTypeId' AND h ? 'legalEntity';
  EXECUTE format('SELECT h.legal_entity_id AS company, h.%I AS day, h.%I::text AS currency FROM north_star_module.%I h'
      ' WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.record_id = $3 AND h.archived_at IS NULL',
    north_star_internal.ledger_bound_column(header, rule->>'dateFieldId'), north_star_internal.ledger_bound_column(header, rule->>'currencyFieldId'),
    header->>'physicalTableName') INTO doc USING t, e, record;
  IF doc.company IS NULL OR NOT north_star_internal.ledger_may(doc.company, op->>'permissionId', rule->>'sourceTypeId') THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF answers ? (rule->>'dateFieldId') THEN doc.day := (answers->>(rule->>'dateFieldId'))::date; END IF;
  IF answers ? (rule->>'currencyFieldId') THEN doc.currency := answers->>(rule->>'currencyFieldId'); END IF;
  IF doc.day IS NULL OR doc.currency IS NULL OR NOT EXISTS (SELECT FROM platform.ledger_companies c
      WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, doc.company) AND c.home_currency <> doc.currency) THEN RETURN NULL; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
  -- Each leg as the step adds it (0210); a balance leg is what the others leave.
  FOR leg IN SELECT value FROM jsonb_array_elements(rule->'legs') LOOP
    CONTINUE WHEN leg#>>'{amount,kind}' = 'balance';
    IF leg->>'scope' = 'line' OR leg#>>'{amount,kind}' = 'lineSum' THEN
      SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId' = rule#>>'{lines,entityId}' AND c ? 'legalEntity';
      SELECT r#>>'{relationColumn,physicalName}' INTO STRICT parent FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = rule#>>'{lines,relationId}';
      EXECUTE format('SELECT sum(l.%I::numeric) FROM north_star_module.%I l WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.%I = $3 AND l.legal_entity_id = $4 AND l.archived_at IS NULL',
        north_star_internal.ledger_bound_column(child, leg#>>'{amount,fieldId}'), child->>'physicalTableName', parent) INTO amount USING t, e, record, doc.company;
    ELSIF answers ? (leg#>>'{amount,fieldId}') THEN amount := (answers->>(leg#>>'{amount,fieldId}'))::numeric;
    ELSE
      EXECUTE format('SELECT h.%I::numeric FROM north_star_module.%I h WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.record_id = $3 AND h.legal_entity_id = $4',
        north_star_internal.ledger_bound_column(header, leg#>>'{amount,fieldId}'), header->>'physicalTableName') INTO amount USING t, e, record, doc.company; END IF;
    IF leg->>'side' = 'D' THEN debits := debits + coalesce(amount, 0); ELSE credits := credits + coalesce(amount, 0); END IF; END LOOP;
  IF greatest(debits, credits) <= 0 THEN RETURN NULL; END IF; BEGIN
    RETURN north_star_internal.currency_worth(doc.company, doc.currency, doc.day, greatest(debits, credits) * 10::numeric ^ minor) || jsonb_build_object('paper', doc.currency);
  EXCEPTION WHEN raise_exception THEN RETURN jsonb_build_object('refused', SQLERRM); END; END $$;

-- Every paper in another currency that is in the books, with its rate, what is open of it, what that
-- carries at home, and what its uses gained or lost. Signed as it stands on what is owed: a payment
-- and a credit stand below nothing. The gate of the books answers who may read it. With `records`
-- only those papers are read, by their own indexes: the figures on one page never walk the rest.
CREATE FUNCTION north_star_internal.currency_source_papers(company uuid, released uuid, pinned_fence bigint, epoch text, only_asks boolean, records uuid[])
RETURNS TABLE (entity text, record uuid, direction text, currency text, home text, rate numeric, rate_day date, left_open numeric, carried numeric, gained numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET plan_cache_mode = force_custom_plan AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT coalesce(platform.ledger_report_access(company, released, pinned_fence, epoch), false) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::numeric, NULL::date, NULL::numeric, NULL::numeric, NULL::numeric; RETURN; END IF;
  RETURN QUERY
    WITH uses AS (SELECT p.entity, p.record, sum(s.amount) AS amount, sum(p.home) AS home,
          sum(CASE WHEN a.kind_role_id = 'northstar.ledger:role.payable' THEN s.target_home - s.source_home ELSE s.source_home - s.target_home END) AS gained
        FROM platform.open_item_settlements s JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
          = (s.tenant_id, s.environment_id, s.company_id, s.control_account_id)
        CROSS JOIN LATERAL (VALUES (s.source_entity, s.source_id, s.source_home), (s.target_entity, s.target_id, s.target_home)) p(entity, record, home)
        WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, currency_source_papers.company) AND s.undone_on IS NULL
          AND (records IS NULL OR s.source_id = ANY (records) OR s.target_id = ANY (records)) GROUP BY 1, 2)
    SELECT d.entity_id, d.record_id, split_part(l.role_id, ':role.', 2), x.currency_code, c.home_currency, trim_scale(x.rate), x.rate_day,
        round(w.sign * (l.amount - coalesce(u.amount, 0)) / 10::numeric ^ k.minor_unit, k.minor_unit),
        round(w.sign * (l.home_amount - coalesce(u.home, 0)) / 10::numeric ^ h.minor_unit, h.minor_unit), round(coalesce(u.gained, 0) / 10::numeric ^ h.minor_unit, h.minor_unit)
      FROM platform.ledger_companies c
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id) = (c.tenant_id, c.environment_id, c.company_id) AND x.currency_code <> c.home_currency
      JOIN platform.open_item_post_dispositions d ON (d.tenant_id, d.environment_id, d.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
        AND d.reason_code IN ('openItem.issue', 'openItem.carryIn')
      JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
        AND l.role_id IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable')
      JOIN platform.ledger_currencies k ON k.currency_code = x.currency_code JOIN platform.ledger_currencies h ON h.currency_code = c.home_currency
      CROSS JOIN LATERAL (SELECT CASE WHEN (l.role_id = 'northstar.ledger:role.payable') = (l.side = 'C') THEN 1 ELSE -1 END AS sign) w
      LEFT JOIN uses u ON (u.entity, u.record) = (d.entity_id, d.record_id)
      WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, currency_source_papers.company) AND (records IS NULL OR d.record_id = ANY (records))
        -- A paper that was voided carries nothing any more.
        AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions v WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id)
          = (d.tenant_id, d.environment_id, d.entity_id, d.record_id) AND v.reason_code IN ('openItem.void', 'openItem.carryInVoid')); END $$;

-- What the end of a month put on top of what is owed at home, through a day: turned back the next
-- day, so it is there on the last day of a month alone.
CREATE FUNCTION north_star_internal.currency_source_month_ends(company uuid, released uuid, pinned_fence bigint, epoch text, as_of date)
RETURNS TABLE (direction text, currency text, amount numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT coalesce(platform.ledger_report_access(company, released, pinned_fence, epoch), false) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT split_part(a.kind_role_id, ':role.', 2), x.currency_code,
      round(sum(CASE WHEN (a.kind_role_id = 'northstar.ledger:role.payable') = (l.side = 'C') THEN l.home_amount ELSE -l.home_amount END) / 10::numeric ^ h.minor_unit, h.minor_unit)
    FROM platform.ledger_companies c JOIN platform.ledger_currencies h ON h.currency_code = c.home_currency
    JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id) = (c.tenant_id, c.environment_id, c.company_id)
      AND x.reason_code IN ('currency.monthEnd', 'currency.monthEndBack') AND x.accounting_date <= as_of
    JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      AND a.kind_role_id IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable')
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, currency_source_month_ends.company) GROUP BY 1, 2, h.minor_unit; END $$;
REVOKE ALL ON FUNCTION north_star_internal.currency_source_papers(uuid, uuid, bigint, text, boolean, uuid[]),
  north_star_internal.currency_source_month_ends(uuid, uuid, bigint, text, date) FROM PUBLIC, north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.currency_source_papers(uuid, uuid, bigint, text, boolean, uuid[]),
  north_star_internal.currency_source_month_ends(uuid, uuid, bigint, text, date) TO north_star_module_runtime;

REVOKE ALL ON FUNCTION north_star_internal.currency_paper(uuid, text, uuid), north_star_internal.currency_use_shares(uuid, text, uuid, text, jsonb),
  north_star_internal.currency_use_lines(uuid, uuid, boolean), north_star_internal.currency_uses_stored(jsonb, jsonb, uuid[]),
  north_star_internal.currency_owed(jsonb, jsonb, uuid, text), north_star_internal.open_item_settlement_whole(), north_star_internal.open_item_settlement_named(),
  north_star_internal.open_item_verify_legs(platform.open_item_approval_grants), north_star_internal.open_item_verify_legs_v2(platform.open_item_approval_grants),
  north_star_internal.currency_credited(uuid, text, uuid, boolean), north_star_internal.currency_paper_worth(uuid, text, uuid, text, date, jsonb),
  north_star_internal.currency_cash_between(uuid, uuid, uuid, text), north_star_internal.currency_credit_most(uuid, uuid, uuid, numeric, numeric, text, text),
  north_star_internal.currency_paper_exchange(uuid, text, date, jsonb, jsonb), north_star_internal.currency_paper_plan(uuid, text, uuid[], uuid),
  north_star_internal.open_item_post_alone(uuid, uuid, text, uuid), north_star_internal.card_home_money(),
  platform.open_item_post(uuid, uuid, text, uuid), platform.open_item_settle(uuid, uuid),
  platform.posting_rule_worth_read(uuid, text, uuid, jsonb), platform.open_item_settle_preview(uuid, text, uuid, uuid, jsonb) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_post(uuid, uuid, text, uuid), platform.open_item_settle(uuid, uuid),
  platform.posting_rule_worth_read(uuid, text, uuid, jsonb), platform.open_item_settle_preview(uuid, text, uuid, uuid, jsonb) TO north_star_runtime;
