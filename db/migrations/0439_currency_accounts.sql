-- CURRENCY-1 slice 2, what does not wait for BANK-MATCH-1 (docs/execution/packets/CURRENCY-1.md, sections 3, 4 and 6).
--
-- 1. An account may say its currency. A cash or bank account that says none is in the home
--    currency and takes nothing else; one that says a currency takes that one only.
-- 2. Lines of home money only: amount 0 and a home amount, in the entries the closed list below
--    names and in no other.
-- 3. Money that changes its currency between two own accounts: two entries that name each
--    other, one each way through the account in between, with the same home amount. It is what
--    really left or arrived, so it is neither gain nor loss. The act stores its row first; the
--    writer reads what each entry has to be from that row, never from the caller.
-- 4. The arithmetic of a use: what a paper lets go of. Nothing calls it yet.

ALTER TABLE platform.ledger_accounts ADD COLUMN takes_currency text REFERENCES platform.ledger_currencies (currency_code);
COMMENT ON COLUMN platform.ledger_accounts.takes_currency IS
  'CURRENCY-1: the one currency this account takes. Empty: a cash account takes the home currency only, any other account takes each.';

ALTER TABLE platform.ledger_lines DROP CONSTRAINT ledger_lines_amount_positive,
  ADD CONSTRAINT ledger_lines_amount_positive CHECK (amount > 0 OR (amount = 0 AND converted IS NOT NULL AND converted > 0));
ALTER TABLE platform.ledger_entries DROP CONSTRAINT ledger_entries_rate_from_check,
  ADD CONSTRAINT ledger_entries_rate_from_check CHECK (rate_from IN ('rate', 'entry', 'arrived', 'homeOnly', 'credited')),
  DROP CONSTRAINT ledger_entries_rate_shape,
  -- An entry of home money only has no rate: it says so.
  ADD CONSTRAINT ledger_entries_rate_shape CHECK (CASE rate_from WHEN 'homeOnly' THEN rate IS NULL AND rate_factor_id IS NULL
    WHEN 'entry' THEN true ELSE (rate IS NULL) = (rate_from IS NULL) END);

CREATE TABLE platform.currency_exchanges (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  exchange_id uuid NOT NULL,
  moved_on date NOT NULL CHECK (isfinite(moved_on)),
  from_account_id uuid NOT NULL,
  to_account_id uuid NOT NULL,
  between_account_id uuid NOT NULL,
  from_currency text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  to_currency text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  left_amount bigint NOT NULL CHECK (left_amount > 0),
  arrived_amount bigint NOT NULL CHECK (arrived_amount > 0),
  home_amount bigint NOT NULL CHECK (home_amount > 0),
  memo text CHECK (length(memo) <= 200),
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  claimed_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  from_entry uuid,
  to_entry uuid,
  undone_on date,
  undo_reason text,
  undo_invocation uuid,
  undo_xact xid8,
  undo_from_entry uuid,
  undo_to_entry uuid,
  -- The payment whose money changed its currency on the way, where it is one: then one of the two
  -- accounts is what is owed, and the pair goes and comes back with that paper alone (0442).
  paper_entity text,
  paper_id uuid,
  PRIMARY KEY (tenant_id, environment_id, exchange_id),
  CHECK ((paper_entity IS NULL) = (paper_id IS NULL)),
  CHECK (from_currency <> to_currency AND from_account_id <> to_account_id),
  CHECK ((undone_on IS NULL) = (undo_xact IS NULL) AND (undo_xact IS NULL) = (undo_invocation IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, from_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, to_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, between_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, from_entry) REFERENCES platform.ledger_entries,
  FOREIGN KEY (tenant_id, environment_id, to_entry) REFERENCES platform.ledger_entries,
  FOREIGN KEY (tenant_id, environment_id, undo_from_entry) REFERENCES platform.ledger_entries,
  FOREIGN KEY (tenant_id, environment_id, undo_to_entry) REFERENCES platform.ledger_entries
);
CREATE UNIQUE INDEX currency_exchanges_from_once ON platform.currency_exchanges (tenant_id, environment_id, from_entry);
CREATE UNIQUE INDEX currency_exchanges_to_once ON platform.currency_exchanges (tenant_id, environment_id, to_entry);
CREATE UNIQUE INDEX currency_exchanges_paper_once ON platform.currency_exchanges (tenant_id, environment_id, paper_id) WHERE paper_id IS NOT NULL;
ALTER TABLE platform.currency_exchanges ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.currency_exchanges FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.currency_exchanges FROM PUBLIC, north_star_runtime;

-- Only what was empty is filled, once: its two entries, and later its undo with its two.
CREATE FUNCTION north_star_internal.currency_exchange_filled_once() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'ledger.appendOnly'; END IF;
  IF EXISTS (SELECT FROM jsonb_each(to_jsonb(OLD)) o WHERE o.value <> 'null' AND to_jsonb(NEW)->o.key IS DISTINCT FROM o.value) THEN
    RAISE EXCEPTION 'ledger.appendOnly'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER currency_exchanges_filled_once BEFORE UPDATE OR DELETE ON platform.currency_exchanges
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.currency_exchange_filled_once();
CREATE TRIGGER currency_exchanges_kept BEFORE TRUNCATE ON platform.currency_exchanges
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

-- 4b. Beside each use of a paper that carries a rate: what it let go of, and what booked the
-- difference. Filled by the act of 0442 alone.
CREATE TABLE platform.open_item_settlements (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  application_entity text NOT NULL,
  application_id uuid NOT NULL,
  source_entity text NOT NULL,
  source_id uuid NOT NULL,
  target_entity text NOT NULL,
  target_id uuid NOT NULL,
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  amount bigint NOT NULL CHECK (amount > 0),
  -- What this use lets go of on each paper, in home money. Their difference is the gain or loss.
  source_home bigint NOT NULL CHECK (source_home >= 0),
  target_home bigint NOT NULL CHECK (target_home >= 0),
  -- Where the difference stood, and where it went; the second is empty where there is none.
  control_account_id uuid NOT NULL,
  result_account_id uuid,
  grant_id uuid NOT NULL,
  settled_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  consequence_entry uuid,
  undone_on date,
  undo_grant uuid,
  undo_xact xid8,
  undo_entry uuid,
  PRIMARY KEY (tenant_id, environment_id, application_entity, application_id),
  CHECK ((source_home <> target_home) = (result_account_id IS NOT NULL)),
  CHECK (consequence_entry IS NULL OR result_account_id IS NOT NULL),
  CHECK ((undone_on IS NULL) = (undo_xact IS NULL) AND (undo_xact IS NULL) = (undo_grant IS NULL) AND (undo_entry IS NULL OR undone_on IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies,
  FOREIGN KEY (tenant_id, environment_id, company_id, control_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, result_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, consequence_entry) REFERENCES platform.ledger_entries,
  FOREIGN KEY (tenant_id, environment_id, undo_entry) REFERENCES platform.ledger_entries
);
CREATE INDEX open_item_settlements_source ON platform.open_item_settlements (tenant_id, environment_id, company_id, source_id);
CREATE INDEX open_item_settlements_target ON platform.open_item_settlements (tenant_id, environment_id, company_id, target_id);
CREATE INDEX open_item_settlements_booked ON platform.open_item_settlements (tenant_id, environment_id, consequence_entry) WHERE consequence_entry IS NOT NULL;
CREATE INDEX open_item_settlements_undone ON platform.open_item_settlements (tenant_id, environment_id, undo_entry) WHERE undo_entry IS NOT NULL;
ALTER TABLE platform.open_item_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_settlements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.open_item_settlements FROM PUBLIC, north_star_runtime;
-- Only what was empty is filled, once: the entry, and later the undo with its own.
CREATE TRIGGER open_item_settlements_filled_once BEFORE UPDATE OR DELETE ON platform.open_item_settlements
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.currency_exchange_filled_once();
CREATE TRIGGER open_item_settlements_kept BEFORE TRUNCATE ON platform.open_item_settlements
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

-- What left or arrived on an account in the money of the books, as a person typed it for this
-- paper: with the yes, or in the review before it.
CREATE FUNCTION north_star_internal.currency_cash_moved(item_id uuid) RETURNS numeric
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; typed text; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND a.consumed_xact = pg_current_xact_id_if_assigned()
      AND a.capability_id = 'northstar.openitem:capability.open_item_issue' AND a.input->>'recordId' = item_id::text;
  typed := CASE WHEN FOUND THEN g.input#>>'{arguments,cashMoved}' ELSE nullif(current_setting('north_star.reviewed_cash_moved', true), '') END;
  IF typed IS NULL THEN RETURN NULL; END IF;
  IF typed !~ '^[0-9]{1,13}(\.[0-9]{1,4})?$' OR typed::numeric = 0 THEN RAISE EXCEPTION 'ledger.cashMovedInvalid'; END IF;
  RETURN typed::numeric; END $$;

-- At commit both halves stand, or neither: of the money that moved, and of what took it back.
CREATE FUNCTION north_star_internal.currency_exchange_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE r platform.currency_exchanges; BEGIN
  SELECT * INTO r FROM platform.currency_exchanges x WHERE (x.tenant_id, x.environment_id, x.exchange_id) = (NEW.tenant_id, NEW.environment_id, NEW.exchange_id);
  IF r.from_entry IS NULL OR r.to_entry IS NULL OR (r.undone_on IS NOT NULL AND (r.undo_from_entry IS NULL OR r.undo_to_entry IS NULL)) THEN
    RAISE EXCEPTION 'ledger.exchangeHalf'; END IF;
  -- Together they leave nothing at home on the account in between.
  IF (SELECT sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END) FROM platform.ledger_lines l
      WHERE (l.tenant_id, l.environment_id, l.account_id) = (r.tenant_id, r.environment_id, r.between_account_id)
        AND l.entry_id IN (r.from_entry, r.to_entry, r.undo_from_entry, r.undo_to_entry)) <> 0 THEN
    RAISE EXCEPTION 'ledger.exchangeHalf'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER currency_exchanges_whole AFTER INSERT OR UPDATE ON platform.currency_exchanges
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.currency_exchange_whole();

-- What a paper lets go of at home when `used` of the `open_amount` that is left is settled: its
-- share of what it carries, halves to the even cent; the use that brings it to nothing takes all.
CREATE FUNCTION north_star_internal.currency_let_go(carried numeric, used numeric, open_amount numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN used = open_amount THEN carried ELSE north_star_internal.currency_round(carried * used, open_amount) END $$;

-- The two lines an exchange difference is booked with, or none: what more was paid or received
-- than the paper carried. Owed to us, more is a gain; owed by us, more is a loss.
CREATE FUNCTION north_star_internal.currency_use_result(direction text, paid_home numeric, paper_home numeric)
RETURNS TABLE (result text, control_side text, home numeric) LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN (paid_home > paper_home) = (direction = 'receivable') THEN 'gain' ELSE 'loss' END,
      CASE WHEN paid_home > paper_home THEN CASE direction WHEN 'receivable' THEN 'D' ELSE 'C' END
        ELSE CASE direction WHEN 'receivable' THEN 'C' ELSE 'D' END END, abs(paid_home - paper_home)
    WHERE paid_home <> paper_home AND direction IN ('receivable', 'payable') $$;

-- Whether an account may stand in an entry of a currency.
CREATE FUNCTION north_star_internal.currency_fits(a platform.ledger_accounts, home text, currency text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT home IS NULL OR coalesce(coalesce(a.takes_currency, CASE WHEN a.kind_role_id = 'northstar.ledger:role.cash' THEN home END) = currency, true) $$;

-- The same as a refusal, whoever writes.
CREATE FUNCTION north_star_internal.currency_account_takes(company uuid, account uuid, currency text, home text) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ DECLARE a platform.ledger_accounts; BEGIN
  SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, account);
  IF NOT north_star_internal.currency_fits(a, home, currency) THEN
    RAISE EXCEPTION 'ledger.accountCurrency: %, %, %', a.account_code || ' ' || a.label, coalesce(a.takes_currency, home), currency; END IF; END $$;

-- An entry whose home amounts were worked out by an act of the part: it is one of the closed list,
-- of the row that act stored in this transaction, and is exactly what that row says.
CREATE FUNCTION north_star_internal.currency_ordered(company uuid, kind text, currency text, day date, lines jsonb, provenance jsonb)
RETURNS TABLE (homes jsonb, at_rate numeric, from_what text) LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  x platform.currency_exchanges; leaving boolean; wanted jsonb; units numeric; BEGIN
  IF kind = 'manual' AND provenance->>'reasonCode' = 'currency.exchange' THEN
    SELECT * INTO x FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.company_id, r.exchange_id, r.claimed_xact)
      = (t, e, company, (provenance->>'exchangeId')::uuid, pg_current_xact_id());
    leaving := currency = x.from_currency;
    wanted := CASE WHEN leaving THEN jsonb_build_array(jsonb_build_array(x.between_account_id, 'D', x.left_amount), jsonb_build_array(x.from_account_id, 'C', x.left_amount))
      ELSE jsonb_build_array(jsonb_build_array(x.to_account_id, 'D', x.arrived_amount), jsonb_build_array(x.between_account_id, 'C', x.arrived_amount)) END;
    IF x.exchange_id IS NULL OR currency NOT IN (x.from_currency, x.to_currency) OR day <> x.moved_on
      OR (CASE WHEN leaving THEN x.from_entry ELSE x.to_entry END) IS NOT NULL
      OR wanted IS DISTINCT FROM (SELECT jsonb_agg(jsonb_build_array((l->>'accountId')::uuid, l->>'side', (l->>'amount')::bigint) ORDER BY n)
        FROM jsonb_array_elements(lines) WITH ORDINALITY o(l, n)) THEN RAISE EXCEPTION 'ledger.exchangeUnbound'; END IF;
    SELECT 10::numeric ^ (c.minor_unit - h.minor_unit) INTO units FROM platform.ledger_currencies c, platform.ledger_currencies h, platform.ledger_companies b
      WHERE c.currency_code = currency_ordered.currency AND h.currency_code = b.home_currency AND (b.tenant_id, b.environment_id, b.company_id) = (t, e, company);
    RETURN QUERY SELECT jsonb_build_array(x.home_amount, x.home_amount),
      round(x.home_amount * units / CASE WHEN leaving THEN x.left_amount ELSE x.arrived_amount END, 12), 'arrived'; END IF; END $$;

-- The plan class of this part: the entries of one act, each named by the row it stored. The
-- books row was taken before the first of them, so nothing further is waited for.
CREATE FUNCTION north_star_internal.currency_entry_planned(company uuid, provenance jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE provenance->>'reasonCode'
    WHEN 'currency.exchange' THEN EXISTS (SELECT FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.company_id, r.exchange_id, r.claimed_xact)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (provenance->>'exchangeId')::uuid, pg_current_xact_id()))
    WHEN 'currency.exchangeVoid' THEN EXISTS (SELECT FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.company_id, r.exchange_id, r.undo_xact)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (provenance->>'exchangeId')::uuid, pg_current_xact_id())
      AND (((provenance->>'takesBackEntry')::uuid = r.from_entry AND r.undo_from_entry IS NULL) OR ((provenance->>'takesBackEntry')::uuid = r.to_entry AND r.undo_to_entry IS NULL)))
    ELSE false END $$;

DROP FUNCTION north_star_internal.currency_line_allowed(uuid, uuid, text, text);
CREATE FUNCTION north_star_internal.currency_line_allowed(company uuid, account uuid, kind_role text, home text, reason text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$ DECLARE code text; BEGIN
  IF kind_role IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable') THEN
    RAISE EXCEPTION 'ledger.currencyTax'; END IF;
  IF kind_role IN ('northstar.ledger:role.inventory_asset', 'northstar.ledger:role.fixed_asset',
        'northstar.ledger:role.accumulated_depreciation', 'northstar.ledger:role.prepaid_expense', 'northstar.ledger:role.deferred_revenue',
        'northstar.ledger:role.customer_deposits', 'northstar.ledger:role.supplier_prepayments',
        'northstar.ledger:role.purchase_price_variance', 'northstar.ledger:role.stock_differences')
      OR (kind_role = 'northstar.ledger:role.currency_clearing' AND coalesce(reason, '') NOT IN ('currency.exchange', 'arrived'))
      OR EXISTS (SELECT FROM platform.ledger_origin_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id, d.account_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, account)) THEN
    SELECT a.account_code || ' ' || a.label INTO code FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, account);
    RAISE EXCEPTION 'ledger.currencyKept: %, %', home, code; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(released uuid, company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb, original_entry uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  recorded timestamptz := clock_timestamp();
  entry uuid := gen_random_uuid();
  period platform.ledger_companies;
  entry_day date; entry_month date; entry_no bigint; digest text;
  member jsonb; stored_set uuid; set_ids jsonb := '{}'; original_sets jsonb; cost_catalog jsonb; dimension_catalog jsonb;
  storage jsonb; target_sql text; live boolean;
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]';
  reverses uuid; planned boolean; foreign_money boolean; rate platform.dated_factors; follows platform.ledger_entries; from_what text; copied jsonb; whole numeric; ordered record; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3. In a transaction with a plan every entry must be in it.
  -- Without one, one entry stands alone, as before.
  planned := north_star_internal.ledger_entry_planned(company, kind, lines, provenance, original_entry);
  IF NOT planned OR (planned IS NULL AND current_setting('north_star.ledger_entry_written', true) = 'yes') THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF original_entry IS NOT NULL THEN
    -- OO-1: an opening mirror is only the pre-seal void of one record's carry-in.
    IF lines IS NOT NULL OR NOT (kind IN ('posting','reversal') OR (kind = 'opening'
        AND provenance->>'reasonCode' = 'openItem.carryInVoid' AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.entry_kind,x.reason_code,x.source_type_id,x.record_id)
            = (t,e,original_entry,company,'opening','openItem.carryIn',provenance->>'sourceTypeId',(provenance->>'recordId')::uuid))))
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    -- REVERSE-1: a scheduled reversal mirrors one manual entry of this company.
    IF kind = 'reversal' THEN
      IF NOT EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,
          x.currency_code,x.entry_kind)=(t,e,company,original_entry,currency,'manual')) THEN
        RAISE EXCEPTION 'ledger.reversalOriginalRefused'; END IF;
      reverses := original_entry; END IF;
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
             'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
             CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
             ORDER BY l.line_number),
           jsonb_agg(l.dimension_set_id ORDER BY l.line_number), jsonb_agg(l.converted ORDER BY l.line_number)
      INTO lines,original_sets,copied FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency);
    IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  ELSIF provenance->>'reasonCode' IN ('openItem.void','openItem.carryInVoid','postingRule.reverse') OR kind = 'reversal'
      OR (provenance->>'reasonCode' = 'openItem.carryIn' AND kind IS DISTINCT FROM 'opening') THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  -- POSTING-RULES-1: a rule's post is never a mirror, its reverse only one, both kind posting.
  IF provenance->>'reasonCode' LIKE 'postingRule.%' AND (kind IS DISTINCT FROM 'posting'
      OR provenance->>'reasonCode' NOT IN ('postingRule.post','postingRule.reverse')
      OR (provenance->>'reasonCode' = 'postingRule.post') = (original_entry IS NOT NULL)) THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF kind IS NULL OR kind NOT IN ('posting','recognition','repost','reclass','opening','manual','reversal')
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_typeof(date_basis) IS DISTINCT FROM 'object'
     OR jsonb_typeof(coalesce(provenance, '{}')) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(date_basis)) <> 1 THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF date_basis ? 'instant' AND (jsonb_typeof(date_basis->'instant') IS DISTINCT FROM 'string'
     OR date_basis->>'instant' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$') THEN
    RAISE EXCEPTION 'ledger.instantWithoutOffset'; END IF;
  -- Lock 3: the company closed-through row.
  SELECT * INTO period FROM platform.ledger_companies
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF date_basis ? 'instant' THEN
    entry_day := north_star_internal.ledger_business_day(company, (date_basis->>'instant')::timestamptz);
  ELSIF date_basis ? 'civil' AND (kind IN ('manual','opening','reversal')
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void',
        'postingRule.post','postingRule.reverse'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- OO-1 (OPENING-OPEN-ITEMS rules 2b, 2c): every opening entry is dated the
  -- cut-over day C = books start - 1, and none posts once the cut-over is sealed.
  IF kind = 'opening' AND period.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'ledger.cutoverSealed'; END IF;
  IF kind = 'opening' AND entry_day IS DISTINCT FROM period.books_start - 1 THEN
    RAISE EXCEPTION 'ledger.openingDateRefused: %', period.books_start - 1; END IF;
  IF period.closed_through IS NOT NULL AND entry_day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
  IF entry_day < period.books_start AND kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  -- REVERSE-1: only a scheduled obligation for this exact day authorizes a reversal.
  IF kind = 'reversal' AND NOT EXISTS (SELECT FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.reverse_on)=(t,e,company,original_entry,entry_day)
        AND r.state <> 'posted') THEN RAISE EXCEPTION 'ledger.reversalUnscheduled'; END IF;
  entry_month := entry_day - (extract(day FROM entry_day)::integer - 1);
  IF provenance->>'reasonCode' = 'currency.exchange' THEN
    -- In home money too it is what its row says.
    PERFORM FROM north_star_internal.currency_ordered(company, kind, currency, entry_day, lines, provenance); END IF;
  -- CURRENCY-1: an entry in another currency than the books carries its home amount. A company
  -- whose books held several before there was a home currency has none, and stays apart as it was.
  foreign_money := currency IS DISTINCT FROM period.home_currency AND period.home_currency IS NOT NULL;
  IF foreign_money THEN
    IF original_entry IS NOT NULL THEN
      SELECT * INTO STRICT follows FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.entry_id)=(t,e,original_entry);
      from_what := 'entry';
    ELSIF kind = 'manual' AND provenance->>'reasonCode' IN ('bank.depositVoid','bank.postReversal','bank.differenceUndo','currency.exchangeVoid') THEN
      -- An undo that hands in opposite lines names what it takes back, and carries its cents.
      SELECT * INTO follows FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id,x.currency_code,x.entry_id)
        =(t,e,company,currency,(provenance->>'takesBackEntry')::uuid);
      SELECT jsonb_agg(l.converted ORDER BY l.line_number) INTO copied FROM platform.ledger_lines l
        WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,follows.entry_id);
      IF follows.entry_id IS NULL OR jsonb_array_length(copied) IS DISTINCT FROM jsonb_array_length(lines)
        OR EXISTS (SELECT FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,n) JOIN platform.ledger_lines o
          ON (o.tenant_id,o.environment_id,o.entry_id,o.line_number)=(t,e,follows.entry_id,x.n::integer)
          WHERE ((x.l->>'accountId')::uuid,x.l->>'side',(x.l->>'amount')::bigint)
            IS DISTINCT FROM (o.account_id,CASE o.side WHEN 'D' THEN 'C' ELSE 'D' END,o.amount))
        THEN RAISE EXCEPTION 'ledger.takesBackUnnamed'; END IF;
      from_what := 'entry';
    ELSIF kind = 'manual' AND provenance->>'reasonCode' = 'currency.exchange' THEN
      SELECT * INTO STRICT ordered FROM north_star_internal.currency_ordered(company, kind, currency, entry_day, lines, provenance);
      copied := ordered.homes; from_what := ordered.from_what; rate.factor := ordered.at_rate; rate.factor_date := entry_day;
    ELSIF NOT north_star_internal.currency_may_enter(kind, provenance) THEN
      RAISE EXCEPTION 'ledger.currencyNotHere: %, %', period.home_currency, currency;
    ELSE
      rate := north_star_internal.currency_rate_for(company, currency, entry_day);
      from_what := 'rate'; END IF; END IF;
  -- Lock 5: the entry's accounts, ascending. Lock 4 (the map row) joins in 1a-iii.
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(lines) l)
    ORDER BY a.account_id FOR SHARE;
  FOR line, n IN SELECT value, ordinality FROM jsonb_array_elements(lines) WITH ORDINALITY LOOP
    IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line - ARRAY['accountId','roleId','qualifier','side','amount','costObject','dimensions','expectedRoleId'] <> '{}'
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    account := (line->>'accountId')::uuid;
    SELECT a.kind_role_id, a.active, r.role_class, r.control_subledger_id INTO acct
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, account)
      FOR SHARE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    IF line ? 'expectedRoleId' AND line->>'expectedRoleId' IS DISTINCT FROM acct.kind_role_id
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
    -- A withdrawal restores the accounts originally used, even if retired since issue.
    IF NOT acct.active AND original_entry IS NULL THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    IF foreign_money AND original_entry IS NULL AND coalesce(from_what, '') <> 'entry' THEN
      PERFORM north_star_internal.currency_line_allowed(company, account, acct.kind_role_id, period.home_currency, provenance->>'reasonCode'); END IF;
    IF period.home_currency IS NOT NULL AND original_entry IS NULL THEN
      PERFORM north_star_internal.currency_account_takes(company, account, currency, period.home_currency); END IF;
    IF kind IN ('manual','opening','reversal') THEN
      -- OO-1 (rule 2a): only a carry-in (or its pre-seal void) touches a control
      -- account, only receivable<->customer or payable<->supplier, and its
      -- other side is opening balance equity, nothing else.
      IF acct.control_subledger_id IS NOT NULL AND NOT (kind = 'opening'
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND coalesce(line->>'roleId', acct.kind_role_id) = acct.kind_role_id
          AND (acct.kind_role_id, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF kind = 'opening' AND acct.control_subledger_id IS NULL
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND acct.kind_role_id <> 'northstar.ledger:role.opening_balance' THEN
        RAISE EXCEPTION 'ledger.carryInCounterRefused'; END IF;
      line_role := acct.kind_role_id;
    ELSE
      line_role := line->>'roleId';
      SELECT r.role_class INTO line_class FROM platform.ledger_core_roles r WHERE r.role_id = line_role;
      IF kind = 'posting' AND line_class = acct.role_class AND acct.kind_role_id IS DISTINCT FROM line_role THEN
        RAISE EXCEPTION 'ledger.roleMisfit'; END IF;
      IF kind = 'posting' AND acct.control_subledger_id IS NOT NULL AND NOT (
          coalesce(provenance->>'reasonCode', '') IN ('openItem.issue','openItem.void')
          AND (line_role, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'),
            ('northstar.ledger:role.supplier_prepayments','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class IS DISTINCT FROM acct.role_class THEN RAISE EXCEPTION 'ledger.roleMisfit'; END IF; END IF;
    IF line ? 'costObject' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.costObjectRole'; END IF;
    IF line ? 'costObject' AND NOT north_star_internal.ledger_cost_member_valid(line->'costObject')
      THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
    IF line ? 'dimensions' AND NOT north_star_internal.ledger_dimension_list_valid(line->'dimensions')
      THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
    IF line ? 'dimensions' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.dimensionRole'; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', n, 'accountId', account, 'roleId', line_role,
      'qualifier', line->'qualifier', 'side', line->>'side', 'amount', (line->>'amount')::bigint) ||
      CASE WHEN line ? 'costObject' THEN jsonb_build_object('costObject',line->'costObject') ELSE '{}'::jsonb END ||
      CASE WHEN line ? 'dimensions' THEN jsonb_build_object('dimensions',line->'dimensions') ELSE '{}'::jsonb END); END LOOP;
  -- IDs and amounts only: labels never enter the digest. One derivation, shared with every claim issuer.
  digest := north_star_internal.ledger_entry_digest(company, kind, currency, entry_day, lines, provenance);
  IF EXISTS (SELECT FROM jsonb_array_elements(accepted) l JOIN platform.ledger_origin_accounts d
      ON (d.tenant_id,d.environment_id,d.company_id,d.account_id)=(t,e,company,(l->>'accountId')::uuid))
    AND NOT EXISTS (SELECT FROM north_star_internal.ledger_claimed_origins c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.release_id,c.claimed_xact,c.inputs_digest)=
        (t,e,company,released,pg_current_xact_id(),digest)
        AND c.original_entry_id IS NOT DISTINCT FROM original_entry) THEN
    RAISE EXCEPTION 'ledger.originClaimRequired'; END IF;
  IF original_entry IS NULL AND (jsonb_path_exists(accepted,'$[*].costObject') OR jsonb_path_exists(accepted,'$[*].dimensions')) THEN
    cost_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
    -- ME-3a: every distinct member of every line, in (dimensionId, entityId, recordId) order.
    FOR member IN SELECT m FROM (SELECT DISTINCT x.m FROM jsonb_array_elements(accepted) leg,
        jsonb_array_elements(north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions')) x(m)) members
        WHERE NOT north_star_internal.ledger_mark_copied(company, kind, provenance, m)
        ORDER BY (m->>'dimensionId') COLLATE "C",(m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      IF member->>'dimensionId' = 'costObject' THEN
        target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      ELSE
        IF NOT EXISTS (SELECT FROM jsonb_array_elements(dimension_catalog->'kinds') d
            WHERE d->>'dimensionId'=member->>'dimensionId' AND d->>'entityId'=member->>'entityId')
          THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
        IF north_star_internal.ledger_mark_derived(released, company, kind, provenance, member) THEN
          IF NOT north_star_internal.ledger_mark_known(released, company, member) THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF;
          CONTINUE; END IF;
        target_sql := north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || CASE WHEN member->>'dimensionId' = 'costObject' THEN ' FOR SHARE NOWAIT)' ELSE ' FOR KEY SHARE NOWAIT)' END INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF; END LOOP;
    -- All targets are held. Concurrent interns acquire missing unique keys in the same order.
    FOR member IN SELECT m FROM (SELECT DISTINCT north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions') AS m
        FROM jsonb_array_elements(accepted) leg WHERE leg ? 'costObject' OR leg ? 'dimensions') members ORDER BY m::text COLLATE "C" LOOP
      INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
        VALUES(t,e,company,member) ON CONFLICT (tenant_id,environment_id,company_id,members) DO NOTHING;
      SELECT s.set_id INTO STRICT stored_set FROM platform.ledger_dimension_sets s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.members)=(t,e,company,member);
      set_ids := set_ids || jsonb_build_object(member::text,stored_set); END LOOP; END IF;
  -- CURRENCY-1: what each line is worth at home, never taken from the caller.
  IF foreign_money AND copied IS NOT NULL THEN
    SELECT jsonb_agg(a || jsonb_build_object('converted', copied->((a->>'n')::integer-1)) ORDER BY (a->>'n')::integer)
      INTO accepted FROM jsonb_array_elements(accepted) a;
  ELSIF foreign_money THEN
    SELECT coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0) INTO whole FROM jsonb_array_elements(accepted) a;
    whole := north_star_internal.currency_home_total(whole, rate.factor, currency, period.home_currency);
    IF whole = 0 THEN RAISE EXCEPTION 'ledger.homeAmountZero'; END IF;
    SELECT jsonb_agg(a || jsonb_build_object('converted', s.converted) ORDER BY s.n) INTO accepted
      FROM jsonb_array_elements(accepted) a JOIN north_star_internal.currency_home_shares(whole, accepted) s
        ON s.n = (a->>'n')::integer; END IF;
  -- Lock 6: balance rows, ascending, missing rows included.
  INSERT INTO platform.ledger_balances AS b (tenant_id, environment_id, company_id, account_id, currency_code,
      accounting_month, debit_total, credit_total, recorded_horizon, home_debit_total, home_credit_total)
    SELECT t, e, company, (a->>'accountId')::uuid, currency, entry_month,
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0), recorded,
      coalesce(sum(coalesce((a->>'converted')::bigint, (a->>'amount')::bigint)) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum(coalesce((a->>'converted')::bigint, (a->>'amount')::bigint)) FILTER (WHERE a->>'side' = 'C'), 0)
      FROM jsonb_array_elements(accepted) a GROUP BY (a->>'accountId')::uuid
      ORDER BY (a->>'accountId')::uuid
    ON CONFLICT (tenant_id, environment_id, company_id, account_id, currency_code, accounting_month) DO UPDATE
      SET debit_total = b.debit_total + EXCLUDED.debit_total, credit_total = b.credit_total + EXCLUDED.credit_total,
          home_debit_total = b.home_debit_total + EXCLUDED.home_debit_total,
          home_credit_total = b.home_credit_total + EXCLUDED.home_credit_total,
          recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon);
  -- Lock 7: the per-company entry-number counter, last.
  UPDATE platform.ledger_entry_counters SET last_number = last_number + 1
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) RETURNING last_number INTO entry_no;
  IF entry_no IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code, accounting_date,
      recorded_at, entry_kind, source_type_id, record_id, source_header_revision, source_line_set_version, rule_id,
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest,
      reverses_entry_id, rate, rate_day, rate_factor_id, rate_from)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest, reverses, coalesce(rate.factor, follows.rate), coalesce(rate.factor_date, follows.rate_day),
      coalesce(rate.factor_id, follows.rate_factor_id), from_what);
  INSERT INTO platform.ledger_lines (tenant_id, environment_id, entry_id, line_number, company_id, account_id, role_id,
      qualifier, side, currency_code, amount, dimension_set_id, converted)
    SELECT t, e, entry, (a->>'n')::integer, company, (a->>'accountId')::uuid, a->>'roleId', a->>'qualifier', a->>'side',
      currency, (a->>'amount')::bigint, CASE WHEN original_entry IS NOT NULL THEN (original_sets->>((a->>'n')::integer-1))::uuid
        ELSE (set_ids->>(north_star_internal.ledger_dimension_join(a->'costObject',a->'dimensions')::text))::uuid END, (a->>'converted')::bigint FROM jsonb_array_elements(accepted) a;
  -- The projection equals the sum of lines and their greatest recorded_at,
  -- recomputed in this transaction for every row this entry touched.
  IF EXISTS (SELECT FROM platform.ledger_balances b
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.currency_code, b.accounting_month) =
            (t, e, company, currency, entry_month)
        AND b.account_id IN (SELECT (a->>'accountId')::uuid FROM jsonb_array_elements(accepted) a)
        AND NOT EXISTS (SELECT FROM (
          SELECT coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0) AS debits,
                 coalesce(sum(l.amount) FILTER (WHERE l.side = 'C'), 0) AS credits,
                 coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'D'), 0) AS home_debits,
                 coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'C'), 0) AS home_credits, max(x.recorded_at) AS horizon
            FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) =
                  (b.tenant_id, b.environment_id, b.company_id, b.account_id, b.currency_code)
              AND x.accounting_date >= b.accounting_month
              AND x.accounting_date < b.accounting_month + interval '1 month') summed
          WHERE (summed.debits, summed.credits, summed.home_debits, summed.home_credits, summed.horizon) IS NOT DISTINCT FROM
                (b.debit_total, b.credit_total, b.home_debit_total, b.home_credit_total, b.recorded_horizon))) THEN
    RAISE EXCEPTION 'ledger.projectionMismatch'; END IF;
  RETURN entry; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.currency_entry_checked(tenant uuid, environment uuid, entry uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE x platform.ledger_entries; home text; turned bigint; every bigint; debits numeric; credits numeric; whole numeric; rows jsonb; BEGIN
  SELECT * INTO x FROM platform.ledger_entries y WHERE (y.tenant_id, y.environment_id, y.entry_id) = (tenant, environment, entry);
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, x.company_id);
  SELECT count(l.converted), count(*), coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'D'), 0), coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'C'), 0),
      coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0), jsonb_agg(jsonb_build_object('n', l.line_number, 'side', l.side, 'amount', l.amount, 'converted', l.converted))
    INTO turned, every, debits, credits, whole, rows FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (tenant, environment, entry);
  IF home IS NULL OR home = x.currency_code THEN
    IF turned > 0 OR x.rate IS NOT NULL THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF;
    RETURN; END IF;
  IF turned <> every OR x.rate IS NULL THEN RAISE EXCEPTION 'ledger.homeAmountMissing'; END IF;
  IF debits <> credits THEN RAISE EXCEPTION 'ledger.homeUnbalanced'; END IF;
  IF debits = 0 THEN RAISE EXCEPTION 'ledger.homeAmountZero'; END IF;
  IF x.rate_from = 'arrived' AND NOT EXISTS (SELECT FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.company_id, r.home_amount)
      = (tenant, environment, x.company_id, debits) AND entry IN (r.from_entry, r.to_entry)) THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF;
  IF x.rate_from = 'rate' THEN
    IF NOT EXISTS (SELECT FROM platform.dated_factors f WHERE (f.tenant_id, f.environment_id, f.factor_id, f.from_unit, f.to_unit, f.factor, f.factor_date)
          = (tenant, environment, x.rate_factor_id, x.currency_code, home, x.rate, x.rate_day)
        AND (f.company_id IS NULL OR f.company_id = x.company_id) AND f.factor_date <= x.accounting_date)
      OR debits <> north_star_internal.currency_home_total(whole, x.rate, x.currency_code, home)
      OR EXISTS (SELECT FROM jsonb_array_elements(rows) r JOIN north_star_internal.currency_home_shares(debits, rows) s ON s.n = (r->>'n')::integer
        WHERE s.converted IS DISTINCT FROM (r->>'converted')::bigint) THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF; END IF; END $$;

ALTER TABLE north_star_internal.ledger_entry_plans ADD COLUMN currency_papers uuid[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN north_star_internal.ledger_entry_plans.currency_papers IS
  'CURRENCY-1: the papers in another currency this plan was made for: the one that is issued, or those of one use.';
CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_planned(company uuid, kind text, lines jsonb, provenance jsonb, original uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
  SELECT CASE WHEN provenance->>'reasonCode' LIKE 'currency.%' OR provenance->>'reasonCode' LIKE 'settlement.%'
    -- CURRENCY-1: the entries of one act of its part, or the difference of a use: named by the row
    -- that act stored.
    THEN s.company_id = company AND original IS NULL AND kind = 'manual' AND north_star_internal.currency_entry_planned(company, provenance)
    WHEN cardinality(s.mirrors) > 0
    -- BANK-MATCH-1 (0428): and what a match undoes: the difference that was booked with it.
    THEN s.company_id = company AND (north_star_internal.ledger_mirror_planned(s, kind, provenance, original)
      OR north_star_internal.bank_difference_planned(s, kind, lines, provenance, original))
    -- CURRENCY-1: a paper that was taken off its use in this very press, whose gain or loss was turned
    -- back first. It is held already, and in another currency it has no months and no goods.
    WHEN provenance->>'reasonCode' = 'openItem.void' AND (provenance->>'recordId')::uuid = ANY (s.currency_papers)
    THEN s.company_id = company AND kind = 'posting' AND original IS NOT NULL
    ELSE (s.company_id = company AND north_star_internal.bank_difference_planned(s, kind, lines, provenance, original)) OR coalesce(kind = 'posting' AND (original IS NULL OR provenance->>'reasonCode' = 'stock.shipmentMirror')
      AND s.company_id = company
      AND CASE
        -- DROP-SHIP-1: an arrival beside the slip that takes the same goods to the customer; and
        -- the undo of both: the slip put back, the goods sent back. Each item its movements name.
        WHEN provenance->>'reasonCode' IN ('stock.receipt', 'stock.shipmentPartReturn', 'stock.shipmentMirror', 'stock.supplierReturn')
          THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND (SELECT bool_and(m.item_id = ANY (s.items) AND (m.effect, m.quantity_delta > 0) IN (VALUES
              ('receive', provenance->>'reasonCode' = 'stock.receipt'),
              ('return', provenance->>'reasonCode' IN ('stock.shipmentPartReturn', 'stock.shipmentMirror')))
              AND (m.effect = 'receive') = (provenance->>'reasonCode' IN ('stock.receipt', 'stock.supplierReturn')))
            FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)) IS TRUE
        ELSE CASE provenance->>'reasonCode'
        -- A slip at cost: each item its stock movements name.
        WHEN 'stock.shipment' THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid))
          AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)
              AND (m.effect <> 'issue' OR m.item_id <> ALL (s.items)))
        -- A customer's invoice, or a payment to a supplier: the series its number came from.
        WHEN 'openItem.issue' THEN EXISTS (SELECT FROM platform.open_item_issued_numbers n
            WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid) AND n.sequence_id = ANY (s.sequences))
          AND ((EXISTS (SELECT FROM jsonb_array_elements(lines) l
              WHERE l->>'roleId' = 'northstar.ledger:role.receivable' AND l->>'side' = 'D')
            AND NOT EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable'))
          -- BOOKS-MONTH-1: payable against cash alone. A supplier's bill or credit has another line.
          OR (jsonb_array_length(lines) = 2
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable' AND l->>'side' = 'D')
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.cash' AND l->>'side' = 'C'))
          -- CURRENCY-1: a payment of a customer; and the paper this plan was made for, where money
          -- stands against what is owed, also through the account in between. Such an entry locks
          -- accounts and balances alone, all behind the books row.
          OR (jsonb_array_length(lines) = 2
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.receivable' AND l->>'side' = 'C')
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' IN ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds') AND l->>'side' = 'D'))
          OR ((provenance->>'recordId')::uuid = ANY (s.currency_papers) AND jsonb_array_length(lines) = 2
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable'))
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' IN
              -- Money paid ahead may also stand on an account of the kind "other current asset".
              ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds', 'northstar.ledger:role.currency_clearing',
                'northstar.ledger:role.other_current_asset')))
          -- BILL-FIRST-1: a supplier's bill whose goods came in in this very transaction: its claim
          -- names their movements, and every one was written here, of an item the plan holds. What it
          -- clears then belongs to nobody else, so nothing is waited for behind the books.
          OR EXISTS (SELECT FROM platform.bill_clearing_claims c
            WHERE (c.tenant_id, c.environment_id, c.company_id, c.entity_id, c.record_id, c.reason_code, c.claimed_xact) =
              (s.tenant_id, s.environment_id, s.company_id, provenance->>'sourceTypeId', (provenance->>'recordId')::uuid,
                'openItem.issue', s.planned_xact)
              AND cardinality(c.movements) > 0
              AND NOT EXISTS (SELECT FROM unnest(c.movements) named(id) LEFT JOIN platform.inventory_movement_facts m
                ON (m.tenant_id, m.environment_id, m.company_id, m.movement_id) = (s.tenant_id, s.environment_id, s.company_id, named.id)
                WHERE (m.effect = 'receive' AND m.quantity_delta > 0 AND m.item_id = ANY (s.items)
                  AND m.xmin = pg_current_xact_id()::xid) IS NOT TRUE)))
          -- A line that bills what was taken holds the key of its order line (0262): no class of the plan.
          AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines o WHERE (o.tenant_id, o.environment_id, o.item_id) =
            (s.tenant_id, s.environment_id, (provenance->>'recordId')::uuid) AND o.origin_line_id IS NOT NULL AND o.released_at IS NULL)
        ELSE false END END, false) END
    FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pg_current_xact_id())
      AND s.began_at = transaction_timestamp() $$;

CREATE OR REPLACE FUNCTION platform.currency_setup_read(company uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books platform.ledger_companies; chosen platform.currency_setups; BEGIN
  IF NOT (north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.currency_rates_write', 'northstar.ledger:capability.currency')
      OR north_star_internal.ledger_may_read(company)) THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  SELECT * INTO chosen FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company) ORDER BY s.revision DESC LIMIT 1;
  RETURN jsonb_build_object('homeCurrency', CASE WHEN books.company_id IS NULL THEN 'CAD' ELSE books.home_currency END,
    'from', coalesce(books.home_currency_from, 'found'),
    'fixed', EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)),
    'known', (SELECT jsonb_agg(k.currency_code ORDER BY k.currency_code) FROM platform.ledger_currencies k),
    -- What is not nothing in another currency, on accounts the end of a month works out (0441).
    'open', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', o.currency_code, 'account', o.account) ORDER BY o.currency_code, o.account), '[]') FROM (
      SELECT x.currency_code, a.account_code || ' ' || a.label AS account FROM platform.ledger_balances x
        JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (x.tenant_id, x.environment_id, x.company_id, x.account_id)
        JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id AND r.role_class IN ('asset', 'liability') AND r.role_id <> 'northstar.ledger:role.currency_clearing'
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.currency_code <> books.home_currency
        GROUP BY x.currency_code, a.account_code, a.label HAVING sum(x.debit_total - x.credit_total) <> 0) o),
    'setup', chosen.revision::text, 'currencies', to_jsonb(coalesce(chosen.currencies, '{}')), 'rateDays', coalesce(chosen.rate_days, 5),
    'today', CASE WHEN books.company_id IS NOT NULL THEN to_char(north_star_internal.ledger_business_day(company, statement_timestamp()), 'YYYY-MM-DD') END,
    'cash', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label, 'currency', a.takes_currency,
          'holds', (SELECT coalesce(jsonb_agg(DISTINCT x.currency_code), '[]') FROM platform.ledger_balances x
            WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.account_id))) ORDER BY a.account_code), '[]')
      FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, company, 'northstar.ledger:role.cash') AND a.active
        AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
          AND a.account_id IN (d.due_from_account_id, d.due_to_account_id))),
    'between', (SELECT coalesce(jsonb_agg(a.account_code || ' ' || a.label ORDER BY a.account_code), '[]') FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, company, 'northstar.ledger:role.currency_clearing') AND a.active),
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label,
          'kind', split_part(a.kind_role_id, 'role.', 2), 'uses', to_jsonb(array_remove(ARRAY[
            CASE WHEN a.account_id = chosen.gain_account_id THEN 'gainAccount' END, CASE WHEN a.account_id = chosen.loss_account_id THEN 'lossAccount' END,
            CASE WHEN a.account_id = chosen.month_gain_account_id THEN 'monthGainAccount' END,
            CASE WHEN a.account_id = chosen.month_loss_account_id THEN 'monthLossAccount' END], NULL))) ORDER BY a.account_code), '[]')
      FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active
        AND a.kind_role_id IN ('northstar.ledger:role.exchange_gain', 'northstar.ledger:role.exchange_loss'))); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_account_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; posting jsonb := item->'posting'; currency text := facts->>'currency';
  day date := north_star_internal.ledger_civil_date(facts->>'day'); period platform.ledger_companies; map_version bigint; minor smallint;
  subtotal numeric; tax numeric; total numeric; control text; disposition text; leg record; account uuid; candidates uuid[];
  payable boolean := item->>'direction' = 'payable';
  control_role text := CASE WHEN payable THEN 'northstar.ledger:role.payable' ELSE 'northstar.ledger:role.receivable' END;
  allocations jsonb := coalesce(facts->'allocations','[]'); legs jsonb := '[]'; plan jsonb; account_role text; between_leg record; moved jsonb; BEGIN
  SELECT * INTO period FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company);
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  IF map_version IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF (item->>'scale')::int > minor OR (binding ? 'tax' AND (item->>'scale')::int <> minor) THEN
    RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
  IF day IS NULL THEN RAISE EXCEPTION 'openItemPost.documentDateMissing'; END IF;
  IF day > north_star_internal.ledger_business_day(company,statement_timestamp()) THEN RAISE EXCEPTION 'openItemPost.forwardDate'; END IF;
  IF day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %',period.closed_through; END IF;
  IF day < period.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  control := CASE item->>'side' WHEN 'debit' THEN 'D' WHEN 'credit' THEN 'C' END;
  IF payable THEN control := CASE control WHEN 'D' THEN 'C' WHEN 'C' THEN 'D' END; END IF;
  IF control IS NULL OR (item->>'direction' IN ('payable','receivable')) IS NOT TRUE OR posting IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  -- This applies even before books start and for a zero-total document.
  IF payable AND EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
      WHERE l->>'role' IN ('northstar.ledger:role.inventory_asset','northstar.ledger:role.cost_of_sales')) THEN
    RAISE EXCEPTION 'openItemPost.directStockCounter'; END IF;
  -- ACCT-DOC-CORE: a stock line, in a company enrolled in stock accounting,
  -- takes no expense counter until stock claims have an issuer.
  -- Opt-in: a posting rule declaring neither the flag nor stock lines reads nothing here.
  IF posting#>'{counterRole}' ?| ARRAY['stockLineFieldId','stockLines'] THEN
    SELECT min(r.role_id) INTO account_role FROM jsonb_array_elements(facts->'lines') l
      JOIN platform.ledger_core_roles r ON r.role_id=l->>'role'
      WHERE r.role_class = 'expense' AND north_star_internal.open_item_stock_line(company,l);
    IF account_role IS NOT NULL THEN RAISE EXCEPTION 'openItemPost.stockLineExpense: %',account_role; END IF; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE NOT EXISTS (SELECT FROM platform.ledger_core_roles r
      WHERE r.role_id=l->>'role' AND (r.control_subledger_id IS NULL OR (r.role_id='northstar.ledger:role.supplier_prepayments' AND binding#>>'{item,direction}'='payable'))
        AND r.role_id NOT IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')
        AND posting#>'{counterRole,allowedRoleIds}' ? r.role_id)) THEN RAISE EXCEPTION 'openItemPost.lineRoleInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE l->>'base' IS NULL OR (l->>'base')::numeric < 0) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  SELECT coalesce(sum((c->>'tax')::numeric),0) INTO tax FROM jsonb_array_elements(components) c;
  IF subtotal IS NULL THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  IF payable THEN
    -- An absent allocation on historical input evidence is unknown, including a fully recoverable line.
    IF EXISTS (SELECT FROM jsonb_array_elements(allocations) p WHERE p->>'nonRecoverable' IS NULL) THEN
      RAISE EXCEPTION 'openItemPost.allocationMissing'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(components) c FULL JOIN
        (SELECT p->>'componentId' AS component_id, sum((p->>'nonRecoverable')::numeric) AS cost
         FROM jsonb_array_elements(allocations) p GROUP BY 1) allocated ON allocated.component_id=c->>'componentId'
        WHERE allocated.cost IS DISTINCT FROM (c->>'tax')::numeric - (c->>'recoverable')::numeric) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  total := subtotal + tax;
  disposition := CASE WHEN period.books_start IS NULL THEN 'booksNotStarted' WHEN total=0 THEN 'zeroTotal' ELSE 'posted' END;
  IF disposition='posted' THEN
    FOR leg IN SELECT * FROM (
      SELECT l->>'role' AS role_id,NULL::text AS qualifier,(l->>'account')::uuid AS said,sum((l->>'base')::numeric + coalesce(cost.amount,0)) AS amount
        FROM jsonb_array_elements(facts->'lines') l LEFT JOIN
          (SELECT p->>'lineId' AS line_id, sum((p->>'nonRecoverable')::numeric) AS amount
           FROM jsonb_array_elements(allocations) p GROUP BY 1) cost ON cost.line_id=l->>'lineId'
        GROUP BY 1,3
      UNION ALL SELECT CASE WHEN payable THEN 'northstar.ledger:role.tax_recoverable' ELSE 'northstar.ledger:role.tax_payable' END,
        c->>'componentId',NULL, (CASE WHEN payable THEN c->>'recoverable' ELSE c->>'tax' END)::numeric FROM jsonb_array_elements(components) c
      UNION ALL SELECT control_role,NULL,NULL,total
    ) amounts WHERE amounts.amount>0 ORDER BY role_id,qualifier,(SELECT x.account_code FROM platform.ledger_accounts x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,company,amounts.said)) LOOP
      account := CASE WHEN leg.said IS NOT NULL THEN leg.said WHEN leg.role_id='northstar.ledger:role.cash' AND leg.qualifier IS NULL
        THEN north_star_internal.open_item_chosen_cash(item_id) END;
      IF account IS NULL THEN
        SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,leg.role_id)
            AND b.qualifier IS NOT DISTINCT FROM leg.qualifier
            AND (b.currency_code=currency OR b.currency_code IS NULL)
          ORDER BY b.currency_code NULLS LAST LIMIT 1; END IF;
      IF account IS NULL AND leg.qualifier IS NULL THEN
        SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active
            -- CURRENCY-1: a bank account in another currency is no choice for this paper.
            AND north_star_internal.currency_fits(a, period.home_currency, currency);
        IF cardinality(candidates)>1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',leg.role_id; END IF;
        account := candidates[1];
        -- None is in the currency of this paper: a person says which of the others, and what the bank shows.
        IF account IS NULL AND leg.role_id='northstar.ledger:role.cash' AND EXISTS (SELECT FROM platform.ledger_accounts a
            WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active
              AND coalesce(a.takes_currency,period.home_currency)=period.home_currency) THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',leg.role_id; END IF; END IF;
      IF account IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: % %',leg.role_id,coalesce(leg.qualifier,''); END IF;
      IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.kind_role_id)=
          (t,e,company,account,leg.role_id) AND a.active) THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
      -- CURRENCY-1: an account in the money of the books. The paper meets the account in between, and
      -- what the bank shows is a second entry (0442).
      IF leg.role_id='northstar.ledger:role.cash' AND leg.qualifier IS NULL AND NOT north_star_internal.currency_fits(
          (SELECT a FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,account)),period.home_currency,currency) THEN
        SELECT * INTO between_leg FROM north_star_internal.currency_cash_between(company,item_id,account,currency);
        moved := jsonb_build_object('accountId',account,'amount',between_leg.moved::text,'currency',between_leg.home);
        account := between_leg.between_id; leg.role_id := 'northstar.ledger:role.currency_clearing'; END IF;
      legs := legs || jsonb_build_array(jsonb_build_object('accountId',account,'roleId',leg.role_id,'qualifier',leg.qualifier,
        'amount',north_star_internal.ledger_minor_units(leg.amount,minor)::text,'side',CASE WHEN leg.role_id=control_role THEN control
          WHEN control='D' THEN 'C' ELSE 'D' END)); END LOOP; END IF;
  plan := jsonb_build_object('tenant',t,'environment',e,'company',company,'entity',item->>'entityId','recordId',item_id,
    'currency',currency,'date',day,'mapVersion',map_version,'disposition',disposition,'legs',legs,'total',total::text)
    || CASE WHEN moved IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('moved',moved) END;
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

CREATE OR REPLACE FUNCTION platform.open_item_cash_choices(released uuid, operation text, company uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RETURN NULL; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := north_star_internal.open_item_post_binding(released,operation,'northstar.openitem:capability.open_item_issue');
  IF binding#>>'{item,posting,counterRole,lineAccountFieldId}' IS NOT NULL
     AND north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN
    RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('accountId',a.account_id,'code',a.account_code,'label',a.label,'roleId',a.kind_role_id,
        'usual',EXISTS (SELECT FROM platform.ledger_account_bindings b WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id,b.account_id)
            =(t,e,company,a.kind_role_id,a.account_id) AND b.qualifier IS NULL)
          OR 1=(SELECT count(*) FROM platform.ledger_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.kind_role_id)
            =(t,e,company,a.kind_role_id) AND x.active))
        ORDER BY a.account_code),'[]')
      FROM north_star_internal.open_item_accounts_offered(company,binding#>'{item,posting,counterRole,allowedRoleIds}') a); END IF;
  IF (binding#>'{item,posting,counterRole,allowedRoleIds}' ? 'northstar.ledger:role.cash') IS NOT TRUE
     OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('accountId',a.account_id,'code',a.account_code,
        -- CURRENCY-1: said only where a company told an account its currency.
        'label',a.label || coalesce(' (' || a.takes_currency || ')', '')) || CASE WHEN EXISTS (SELECT FROM platform.currency_setups s
            WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company)) THEN jsonb_build_object('currency',coalesce(a.takes_currency,
          (SELECT c.home_currency FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company))),
          'abroad',coalesce(a.takes_currency<>(SELECT c.home_currency FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company)),false)) ELSE '{}'::jsonb END
      ORDER BY a.account_code),'[]') FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,'northstar.ledger:role.cash') AND a.active
      AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id,d.environment_id,d.company_id)=(t,e,company)
        AND a.account_id IN (d.due_from_account_id,d.due_to_account_id))); END $$;

-- An account says its currency: at its start, or later when all it holds agrees. A kind that keeps
-- the rate of the day a thing came, or that papers settle, says none.
CREATE FUNCTION platform.currency_apply_account(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; home text; was platform.ledger_accounts; says text; held text; BEGIN
  SELECT * INTO head FROM north_star_internal.currency_apply_head(grant_key, 'northstar.ledger:capability.currency_account',
    'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books', released, expected_fence, operation, request_key,
    channel, policy_version, input, ARRAY['account', 'currency']);
  -- The books row first: an entry holds it to its end, so none is on its way to this account.
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, head.company) FOR UPDATE;
  SELECT * INTO was FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, head.company, btrim(args->>'account')) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
  IF was.kind_role_id NOT IN ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds', 'northstar.ledger:role.loan') THEN
    RAISE EXCEPTION 'ledger.accountSaysNone: %', was.account_code || ' ' || was.label; END IF;
  says := upper(btrim(coalesce(args->>'currency', '')));
  IF home IS NULL OR (says <> home AND NOT EXISTS (SELECT FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, head.company)
      AND says = ANY (s.currencies) AND s.revision = (SELECT max(n.revision) FROM platform.currency_setups n WHERE (n.tenant_id, n.environment_id, n.company_id) = (t, e, head.company)))) THEN
    RAISE EXCEPTION 'ledger.currencyNotSetUp: %, %', coalesce(home, 'none'), says; END IF;
  SELECT string_agg(DISTINCT b.currency_code, ' and ') INTO held FROM platform.ledger_balances b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.account_id) = (t, e, head.company, was.account_id) AND b.currency_code <> says;
  IF held IS NOT NULL THEN RAISE EXCEPTION 'ledger.accountHolds: %, %, %', was.account_code || ' ' || was.label, held, says; END IF;
  UPDATE platform.ledger_accounts a SET takes_currency = says WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, head.company, was.account_id);
  RETURN jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked, 'revision', head.revision,
    'changes', jsonb_build_array(jsonb_build_object('fact', 'accountCode', 'old', was.account_code, 'new', was.account_code),
      jsonb_build_object('fact', 'accountCurrency', 'old', was.takes_currency, 'new', says))); END $$;

-- Takes the books row for an act that writes several entries, and says so to the writer.
CREATE FUNCTION north_star_internal.currency_plan(company uuid) RETURNS platform.ledger_companies
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); books platform.ledger_companies; BEGIN
  -- After an entry, or beside another plan, locks would be taken out of order (0272).
  IF coalesce(current_setting('north_star.ledger_entry_written', true), '') <> '' OR EXISTS (SELECT FROM north_star_internal.ledger_entry_plans s
      WHERE (s.tenant_id, s.environment_id, s.planned_xact) = (t, e, pg_current_xact_id()) AND s.began_at = transaction_timestamp()) THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR NO KEY UPDATE;
  IF books.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences) VALUES (t, e, company, '{}', '{}');
  RETURN books; END $$;

CREATE FUNCTION north_star_internal.currency_cash_account(company uuid, code text) RETURNS platform.ledger_accounts
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ DECLARE a platform.ledger_accounts; BEGIN
  SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_code, x.kind_role_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, btrim(code), 'northstar.ledger:role.cash') AND x.active
    AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (x.tenant_id, x.environment_id, x.company_id)
      AND x.account_id IN (d.due_from_account_id, d.due_to_account_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.notOwnMoney: %', coalesce(nullif(btrim(code), ''), 'none'); END IF;
  RETURN a; END $$;

-- Money goes from an own account in one currency to one in another. Both amounts are as the bank
-- shows them; the home amount is the side in home money, or what left at the rate of the day.
CREATE FUNCTION platform.currency_apply_exchange(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; books platform.ledger_companies; gives platform.ledger_accounts; takes platform.ledger_accounts;
  between_id uuid; n integer; day date; gone text; come text; left_minor bigint; arrived_minor bigint; home bigint; rate platform.dated_factors;
  moved uuid := gen_random_uuid(); told jsonb; first_entry uuid; second_entry uuid; numbers text; BEGIN
  SELECT * INTO head FROM north_star_internal.currency_apply_head(grant_key, 'northstar.ledger:capability.currency_exchange',
    'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal', released, expected_fence, operation, request_key,
    channel, policy_version, input, ARRAY['from', 'to', 'left', 'arrived', 'date', 'words', 'expectedRate']);
  books := north_star_internal.currency_plan(head.company);
  IF books.home_currency IS NULL THEN RAISE EXCEPTION 'ledger.homeCurrencySeveral'; END IF;
  gives := north_star_internal.currency_cash_account(head.company, args->>'from');
  takes := north_star_internal.currency_cash_account(head.company, args->>'to');
  gone := coalesce(gives.takes_currency, books.home_currency); come := coalesce(takes.takes_currency, books.home_currency);
  IF gone = come THEN RAISE EXCEPTION 'ledger.sameCurrency: %', gone; END IF;
  SELECT count(*), min(a.account_id::text)::uuid INTO n, between_id FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, head.company, 'northstar.ledger:role.currency_clearing') AND a.active;
  IF n <> 1 THEN RAISE EXCEPTION 'ledger.clearingAccount: %', n; END IF;
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF day > north_star_internal.ledger_business_day(head.company, clock_timestamp()) THEN RAISE EXCEPTION 'ledger.dayAhead: %',
    to_char(north_star_internal.ledger_business_day(head.company, clock_timestamp()), 'YYYY-MM-DD'); END IF;
  IF coalesce(args->>'left', '') !~ '^[0-9]{1,13}(\.[0-9]{1,4})?$' OR coalesce(args->>'arrived', '') !~ '^[0-9]{1,13}(\.[0-9]{1,4})?$'
     OR length(args->>'words') > 200 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  left_minor := north_star_internal.ledger_minor_units((args->>'left')::numeric, (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = gone));
  arrived_minor := north_star_internal.ledger_minor_units((args->>'arrived')::numeric, (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = come));
  IF gone = books.home_currency THEN home := left_minor;
  ELSIF come = books.home_currency THEN home := arrived_minor;
  ELSE
    rate := north_star_internal.currency_rate_for(head.company, gone, day);
    IF rate.factor_id::text IS DISTINCT FROM nullif(args->>'expectedRate', '') THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
    home := north_star_internal.currency_home_total(left_minor, rate.factor, gone, books.home_currency); END IF;
  -- Each other currency has to be set up, though no rate of it is asked.
  IF EXISTS (SELECT FROM unnest(ARRAY[gone, come]) c WHERE c <> books.home_currency AND NOT EXISTS (SELECT FROM platform.currency_setups s
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, head.company) AND c = ANY (s.currencies) AND s.revision = (SELECT max(m.revision)
        FROM platform.currency_setups m WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, head.company)))) THEN
    RAISE EXCEPTION 'ledger.currencyNotSetUp: %, %', books.home_currency, CASE WHEN gone = books.home_currency THEN come ELSE gone END; END IF;
  INSERT INTO platform.currency_exchanges (tenant_id, environment_id, company_id, exchange_id, moved_on, from_account_id, to_account_id, between_account_id,
      from_currency, to_currency, left_amount, arrived_amount, home_amount, memo, principal_id, invocation_id)
    VALUES (t, e, head.company, moved, day, gives.account_id, takes.account_id, between_id, gone, come, left_minor, arrived_minor, home,
      nullif(btrim(args->>'words'), ''), nullif(current_setting('north_star.principal_id', true), '')::uuid, head.invocation);
  told := jsonb_build_object('operationReceiptId', head.invocation, 'reasonCode', 'currency.exchange', 'exchangeId', moved, 'homeAmount', home);
  first_entry := north_star_internal.ledger_write_entry(released, head.company, 'manual', jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), gone,
    jsonb_build_array(jsonb_build_object('accountId', between_id, 'side', 'D', 'amount', left_minor), jsonb_build_object('accountId', gives.account_id, 'side', 'C', 'amount', left_minor)),
    told || jsonb_build_object('entryOrdinal', 1), NULL);
  second_entry := north_star_internal.ledger_write_entry(released, head.company, 'manual', jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), come,
    jsonb_build_array(jsonb_build_object('accountId', takes.account_id, 'side', 'D', 'amount', arrived_minor), jsonb_build_object('accountId', between_id, 'side', 'C', 'amount', arrived_minor)),
    told || jsonb_build_object('entryOrdinal', 2), NULL);
  UPDATE platform.currency_exchanges r SET from_entry = first_entry, to_entry = second_entry WHERE (r.tenant_id, r.environment_id, r.exchange_id) = (t, e, moved);
  SELECT string_agg(x.entry_number::text, ' and ' ORDER BY x.entry_number) INTO numbers FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.entry_id IN (first_entry, second_entry);
  RETURN jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked, 'revision', head.revision,
    'changes', jsonb_build_array(jsonb_build_object('fact', 'moneyChanged', 'old', NULL, 'new', gone || ' ' || left_minor || ' to ' || come || ' ' || arrived_minor),
      jsonb_build_object('fact', 'homeAmount', 'old', NULL, 'new', home::text), jsonb_build_object('fact', 'entryNumbers', 'old', NULL, 'new', numbers))); END $$;

-- Takes both entries back on the day of the press, each at its own cents. Once.
CREATE FUNCTION platform.currency_apply_exchange_void(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; x platform.currency_exchanges; day date; one record; undo uuid; BEGIN
  SELECT * INTO head FROM north_star_internal.currency_apply_head(grant_key, 'northstar.ledger:capability.currency_exchange_void',
    'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal', released, expected_fence, operation, request_key,
    channel, policy_version, input, ARRAY['entryNumber', 'reason']);
  IF coalesce(args->>'entryNumber', '') !~ '^[1-9][0-9]{0,17}$' OR length(args->>'reason') > 500 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF nullif(btrim(args->>'reason'), '') IS NULL THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  PERFORM north_star_internal.currency_plan(head.company);
  SELECT r.* INTO x FROM platform.currency_exchanges r JOIN platform.ledger_entries y ON (y.tenant_id, y.environment_id, y.company_id) = (r.tenant_id, r.environment_id, r.company_id)
      AND y.entry_id IN (r.from_entry, r.to_entry)
    WHERE (r.tenant_id, r.environment_id, r.company_id, y.entry_number) = (t, e, head.company, (args->>'entryNumber')::bigint) FOR UPDATE OF r;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.exchangeUnknown: %', args->>'entryNumber'; END IF;
  IF x.paper_id IS NOT NULL THEN RAISE EXCEPTION 'ledger.exchangeOfPaper: %', args->>'entryNumber'; END IF;
  IF x.undone_on IS NOT NULL THEN RAISE EXCEPTION 'ledger.exchangeUndone: %', to_char(x.undone_on, 'YYYY-MM-DD'); END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, head.company)
      AND m.entry_id IN (x.from_entry, x.to_entry) AND m.live) THEN RAISE EXCEPTION 'ledger.exchangeMatched'; END IF;
  day := north_star_internal.ledger_business_day(head.company, clock_timestamp());
  UPDATE platform.currency_exchanges r SET undone_on = day, undo_reason = btrim(args->>'reason'), undo_invocation = head.invocation, undo_xact = pg_current_xact_id()
    WHERE (r.tenant_id, r.environment_id, r.exchange_id) = (t, e, x.exchange_id);
  FOR one IN SELECT o.entry, o.n, y.currency_code, (SELECT jsonb_agg(jsonb_build_object('accountId', l.account_id, 'side', CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,
        'amount', l.amount) ORDER BY l.line_number) FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, o.entry)) AS legs
      FROM (VALUES (x.from_entry, 1), (x.to_entry, 2)) o(entry, n) JOIN platform.ledger_entries y ON (y.tenant_id, y.environment_id, y.entry_id) = (t, e, o.entry) ORDER BY o.n LOOP
    undo := north_star_internal.ledger_write_entry(released, head.company, 'manual', jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), one.currency_code, one.legs,
      jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', one.n, 'reasonCode', 'currency.exchangeVoid', 'exchangeId', x.exchange_id, 'takesBackEntry', one.entry), NULL);
    IF one.n = 1 THEN UPDATE platform.currency_exchanges r SET undo_from_entry = undo WHERE (r.tenant_id, r.environment_id, r.exchange_id) = (t, e, x.exchange_id);
    ELSE UPDATE platform.currency_exchanges r SET undo_to_entry = undo WHERE (r.tenant_id, r.environment_id, r.exchange_id) = (t, e, x.exchange_id); END IF; END LOOP;
  RETURN jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked, 'revision', head.revision,
    'changes', jsonb_build_array(jsonb_build_object('fact', 'moneyChangedBack', 'old', NULL, 'new', to_char(day, 'YYYY-MM-DD')))); END $$;

-- What one entry of changed money belongs to, before somebody takes it back.
CREATE FUNCTION platform.currency_exchange_read(company uuid, number bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  RETURN (SELECT jsonb_build_object('date', to_char(x.moved_on, 'YYYY-MM-DD'), 'undone', to_char(x.undone_on, 'YYYY-MM-DD'),
      'left', x.from_currency || ' ' || round(x.left_amount / 10::numeric ^ f.minor_unit, f.minor_unit), 'from', a.account_code || ' ' || a.label,
      'arrived', x.to_currency || ' ' || round(x.arrived_amount / 10::numeric ^ g.minor_unit, g.minor_unit), 'to', b.account_code || ' ' || b.label,
      'entries', (SELECT jsonb_agg(y.entry_number ORDER BY y.entry_number) FROM platform.ledger_entries y
        WHERE (y.tenant_id, y.environment_id) = (t, e) AND y.entry_id IN (x.from_entry, x.to_entry)))
    FROM platform.currency_exchanges x JOIN platform.ledger_entries n ON (n.tenant_id, n.environment_id, n.company_id) = (x.tenant_id, x.environment_id, x.company_id)
        AND n.entry_id IN (x.from_entry, x.to_entry)
      JOIN platform.ledger_currencies f ON f.currency_code = x.from_currency JOIN platform.ledger_currencies g ON g.currency_code = x.to_currency
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (x.tenant_id, x.environment_id, x.company_id, x.from_account_id)
      JOIN platform.ledger_accounts b ON (b.tenant_id, b.environment_id, b.company_id, b.account_id) = (x.tenant_id, x.environment_id, x.company_id, x.to_account_id)
    WHERE (x.tenant_id, x.environment_id, x.company_id, n.entry_number) = (t, e, currency_exchange_read.company, number)); END $$;

INSERT INTO platform.capability_engine_grants (capability_id, binding, permission_id, resource_id, explicit_only) VALUES
  ('northstar.ledger:capability.currency_account', '', 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books', false),
  ('northstar.ledger:capability.currency_exchange', '', 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal', false),
  ('northstar.ledger:capability.currency_exchange_void', '', 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal', false);

-- Money that changed its currency, taken back, is an undone pair on each of its two accounts, and
-- a half that is matched with the bank is not taken back (BANK-MATCH-1's list and wall, 0427).
-- The half an undo takes back: the act stored its undo before it writes, and each half has a currency of its own.
CREATE FUNCTION north_star_internal.currency_reversed_entry(v platform.ledger_entries) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE v.currency_code WHEN r.from_currency THEN r.from_entry WHEN r.to_currency THEN r.to_entry END FROM platform.currency_exchanges r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.undo_invocation) = (v.tenant_id, v.environment_id, v.company_id, v.operation_receipt_id) $$;

CREATE OR REPLACE FUNCTION north_star_internal.bank_undone_pairs(company uuid) RETURNS TABLE (entry_id uuid, undo_id uuid, undone_on date)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  named AS (
    SELECT d.entry_id, d.void_entry_id AS undo_id FROM platform.bank_deposits d, at
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.state) = (at.t, at.e, $1, 'voided')
    UNION ALL SELECT p.entry_id, p.reversal_entry_id FROM platform.bank_line_posts p, at
      WHERE (p.tenant_id, p.environment_id, p.company_id) = (at.t, at.e, $1) AND NOT p.live
    UNION ALL SELECT s.difference_entry, s.undo_entry FROM platform.bank_match_sets s, at
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (at.t, at.e, $1) AND s.undo_entry IS NOT NULL
    UNION ALL SELECT x.entry_id, v.entry_id FROM at JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.company_id) = (at.t, at.e, $1)
        AND v.reason_code IN ('openItem.void', 'openItem.carryInVoid')
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id)
          = (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id) AND x.reason_code IN ('openItem.issue', 'openItem.carryIn')
    UNION ALL SELECT north_star_internal.posting_rule_reversed_entry(v), v.entry_id FROM at JOIN platform.ledger_entries v
        ON (v.tenant_id, v.environment_id, v.company_id, v.reason_code) = (at.t, at.e, $1, 'postingRule.reverse')
    UNION ALL SELECT north_star_internal.intercompany_reversed_entry(v), v.entry_id FROM at JOIN platform.ledger_entries v
        ON (v.tenant_id, v.environment_id, v.company_id, v.reason_code) = (at.t, at.e, $1, 'intercompany.reversal')
    -- CURRENCY-1: money that changed its currency, taken back: each half on its own account.
    UNION ALL SELECT half.entry_id, half.undo_id FROM platform.currency_exchanges r CROSS JOIN LATERAL (VALUES
        (r.from_entry, r.undo_from_entry), (r.to_entry, r.undo_to_entry)) half(entry_id, undo_id), at
      WHERE (r.tenant_id, r.environment_id, r.company_id) = (at.t, at.e, $1) AND half.undo_id IS NOT NULL
    UNION ALL SELECT v.reverses_entry_id, v.entry_id FROM at JOIN platform.ledger_entries v
        ON (v.tenant_id, v.environment_id, v.company_id) = (at.t, at.e, $1) AND v.reverses_entry_id IS NOT NULL)
  SELECT n.entry_id, n.undo_id, v.accounting_date FROM at CROSS JOIN named n JOIN platform.ledger_entries v
      ON (v.tenant_id, v.environment_id, v.entry_id) = (at.t, at.e, n.undo_id)
    WHERE n.entry_id IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION north_star_internal.bank_receipt_void_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE x platform.ledger_entries; BEGIN
  FOR x IN SELECT o.* FROM platform.ledger_entries o WHERE (o.tenant_id, o.environment_id, o.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
      AND CASE WHEN NEW.reverses_entry_id IS NOT NULL THEN o.entry_id = NEW.reverses_entry_id
        WHEN NEW.reason_code = 'intercompany.reversal' THEN o.entry_id = north_star_internal.intercompany_reversed_entry(NEW)
        WHEN NEW.reason_code = 'currency.exchangeVoid' THEN o.entry_id = north_star_internal.currency_reversed_entry(NEW)
        ELSE (o.source_type_id, o.record_id) = (NEW.source_type_id, NEW.record_id) END ORDER BY o.entry_id LOOP
    PERFORM north_star_internal.bank_receipt_lock(x.company_id, x.source_type_id, coalesce(x.record_id, x.entry_id));
    IF EXISTS (SELECT FROM platform.bank_deposit_items i WHERE (i.tenant_id, i.environment_id, i.company_id, i.entry_id)
        = (x.tenant_id, x.environment_id, x.company_id, x.entry_id) AND i.live) THEN RAISE EXCEPTION 'bank.receiptDeposited'; END IF;
    IF north_star_internal.bank_entry_open_match(x.company_id, x.entry_id) THEN RAISE EXCEPTION 'bank.entryMatched'; END IF;
    -- The opposite of a posting rule's entry has the day of the first, so there only reopening helps.
    IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m JOIN platform.bank_match_sets s USING (tenant_id, environment_id, match_set)
         JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code, r.state)
           = (s.tenant_id, s.environment_id, s.company_id, s.account_id, s.currency_code, 'completed')
         WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id) = (x.tenant_id, x.environment_id, x.company_id, x.entry_id) AND m.live
           AND NEW.accounting_date <= r.period_end) THEN
      IF NEW.reason_code = 'postingRule.reverse' THEN
        RAISE EXCEPTION 'bank.entryFinishedReopen'; END IF;
      RAISE EXCEPTION 'bank.entryFinished'; END IF; END LOOP;
  RETURN NEW; END $$;
DROP TRIGGER bank_receipt_void_guard ON platform.ledger_entries;
CREATE TRIGGER bank_receipt_void_guard BEFORE INSERT ON platform.ledger_entries FOR EACH ROW
  WHEN (NEW.reason_code IN ('openItem.void', 'openItem.carryInVoid', 'postingRule.reverse', 'intercompany.reversal', 'currency.exchangeVoid') OR NEW.reverses_entry_id IS NOT NULL)
  EXECUTE FUNCTION north_star_internal.bank_receipt_void_guard();

REVOKE ALL ON FUNCTION north_star_internal.currency_exchange_filled_once(), north_star_internal.currency_exchange_whole(),
  north_star_internal.currency_let_go(numeric, numeric, numeric), north_star_internal.currency_use_result(text, numeric, numeric),
  north_star_internal.currency_fits(platform.ledger_accounts, text, text), north_star_internal.currency_account_takes(uuid, uuid, text, text), north_star_internal.currency_line_allowed(uuid, uuid, text, text, text),
  north_star_internal.currency_ordered(uuid, text, text, date, jsonb, jsonb), north_star_internal.currency_entry_planned(uuid, jsonb),
  north_star_internal.currency_cash_moved(uuid), north_star_internal.currency_plan(uuid), north_star_internal.currency_cash_account(uuid, text), north_star_internal.currency_reversed_entry(platform.ledger_entries),
  platform.currency_apply_account(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_apply_exchange(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_apply_exchange_void(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_exchange_read(uuid, bigint) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.currency_apply_account(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_apply_exchange(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_apply_exchange_void(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_exchange_read(uuid, bigint) TO north_star_runtime;
