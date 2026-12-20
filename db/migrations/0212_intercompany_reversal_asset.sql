-- INTERCOMPANY-REVERSAL-ASSET-1: the fixed-asset register knows when an
-- intercompany step was reversed.
--
-- An intercompany step's "to" account may be any account of the to-company, a
-- fixed-asset account included (0189 ledger_intercompany_account), and the
-- step and its reversal are entries of kind `manual` with reverses_entry_id
-- NULL (0189 ledger_intercompany_write_pair): the step is reason
-- `intercompany.post` at ordinal 1, its reversal `intercompany.reversal` at
-- ordinal 2, both with the step ID as their operation receipt. Neither
-- register function recognised the pair, so a reversed step (or the reversal
-- itself) could be put in service, and a step already in service could be
-- reversed, leaving an asset depreciating a cost that is gone.
--
-- The pair is read from the intercompany tables (0185), never from the
-- entry's own reason code alone: a step row names both entries, a reversal
-- row both mirror entries, and the CASE below binds each mirror to the
-- original IN ITS OWN COMPANY. The two helpers are that relation, once.
--
-- Function changes, each the latest definition copied whole with only the
-- named clause added (every other clause kept). BATCH-249C joined this with
-- POSTING-RULES-2/-3: this migration is ordered after 0211_posting_rule_mirror_guards,
-- so both bodies are 0211's (which already carry the posting rule's clauses):
-- 1. fixed_asset_entry_stands (0211): a step that has been reversed, or the
--    reversal of a step, never stands, so neither can be registered.
-- 2. fixed_asset_source_guard (0211): the reversal of a step whose line is the
--    cost of an asset not disposed of or withdrawn is refused, under the same
--    source lock the register takes; the refusal now carries a plain sentence
--    that says what to do (also for the open-item void it already refused).
--
-- Which side refuses, and why there is no cross-company leak: both do. The
-- register runs in the asset's company and asks only about an entry of that
-- company (the helper is keyed by the entry and its company); its refusal is
-- the existing costLineRefused, and the reversal it reacts to is in that
-- company's own journal. The reversal is refused by the journal guard while
-- inserting the mirror in the asset's company, after the engine has already
-- required intercompany_post in BOTH companies (0185 ruling R3); the sentence
-- names neither company nor asset, so it tells that person only that an asset
-- in service holds the step, which is what they must clear first.
--
-- No table, column or permission changes; ledger_write_entry is not touched.
-- CREATE OR REPLACE keeps every function's privileges; no grant is restated.

-- Whether an entry is half of a reversed intercompany step: the step's own
-- entry in this company once a reversal exists, or the reversal's entry.
CREATE FUNCTION north_star_internal.intercompany_entry_undone(x platform.ledger_entries) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(x.entry_kind = 'manual' AND x.operation_receipt_id IS NOT NULL AND EXISTS (
    SELECT FROM platform.ledger_intercompany_transactions s
      JOIN platform.ledger_intercompany_reversals r USING (tenant_id, environment_id, transaction_id)
      WHERE (s.tenant_id, s.environment_id, s.transaction_id) = (x.tenant_id, x.environment_id, x.operation_receipt_id)
        AND x.entry_id IN (s.from_entry_id, s.to_entry_id, r.from_entry_id, r.to_entry_id)), false)
$$;

-- The step's entry in the same company that an intercompany reversal entry
-- mirrors; NULL for every other entry. Called while the reversal entry is
-- being inserted, before its reversal row exists.
CREATE FUNCTION north_star_internal.intercompany_reversed_entry(r platform.ledger_entries) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE r.company_id WHEN s.from_company_id THEN s.from_entry_id WHEN s.to_company_id THEN s.to_entry_id END
    FROM platform.ledger_intercompany_transactions s
    WHERE r.entry_kind = 'manual' AND r.reason_code = 'intercompany.reversal' AND r.entry_ordinal = 2
      AND (s.tenant_id, s.environment_id, s.transaction_id) = (r.tenant_id, r.environment_id, r.operation_receipt_id)
$$;

REVOKE ALL ON FUNCTION north_star_internal.intercompany_entry_undone(platform.ledger_entries) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.intercompany_reversed_entry(platform.ledger_entries) FROM PUBLIC;

-- 1. 0211's body (0191 + the posting rule's clause); one clause added: half of
--    a reversed intercompany step.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_entry_stands(company uuid, entry uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  x platform.ledger_entries; BEGIN
  SELECT * INTO x FROM platform.ledger_entries l WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, entry);
  IF NOT FOUND OR x.entry_kind = 'reversal' OR x.reverses_entry_id IS NOT NULL
     OR coalesce(x.reason_code, '') IN ('openItem.void','openItem.carryInVoid')
     OR coalesce(x.reason_code, '') LIKE 'stock.%'
     OR north_star_internal.posting_rule_entry_undone(x)
     OR north_star_internal.intercompany_entry_undone(x)
     OR coalesce(x.rule_id, '') IN ('northstar.ledger:rule.fixed_asset_depreciation',
       'northstar.ledger:rule.fixed_asset_depreciation_reversal','northstar.ledger:rule.fixed_asset_disposal') THEN
    RETURN false; END IF;
  IF EXISTS (SELECT FROM platform.ledger_entries m WHERE (m.tenant_id, m.environment_id, m.company_id, m.reverses_entry_id) = (t, e, company, entry)) THEN
    RETURN false; END IF;
  IF coalesce(x.reason_code, '') IN ('openItem.issue','openItem.carryIn') AND EXISTS (SELECT FROM platform.ledger_entries m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.source_type_id, m.record_id) = (t, e, company, x.source_type_id, x.record_id)
        AND m.reason_code IN ('openItem.void','openItem.carryInVoid')) THEN
    RETURN false; END IF;
  RETURN true; END $$;

-- 2. 0211's body (0206 + the posting rule's reverse); an intercompany reversal
-- is a mirror and its step's entry in the same company the original; the
-- refusal says what to do.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_source_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE original uuid; ruled uuid := north_star_internal.posting_rule_reversed_entry(NEW);
  stepped uuid := north_star_internal.intercompany_reversed_entry(NEW); BEGIN
  IF NEW.reverses_entry_id IS NULL AND coalesce(NEW.reason_code, '') NOT IN ('openItem.void','openItem.carryInVoid',
      'postingRule.reverse', 'intercompany.reversal') THEN
    RETURN NEW; END IF;
  FOR original IN SELECT x.entry_id FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
        AND (x.entry_id = NEW.reverses_entry_id OR (NEW.reason_code IN ('openItem.void','openItem.carryInVoid')
          AND x.reason_code IN ('openItem.issue','openItem.carryIn')
          AND (x.source_type_id, x.record_id) = (NEW.source_type_id, NEW.record_id))
          OR x.entry_id = ruled
          OR x.entry_id = stepped)
      ORDER BY x.entry_id LOOP
    PERFORM north_star_internal.fixed_asset_source_lock(original);
    IF EXISTS (SELECT FROM platform.fixed_assets a
        WHERE (a.tenant_id, a.environment_id, a.company_id, a.source_entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, original)
          AND a.disposed_on IS NULL AND a.withdrawn_at IS NULL) THEN
      RAISE EXCEPTION 'fixedAsset.sourceCapitalized: %', 'A fixed asset in service was registered from this entry. '
        'Withdraw or dispose of that asset first, then undo the entry.'; END IF; END LOOP;
  RETURN NEW; END $$;
