-- CURRENCY-1 slice 3, second half: the end of a month (docs/execution/packets/CURRENCY-1.md, section 7).
--
-- 1. Each kind of account says what the end of a month does with it: what papers settle later is
--    worked out and turned back the next day, because the use compares with what the paper
--    carries; money and loans are worked out and stay, because no paper ever takes that
--    difference; everything else is never worked out, the account in between by name.
-- 2. One press books, for each currency, one entry of home money only and what of it is turned
--    back the next day. The act takes the books row first and reads the balances after that, so
--    of two presses at once the second finds nothing left. It stores what it books as a row, and
--    the writer reads the entries from that row: the third plan class of this part.
-- 3. Books are not closed through a day on which such a figure is not worked out. It is a guard of
--    its own; nothing that closes books is changed.

ALTER TABLE platform.ledger_core_roles ADD COLUMN month_end text NOT NULL DEFAULT 'never' CHECK (month_end IN ('turnedBack', 'stays', 'never'));
UPDATE platform.ledger_core_roles SET month_end = 'turnedBack' WHERE role_id IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable',
  'northstar.ledger:role.customer_credit', 'northstar.ledger:role.supplier_credit');
UPDATE platform.ledger_core_roles SET month_end = 'stays' WHERE role_id IN ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds',
  'northstar.ledger:role.loan', 'northstar.ledger:role.accrued_liability', 'northstar.ledger:role.other_current_asset', 'northstar.ledger:role.other_current_liability');

CREATE TABLE platform.currency_month_ends (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  month_end_id uuid NOT NULL,
  worked_day date NOT NULL CHECK (isfinite(worked_day)),
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  rate_factor_id uuid,
  -- [{accountId, side, home}], in the order of the entry; the second is empty where nothing is turned back.
  booked jsonb NOT NULL CHECK (jsonb_typeof(booked) = 'array' AND jsonb_array_length(booked) >= 2),
  turned_back jsonb NOT NULL CHECK (jsonb_typeof(turned_back) = 'array' AND jsonb_array_length(turned_back) <> 1),
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  claimed_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  entry_id uuid,
  back_entry_id uuid,
  PRIMARY KEY (tenant_id, environment_id, month_end_id),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies,
  FOREIGN KEY (tenant_id, environment_id, rate_factor_id) REFERENCES platform.dated_factors (tenant_id, environment_id, factor_id),
  FOREIGN KEY (tenant_id, environment_id, entry_id) REFERENCES platform.ledger_entries,
  FOREIGN KEY (tenant_id, environment_id, back_entry_id) REFERENCES platform.ledger_entries
);
CREATE INDEX currency_month_ends_day ON platform.currency_month_ends (tenant_id, environment_id, company_id, worked_day);
ALTER TABLE platform.currency_month_ends ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.currency_month_ends FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.currency_month_ends FROM PUBLIC, north_star_runtime;
CREATE TRIGGER currency_month_ends_filled_once BEFORE UPDATE OR DELETE ON platform.currency_month_ends
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.currency_exchange_filled_once();
CREATE TRIGGER currency_month_ends_kept BEFORE TRUNCATE ON platform.currency_month_ends
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

CREATE FUNCTION north_star_internal.currency_month_end_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.currency_month_ends m WHERE (m.tenant_id, m.environment_id, m.month_end_id) = (NEW.tenant_id, NEW.environment_id, NEW.month_end_id)
      AND m.entry_id IS NOT NULL AND (m.back_entry_id IS NOT NULL) = (jsonb_array_length(m.turned_back) > 0)) THEN
    RAISE EXCEPTION 'ledger.monthEndHalf'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER currency_month_ends_whole AFTER INSERT ON platform.currency_month_ends
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.currency_month_end_whole();

-- What is not worked out on a day, by account and currency: what it holds, what that is worth at
-- the rate of the day, and what it stands at. Whole months come from the balances, the days of
-- the last one from the lines. An account that holds nothing any more asks for no rate.
CREATE FUNCTION north_star_internal.currency_month_end_due(company uuid, day date)
RETURNS TABLE (currency text, account_id uuid, code text, label text, word text, held numeric, stands numeric, worth numeric, difference numeric, rate_id uuid, rate numeric, rate_day date)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  base text; month date := day - (extract(day FROM day)::integer - 1); one record; f platform.dated_factors; BEGIN
  SELECT c.home_currency INTO base FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF base IS NULL THEN RETURN; END IF;
  FOR one IN SELECT s.currency_code, jsonb_agg(jsonb_build_object('a', s.account_id, 'c', a.account_code, 'l', a.label, 'w', r.month_end, 'own', s.own, 'home', s.at_home)) AS all_of, bool_or(s.own <> 0) AS holds
      FROM (SELECT u.account_id, u.currency_code, sum(u.own) AS own, sum(u.at_home) AS at_home FROM (
          SELECT b.account_id, b.currency_code, b.debit_total::numeric - b.credit_total AS own, b.home_debit_total::numeric - b.home_credit_total AS at_home
            FROM platform.ledger_balances b WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company) AND b.currency_code <> base AND b.accounting_month < month
          UNION ALL
          SELECT l.account_id, l.currency_code, CASE l.side WHEN 'D' THEN l.amount::numeric ELSE -l.amount::numeric END,
              CASE l.side WHEN 'D' THEN l.home_amount::numeric ELSE -l.home_amount::numeric END
            FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
            WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.currency_code <> base AND x.accounting_date BETWEEN month AND day) u
        GROUP BY 1, 2 HAVING sum(u.own) <> 0 OR sum(u.at_home) <> 0) s
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, s.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id AND r.month_end <> 'never'
      GROUP BY s.currency_code ORDER BY s.currency_code LOOP
    f := NULL;
    IF one.holds THEN f := north_star_internal.currency_rate_for(company, one.currency_code, day); END IF;
    RETURN QUERY SELECT one.currency_code, d.a, d.c, d.l, d.w, d.own, d.home, w.worth, w.worth - d.home, f.factor_id, f.factor, f.factor_date
      FROM jsonb_to_recordset(one.all_of) d(a uuid, c text, l text, w text, own numeric, home numeric)
      CROSS JOIN LATERAL (SELECT CASE WHEN d.own = 0 THEN 0 ELSE sign(d.own) * north_star_internal.currency_home_total(abs(d.own), f.factor, one.currency_code, base) END AS worth) w
      WHERE w.worth <> d.home ORDER BY d.c; END LOOP; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.currency_ordered(company uuid, kind text, currency text, day date, lines jsonb, provenance jsonb)
 RETURNS TABLE(homes jsonb, at_rate numeric, from_what text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  x platform.currency_exchanges; leaving boolean; wanted jsonb; units numeric; m platform.currency_month_ends; back boolean; granted uuid; BEGIN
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
      round(x.home_amount * units / CASE WHEN leaving THEN x.left_amount ELSE x.arrived_amount END, 12), 'arrived';
  ELSIF kind = 'manual' AND provenance->>'reasonCode' IN ('currency.monthEnd', 'currency.monthEndBack') THEN
    -- Home money only: each line is of amount 0, and is worth what the stored row says.
    back := provenance->>'reasonCode' = 'currency.monthEndBack';
    SELECT * INTO m FROM platform.currency_month_ends r WHERE (r.tenant_id, r.environment_id, r.company_id, r.month_end_id, r.claimed_xact)
      = (t, e, company, (provenance->>'monthEndId')::uuid, pg_current_xact_id());
    wanted := CASE WHEN back THEN m.turned_back ELSE m.booked END;
    IF m.month_end_id IS NULL OR currency <> m.currency_code OR day <> m.worked_day + back::integer
      OR (CASE WHEN back THEN m.back_entry_id ELSE m.entry_id END) IS NOT NULL
      OR (SELECT jsonb_agg(jsonb_build_array((l->>'accountId')::uuid, l->>'side', 0) ORDER BY n) FROM jsonb_array_elements(wanted) WITH ORDINALITY o(l, n))
        IS DISTINCT FROM (SELECT jsonb_agg(jsonb_build_array((l->>'accountId')::uuid, l->>'side', (l->>'amount')::bigint) ORDER BY n)
          FROM jsonb_array_elements(lines) WITH ORDINALITY o(l, n))
      -- Only the accounts of the set-up and the kinds the month's end works out.
      OR EXISTS (SELECT FROM jsonb_array_elements(wanted) l JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
          = (t, e, company, (l->>'accountId')::uuid) JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
        WHERE r.month_end NOT IN ('turnedBack', CASE WHEN back THEN 'turnedBack' ELSE 'stays' END)
          AND r.role_id NOT IN ('northstar.ledger:role.exchange_gain', 'northstar.ledger:role.exchange_loss')) THEN
      RAISE EXCEPTION 'ledger.monthEndUnbound'; END IF;
    RETURN QUERY SELECT (SELECT jsonb_agg(l->'home' ORDER BY n) FROM jsonb_array_elements(wanted) WITH ORDINALITY o(l, n)), NULL::numeric, 'homeOnly';
  ELSIF kind = 'manual' AND provenance->>'reasonCode' IN ('settlement.exchange', 'settlement.exchangeBack') THEN
    -- The difference of uses: worked out again from the rows the act stored in this transaction (0442).
    back := provenance->>'reasonCode' = 'settlement.exchangeBack'; granted := (provenance->>'grantId')::uuid;
    wanted := north_star_internal.currency_use_lines(company, granted, back);
    IF NOT EXISTS (SELECT FROM platform.open_item_settlements s WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency_ordered.currency)
          AND CASE WHEN back THEN (s.undo_grant, s.undo_xact) = (granted, pg_current_xact_id()) AND s.undo_entry IS NULL
            ELSE (s.grant_id, s.settled_xact) = (granted, pg_current_xact_id()) AND s.consequence_entry IS NULL END)
      OR (SELECT jsonb_agg(jsonb_build_array((l->>'accountId')::uuid, l->>'side', 0) ORDER BY n) FROM jsonb_array_elements(wanted) WITH ORDINALITY o(l, n))
        IS DISTINCT FROM (SELECT jsonb_agg(jsonb_build_array((l->>'accountId')::uuid, l->>'side', (l->>'amount')::bigint) ORDER BY n)
          FROM jsonb_array_elements(lines) WITH ORDINALITY o(l, n)) THEN RAISE EXCEPTION 'ledger.settlementUnbound'; END IF;
    RETURN QUERY SELECT (SELECT jsonb_agg(l->'home' ORDER BY n) FROM jsonb_array_elements(wanted) WITH ORDINALITY o(l, n)), NULL::numeric, 'homeOnly'; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.currency_entry_planned(company uuid, provenance jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
  SELECT CASE provenance->>'reasonCode'
    WHEN 'currency.exchange' THEN EXISTS (SELECT FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.company_id, r.exchange_id, r.claimed_xact)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (provenance->>'exchangeId')::uuid, pg_current_xact_id()))
    WHEN 'currency.exchangeVoid' THEN EXISTS (SELECT FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.company_id, r.exchange_id, r.undo_xact)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (provenance->>'exchangeId')::uuid, pg_current_xact_id())
      AND (((provenance->>'takesBackEntry')::uuid = r.from_entry AND r.undo_from_entry IS NULL) OR ((provenance->>'takesBackEntry')::uuid = r.to_entry AND r.undo_to_entry IS NULL)))
    -- The month's end: the two entries of one currency, by the row the press stored.
    WHEN 'currency.monthEnd' THEN EXISTS (SELECT FROM platform.currency_month_ends r WHERE (r.tenant_id, r.environment_id, r.company_id, r.month_end_id, r.claimed_xact)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (provenance->>'monthEndId')::uuid, pg_current_xact_id()))
    WHEN 'currency.monthEndBack' THEN EXISTS (SELECT FROM platform.currency_month_ends r WHERE (r.tenant_id, r.environment_id, r.company_id, r.month_end_id, r.claimed_xact)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (provenance->>'monthEndId')::uuid, pg_current_xact_id())
      AND r.turned_back <> '[]')
    -- The difference of the uses of one press, and what turns it back.
    WHEN 'settlement.exchange' THEN EXISTS (SELECT FROM platform.open_item_settlements r WHERE (r.tenant_id, r.environment_id, r.company_id, r.grant_id, r.settled_xact)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (provenance->>'grantId')::uuid, pg_current_xact_id())
      AND r.result_account_id IS NOT NULL AND r.consequence_entry IS NULL)
    WHEN 'settlement.exchangeBack' THEN EXISTS (SELECT FROM platform.open_item_settlements r WHERE (r.tenant_id, r.environment_id, r.company_id, r.undo_grant, r.undo_xact)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (provenance->>'grantId')::uuid, pg_current_xact_id())
      AND r.result_account_id IS NOT NULL AND r.undo_entry IS NULL)
    ELSE false END $$;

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
  reverses uuid; planned boolean; foreign_money boolean; rate platform.dated_factors; follows platform.ledger_entries; from_what text; copied jsonb; whole numeric; ordered record; worth record; follows_paper uuid; moving platform.currency_exchanges; BEGIN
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
    ELSIF kind = 'manual' AND provenance->>'reasonCode' IN ('currency.exchange','currency.monthEnd','currency.monthEndBack',
        'settlement.exchange','settlement.exchangeBack') THEN
      SELECT * INTO STRICT ordered FROM north_star_internal.currency_ordered(company, kind, currency, entry_day, lines, provenance);
      copied := ordered.homes; from_what := ordered.from_what; rate.factor := ordered.at_rate;
      rate.factor_date := CASE WHEN ordered.at_rate IS NOT NULL THEN entry_day END;
    ELSIF NOT north_star_internal.currency_may_enter(kind, provenance) THEN
      RAISE EXCEPTION 'ledger.currencyNotHere: %, %', period.home_currency, currency;
    ELSIF provenance->>'reasonCode' = 'openItem.issue' AND jsonb_path_exists(lines, '$[*] ? (@.roleId == "northstar.ledger:role.currency_clearing")') THEN
      -- Its money changed its currency on the way: worth what the bank shows, on both of its lines.
      moving := north_star_internal.currency_paper_exchange(company, currency, entry_day, lines, provenance);
      copied := jsonb_build_array(moving.home_amount, moving.home_amount); from_what := 'arrived'; rate.factor_date := entry_day;
      SELECT round(moving.home_amount * 10::numeric ^ (c.minor_unit - h.minor_unit) / (lines#>>'{0,amount}')::bigint, 12) INTO rate.factor
        FROM platform.ledger_currencies c, platform.ledger_currencies h WHERE c.currency_code = currency AND h.currency_code = period.home_currency;
    ELSIF provenance->>'reasonCode' = 'openItem.issue' THEN
      SELECT * INTO STRICT worth FROM north_star_internal.currency_paper_worth(company, provenance->>'sourceTypeId', (provenance->>'recordId')::uuid, currency, entry_day, lines);
      rate.factor := worth.rate; rate.factor_date := worth.rate_day; rate.factor_id := worth.factor_id;
      from_what := worth.from_what; follows_paper := worth.follows; whole := worth.home_total;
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
    IF NOT acct.active AND original_entry IS NULL AND coalesce(provenance->>'reasonCode', '') <> 'settlement.exchangeBack' THEN
      RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    IF foreign_money AND original_entry IS NULL AND coalesce(from_what, '') <> 'entry' THEN
      PERFORM north_star_internal.currency_line_allowed(company, account, acct.kind_role_id, period.home_currency,
        CASE WHEN from_what = 'arrived' THEN from_what ELSE provenance->>'reasonCode' END); END IF;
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
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier')))
          -- CURRENCY-1: the month's end moves what open papers are worth at home, never what is
          -- owed: its lines are of amount 0, and are those of its stored row (currency_ordered).
          AND NOT (coalesce(from_what, '') = 'homeOnly' AND (line->>'amount')::bigint = 0) THEN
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
    IF whole IS NULL THEN
      SELECT coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0) INTO whole FROM jsonb_array_elements(accepted) a;
      whole := north_star_internal.currency_home_total(whole, rate.factor, currency, period.home_currency); END IF;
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
      reverses_entry_id, rate, rate_day, rate_factor_id, rate_from, follows_entry)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest, reverses, coalesce(rate.factor, follows.rate), coalesce(rate.factor_date, follows.rate_day),
      coalesce(rate.factor_id, follows.rate_factor_id), from_what, follows_paper);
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
  IF turned <> every OR (x.rate IS NULL AND x.rate_from IS DISTINCT FROM 'homeOnly') THEN RAISE EXCEPTION 'ledger.homeAmountMissing'; END IF;
  IF debits <> credits THEN RAISE EXCEPTION 'ledger.homeUnbalanced'; END IF;
  IF debits = 0 THEN RAISE EXCEPTION 'ledger.homeAmountZero'; END IF;
  -- Of home money only: nothing of the other currency moves, and a row of the month's end names it.
  IF (whole = 0) <> (x.rate_from IS NOT DISTINCT FROM 'homeOnly') OR (whole = 0 AND NOT EXISTS (SELECT FROM platform.currency_month_ends m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.currency_code) = (tenant, environment, x.company_id, x.currency_code)
        AND entry IN (m.entry_id, m.back_entry_id)) AND NOT EXISTS (SELECT FROM platform.open_item_settlements s
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (tenant, environment, x.company_id, x.currency_code)
        AND entry IN (s.consequence_entry, s.undo_entry))) THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF;
  IF x.rate_from = 'arrived' AND NOT EXISTS (SELECT FROM platform.currency_exchanges r WHERE (r.tenant_id, r.environment_id, r.company_id, r.home_amount)
      = (tenant, environment, x.company_id, debits) AND entry IN (r.from_entry, r.to_entry)) THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF;
  -- A credit: at the rate of the paper it is for. That is the one its own link names, or the one it
  -- was used on, whole, in this very transaction, with nothing gained or lost.
  IF x.rate_from = 'credited' AND (NOT EXISTS (SELECT FROM platform.ledger_entries f JOIN platform.open_item_post_dispositions d
          ON (d.tenant_id, d.environment_id, d.company_id, d.entry_id) = (f.tenant_id, f.environment_id, f.company_id, f.entry_id)
        WHERE (f.tenant_id, f.environment_id, f.company_id, f.currency_code, f.entry_id, f.rate) = (tenant, environment, x.company_id, x.currency_code, x.follows_entry, x.rate)
          AND (EXISTS (SELECT FROM north_star_internal.currency_credited(x.company_id, x.source_type_id, x.record_id, true) c
              WHERE (c.of_entity, c.of_record) = (d.entity_id, d.record_id))
            OR EXISTS (SELECT FROM platform.open_item_settlements s WHERE (s.tenant_id, s.environment_id, s.company_id, s.source_id, s.target_id, s.settled_xact)
                = (tenant, environment, x.company_id, x.record_id, d.record_id, pg_current_xact_id()) AND s.amount = whole AND s.source_home = s.target_home AND s.source_home = debits)))
      OR EXISTS (SELECT FROM jsonb_array_elements(rows) r JOIN north_star_internal.currency_home_shares(debits, rows) s ON s.n = (r->>'n')::integer
        WHERE s.converted IS DISTINCT FROM (r->>'converted')::bigint)) THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF;
  -- One that a link names is worth no more than its paper let go of, and what is over at the rate of
  -- that paper (0442), worked out again.
  IF x.rate_from = 'credited' AND debits > north_star_internal.currency_credit_most(x.company_id, x.follows_entry, x.record_id, whole, x.rate, x.currency_code, home) THEN
    RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF;
  IF x.rate_from = 'rate' THEN
    IF NOT EXISTS (SELECT FROM platform.dated_factors f WHERE (f.tenant_id, f.environment_id, f.factor_id, f.from_unit, f.to_unit, f.factor, f.factor_date)
          = (tenant, environment, x.rate_factor_id, x.currency_code, home, x.rate, x.rate_day)
        AND (f.company_id IS NULL OR f.company_id = x.company_id) AND f.factor_date <= x.accounting_date)
      OR debits <> north_star_internal.currency_home_total(whole, x.rate, x.currency_code, home)
      OR EXISTS (SELECT FROM jsonb_array_elements(rows) r JOIN north_star_internal.currency_home_shares(debits, rows) s ON s.n = (r->>'n')::integer
        WHERE s.converted IS DISTINCT FROM (r->>'converted')::bigint) THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.bank_source_not_matched(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, stands text, day date, words text, amount numeric, currency text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  today date; BEGIN
  -- As the review of a match asks it (0378): the engine's right, or the tick of who prepares the month there.
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile')
     AND NOT (north_star_internal.role_press_held('prepareMonth', company) AND EXISTS (SELECT FROM platform.active_release_pointers p
       WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence))) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::text, NULL::date, NULL::text, NULL::numeric, NULL::text; RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
      AND c.books_start IS NOT NULL) THEN RETURN; END IF;
  today := north_star_internal.ledger_business_day(company, statement_timestamp());
  RETURN QUERY
    SELECT coalesce(s.reconciliation_id || '/' || s.line_number, l.line_id::text), a.account_code || ' ' || a.label, 'statement', l.day, l.words,
        round((l.amount - coalesce(k.matched, 0)) / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.bank_lines l
      LEFT JOIN platform.bank_line_totals k ON (k.tenant_id, k.environment_id, k.line_id) = (l.tenant_id, l.environment_id, l.line_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      -- On a reconciliation, or on none yet.
      LEFT JOIN platform.bank_statement_lines s ON (s.tenant_id, s.environment_id, s.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND s.held
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live
        AND k.matched IS DISTINCT FROM l.amount
    UNION ALL
    SELECT x.entry_number || '/' || l.line_number, a.account_code || ' ' || a.label, 'books', x.accounting_date, 'Journal entry ' || x.entry_number,
        round((CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END - coalesce(k.matched, 0)) / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.ledger_accounts a
      JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (l.tenant_id, l.environment_id, l.entry_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN platform.bank_entry_totals k ON (k.tenant_id, k.environment_id, k.entry_id, k.entry_line) = (l.tenant_id, l.environment_id, l.entry_id, l.line_number)
      LEFT JOIN LATERAL (SELECT p.* FROM platform.bank_reconciliations p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.bank_account_id, p.currency_code, p.state)
          = (t, e, company, a.account_id, l.currency_code, 'completed') ORDER BY p.period_end DESC LIMIT 1) prior ON true
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
        AND (a.kind_role_id = 'northstar.ledger:role.cash' OR EXISTS (SELECT FROM platform.bank_statement_accounts h
          WHERE (h.tenant_id, h.environment_id, h.company_id, h.account_id) = (t, e, company, a.account_id)))
        AND x.accounting_date <= today
        -- CURRENCY-1: what the rate did to money held is no movement a bank shows.
        AND l.amount > 0
        AND (prior.reconciliation_id IS NULL OR x.accounting_date > prior.period_end
          OR EXISTS (SELECT FROM platform.bank_outstanding_items c
            WHERE (c.tenant_id, c.environment_id, c.reconciliation_id, c.completion, c.entry_id, c.entry_line)
              = (t, e, prior.reconciliation_id, prior.revision, l.entry_id, l.line_number)))
        AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
          AND a.account_id IN (d.due_from_account_id, d.due_to_account_id))
        AND k.matched IS DISTINCT FROM CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END
        AND l.entry_id NOT IN (SELECT north_star_internal.bank_netted(company, today)); END $$;

-- What a person reads and what the press compares: the lines with their figures, in one order.
CREATE FUNCTION north_star_internal.currency_month_end_told(company uuid, day date) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.currency, d.code), '[]') FROM north_star_internal.currency_month_end_due(company, day) d $$;

CREATE FUNCTION platform.currency_month_end_read(company uuid, day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE told jsonb; BEGIN
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal') THEN RETURN NULL; END IF;
  told := north_star_internal.currency_month_end_told(company, day);
  RETURN jsonb_build_object('rows', (SELECT coalesce(jsonb_agg(r || jsonb_build_object('held', round((r->>'held')::numeric / 10::numeric ^ c.minor_unit, c.minor_unit)::text,
          'rate', trim_scale((r->>'rate')::numeric)::text, 'stands', round((r->>'stands')::numeric / 10::numeric ^ h.minor_unit, h.minor_unit)::text,
          'worth', round((r->>'worth')::numeric / 10::numeric ^ h.minor_unit, h.minor_unit)::text,
          'difference', round((r->>'difference')::numeric / 10::numeric ^ h.minor_unit, h.minor_unit)::text) ORDER BY n), '[]')
        FROM jsonb_array_elements(told) WITH ORDINALITY o(r, n) JOIN platform.ledger_currencies c ON c.currency_code = r->>'currency'
        JOIN platform.ledger_companies b ON (b.tenant_id, b.environment_id, b.company_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), currency_month_end_read.company)
        JOIN platform.ledger_currencies h ON h.currency_code = b.home_currency),
    'digest', encode(sha256(convert_to(told::text, 'UTF8')), 'hex')); END $$;

-- The two entries of one currency: a line for each account, then gain, then loss.
CREATE FUNCTION north_star_internal.currency_month_end_lines(rows jsonb, gain uuid, loss uuid, back boolean) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH d AS (SELECT (r->>'account_id')::uuid AS account, (r->>'difference')::numeric * CASE WHEN back THEN -1 ELSE 1 END AS more, n
      FROM jsonb_array_elements(rows) WITH ORDINALITY o(r, n) WHERE NOT back OR r->>'word' = 'turnedBack'),
    -- Turned back, a gain leaves the account of gains again, and a loss that of losses.
    s AS (SELECT n, account, CASE WHEN more > 0 THEN 'D' ELSE 'C' END AS side, abs(more) AS home FROM d
      UNION ALL SELECT 1000000, gain, CASE WHEN back THEN 'D' ELSE 'C' END, sum(abs(more)) FROM d WHERE (more > 0) <> back HAVING count(*) > 0
      UNION ALL SELECT 1000001, loss, CASE WHEN back THEN 'C' ELSE 'D' END, sum(abs(more)) FROM d WHERE (more < 0) <> back HAVING count(*) > 0)
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', account, 'side', side, 'home', home::bigint) ORDER BY n), '[]') FROM s $$;

-- Works out what papers, money and loans in other currencies are worth on a day before today.
CREATE FUNCTION platform.currency_apply_month_end(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; books platform.ledger_companies; chosen platform.currency_setups; day date; told jsonb; one record;
  worked uuid; forth jsonb; back jsonb; first_entry uuid; second_entry uuid; n integer := 0; numbers text; written uuid[] := '{}'; BEGIN
  SELECT * INTO head FROM north_star_internal.currency_apply_head(grant_key, 'northstar.ledger:capability.currency_month_end',
    'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal', released, expected_fence, operation, request_key,
    channel, policy_version, input, ARRAY['date', 'expectedRows']);
  -- The books row first and the balances after it: a second press waits here, and then reads what the first booked.
  books := north_star_internal.currency_plan(head.company);
  IF books.home_currency IS NULL THEN RAISE EXCEPTION 'ledger.homeCurrencySeveral'; END IF;
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF day >= north_star_internal.ledger_business_day(head.company, clock_timestamp()) THEN RAISE EXCEPTION 'ledger.monthEndAhead: %',
    to_char(north_star_internal.ledger_business_day(head.company, clock_timestamp()), 'YYYY-MM-DD'); END IF;
  told := north_star_internal.currency_month_end_told(head.company, day);
  IF told = '[]' THEN RAISE EXCEPTION 'ledger.monthEndNothing: %', to_char(day, 'YYYY-MM-DD'); END IF;
  IF encode(sha256(convert_to(told::text, 'UTF8')), 'hex') IS DISTINCT FROM args->>'expectedRows' THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  SELECT * INTO chosen FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, head.company) ORDER BY s.revision DESC LIMIT 1;
  FOR one IN SELECT r->>'currency' AS currency, jsonb_agg(r ORDER BY o.n) AS rows, max(r->>'rate_id')::uuid AS rate_id
      FROM jsonb_array_elements(told) WITH ORDINALITY o(r, n) GROUP BY 1 ORDER BY 1 LOOP
    forth := north_star_internal.currency_month_end_lines(one.rows, chosen.month_gain_account_id, chosen.month_loss_account_id, false);
    back := north_star_internal.currency_month_end_lines(one.rows, chosen.month_gain_account_id, chosen.month_loss_account_id, true);
    INSERT INTO platform.currency_month_ends (tenant_id, environment_id, company_id, month_end_id, worked_day, currency_code, rate_factor_id, booked, turned_back,
        principal_id, invocation_id)
      VALUES (t, e, head.company, gen_random_uuid(), day, one.currency, one.rate_id, forth, back,
        nullif(current_setting('north_star.principal_id', true), '')::uuid, head.invocation) RETURNING month_end_id INTO worked;
    n := n + 1;
    first_entry := north_star_internal.ledger_write_entry(released, head.company, 'manual', jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), one.currency,
      (SELECT jsonb_agg(l - 'home' || '{"amount":0}' ORDER BY i) FROM jsonb_array_elements(forth) WITH ORDINALITY o(l, i)),
      jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', n, 'reasonCode', 'currency.monthEnd', 'monthEndId', worked), NULL);
    second_entry := NULL;
    IF back <> '[]' THEN
      n := n + 1;
      second_entry := north_star_internal.ledger_write_entry(released, head.company, 'manual', jsonb_build_object('civil', to_char(day + 1, 'YYYY-MM-DD')), one.currency,
        (SELECT jsonb_agg(l - 'home' || '{"amount":0}' ORDER BY i) FROM jsonb_array_elements(back) WITH ORDINALITY o(l, i)),
        jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', n, 'reasonCode', 'currency.monthEndBack', 'monthEndId', worked), NULL); END IF;
    UPDATE platform.currency_month_ends m SET entry_id = first_entry, back_entry_id = second_entry WHERE (m.tenant_id, m.environment_id, m.month_end_id) = (t, e, worked);
    written := written || first_entry || second_entry; END LOOP;
  SELECT string_agg(x.entry_number::text, ', ' ORDER BY x.entry_number) INTO numbers FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.entry_id = ANY (written);
  RETURN jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked, 'revision', head.revision,
    'changes', jsonb_build_array(jsonb_build_object('fact', 'openAmountsWorkedOut', 'old', NULL, 'new', to_char(day, 'YYYY-MM-DD')),
      jsonb_build_object('fact', 'entryNumbers', 'old', NULL, 'new', numbers))); END $$;

-- Books are not closed through a day whose open amounts are not worked out.
CREATE FUNCTION north_star_internal.currency_close_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE due record; BEGIN
  IF NEW.closed_through IS NOT NULL AND NEW.home_currency IS NOT NULL AND (OLD.closed_through IS NULL OR NEW.closed_through > OLD.closed_through) THEN
    SELECT d.currency, d.code || ' ' || d.label AS account, round(d.held / 10::numeric ^ c.minor_unit, c.minor_unit) AS held INTO due
      FROM north_star_internal.currency_month_end_due(NEW.company_id, NEW.closed_through) d JOIN platform.ledger_currencies c ON c.currency_code = d.currency
      ORDER BY d.currency, d.code LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'ledger.closeCurrencyDue: %, %, %, %', due.currency, due.held, due.account, to_char(NEW.closed_through, 'YYYY-MM-DD'); END IF; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER currency_close_guard BEFORE UPDATE OF closed_through ON platform.ledger_companies
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.currency_close_guard();

INSERT INTO platform.capability_engine_grants (capability_id, binding, permission_id, resource_id, explicit_only) VALUES
  ('northstar.ledger:capability.currency_month_end', '', 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal', false);

REVOKE ALL ON FUNCTION north_star_internal.currency_month_end_whole(), north_star_internal.currency_month_end_due(uuid, date),
  north_star_internal.currency_month_end_told(uuid, date), north_star_internal.currency_month_end_lines(jsonb, uuid, uuid, boolean),
  north_star_internal.currency_close_guard(), platform.currency_month_end_read(uuid, date),
  platform.currency_apply_month_end(uuid, uuid, bigint, text, uuid, text, text, jsonb) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.currency_month_end_read(uuid, date),
  platform.currency_apply_month_end(uuid, uuid, bigint, text, uuid, text, text, jsonb) TO north_star_runtime;
