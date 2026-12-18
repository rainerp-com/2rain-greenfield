-- FX-1 (GL-CLOSE-FX design §4 M-FX-CORE, §5, §7 I2-I5; design read amendments
-- 9-11, 14, 28; owner D1 signed 2026-12-11): every entry carries its company's
-- home currency and a frozen rate, every line a home amount beside its amount,
-- and every balance row home totals. The one writer converts; callers never
-- pass a home amount. ADR-0093 as amended by D1: conversion per line,
-- half-even, residue on one rounding line (D5).
--
-- FX-LANDING-1 re-cut (orchestrator ruling 2026-12-11 on FX-1-confirm: "re-cut
-- 0143 on main's writer bodies at landing"). Built as 0143 on packet/FX-1 over
-- 0103's writer; landed here as 0185 over the writer that is on the base now.
-- Replaces:
--   north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid)  (latest: 0155)
--     0155's body (OO-1 carry-in, on TRAIN-10's re-cut of REVERSE-1, which
--     carries ME-3a's dimensions and INV-BOOKS-RECEIVE's shared digest) with a
--     marked patch: each FX-1 hunk is "-- FX-1 {" ... "-- FX-1 }", preceded by
--     the 0155 lines it replaces as "-- FX-1 was: <line>". Dropping the blocks
--     and un-commenting the "was" lines gives 0155's body byte for byte
--     (test/architecture/ledger-writer-patch.test.ts).
--     The inputs digest stays ledger_entry_digest (0146) for every entry, home
--     or foreign: claim issuers (stock books, bill clearing) compute the same
--     function and compare it with the stored digest, so the rate is not mixed
--     into it; the rate, its source, date and row are frozen on the entry's own
--     columns instead. (packet/FX-1 had added them to a foreign entry's digest
--     when the digest was still inline.)
--   north_star_internal.ledger_entry_balanced()                                        (latest: 0071, definer by 0074)
--   constraints ledger_lines_amount_positive (0071), ledger_entries_kind_shape and
--   ledger_entries_entry_kind_check (0154, REVERSE-1): unioned, `reversal` and its
--   kind_shape branch kept; `exchange` joins the first branch, `revaluation` the second.
-- Adds: ledger_home_amount, ledger_rounding_account, the columns below, two
-- unique keys for the reserved FX kinds. Consumes ME-1a's home_currency (0184)
-- and FX-RATES' dated_factor_on (0142); edits neither.
--
-- Rules:
--   * Home currency = the company's (ME-1a). Owed (NULL) -> ledger.homeCurrencyOwed.
--   * An entry in the home currency: rate 1, home amount = amount, no rounding
--     line, and the same inputs_digest as before FX-1 (amendment 10).
--   * An entry in another currency converts only into a home currency the
--     owner chose: a backfilled or defaulted one is provisional (ME-1a) ->
--     ledger.homeCurrencyProvisional. The rate is the owner-entered row
--     (source 'owner', FX-2) of the accounting date through FX-RATES' lookup
--     (missing/stale refuse, never 1); its value, source, date and row ID are
--     frozen on the entry.
--   * home_amount = round_half_even(amount x rate x 10^(home exp - ccy exp)).
--     The residue goes on one line_kind 'rounding' line (amount 0) to the
--     mapped rounding_difference account; |residue| <= ceil(ordinary lines / 2).
--   * A mirror (open-item void, carry-in void, scheduled reversal) copies the
--     original's rate, home amounts and rounding line, flipped; never today's
--     rate (amendment 14).
--   * An entry in another currency that carries a tax line (tax_payable or
--     tax_recoverable) refuses ledger.foreignTaxRefused (FOREIGN-CURRENCY-1
--     ruling 5, until the accountant says which rate GST/HST converts at).
--   * Kinds exchange and revaluation are reserved here with their shapes and
--     keys (amendment 10); the writer accepts neither until FX-3b / FX-4.
--     Home-only lines exist only on those kinds.
--
-- Backfill (amendment 9): every existing entry must be in its company's home
-- currency; then rate 1 and home amount = amount reproduce it exactly. An entry
-- in another currency, or a company with entries and no home currency (ME-1a's
-- owed company), cannot be converted without a rate: the migration stops and
-- lists them. Pre-tenant (ADR-0066): that stop is a re-baseline, not a transition.
DO $$
DECLARE unconvertible text; BEGIN
  SELECT string_agg(DISTINCT format('%s/%s/%s %s (home %s)', x.tenant_id, x.environment_id, x.company_id,
      x.currency_code, coalesce(c.home_currency, 'owed')), '; ')
    INTO unconvertible
    FROM platform.ledger_entries x JOIN platform.ledger_companies c USING (tenant_id, environment_id, company_id)
    WHERE c.home_currency IS DISTINCT FROM x.currency_code;
  IF unconvertible IS NOT NULL THEN
    RAISE EXCEPTION 'ledger.homeAmountBackfill: entries without a rate into their home currency: %', unconvertible; END IF; END $$;

-- The entry names its home currency, and that is the company's, by key: the
-- company's home currency can no longer change once an entry names it.
ALTER TABLE platform.ledger_companies
  ADD CONSTRAINT ledger_companies_home_currency_key UNIQUE (tenant_id, environment_id, company_id, home_currency);

ALTER TABLE platform.ledger_entries
  ADD COLUMN home_currency text,
  ADD COLUMN rate numeric(24,12) NOT NULL DEFAULT 1,
  ADD COLUMN rate_source text,
  ADD COLUMN rate_date date,
  ADD COLUMN rate_factor_id uuid;
ALTER TABLE platform.ledger_lines
  ADD COLUMN home_amount bigint,
  ADD COLUMN line_kind text NOT NULL DEFAULT 'ordinary';
ALTER TABLE platform.ledger_balances
  ADD COLUMN home_debit_total bigint NOT NULL DEFAULT 0,
  ADD COLUMN home_credit_total bigint NOT NULL DEFAULT 0;

-- The two append-only triggers are lifted for this one backfill statement each
-- (the migration runner owns the transaction); nothing else is updated.
ALTER TABLE platform.ledger_entries DISABLE TRIGGER ledger_entries_append_only;
UPDATE platform.ledger_entries SET home_currency = currency_code;
ALTER TABLE platform.ledger_entries ENABLE TRIGGER ledger_entries_append_only;
ALTER TABLE platform.ledger_lines DISABLE TRIGGER ledger_lines_append_only;
UPDATE platform.ledger_lines SET home_amount = amount;
ALTER TABLE platform.ledger_lines ENABLE TRIGGER ledger_lines_append_only;
UPDATE platform.ledger_balances SET home_debit_total = debit_total, home_credit_total = credit_total;

ALTER TABLE platform.ledger_entries
  ALTER COLUMN home_currency SET NOT NULL,
  ALTER COLUMN rate DROP DEFAULT,
  ADD CONSTRAINT ledger_entries_home_currency FOREIGN KEY (tenant_id, environment_id, company_id, home_currency)
    REFERENCES platform.ledger_companies (tenant_id, environment_id, company_id, home_currency),
  ADD CONSTRAINT ledger_entries_rate_positive CHECK (rate > 0 AND rate <> 'NaN'::numeric),
  -- I3: an entry in its home currency has rate 1 and no rate row; any other
  -- entry names where its rate came from.
  ADD CONSTRAINT ledger_entries_home_rate CHECK (
    (currency_code = home_currency AND rate = 1 AND rate_source IS NULL AND rate_date IS NULL AND rate_factor_id IS NULL)
    OR (currency_code <> home_currency AND rate_source IS NOT NULL AND rate_date IS NOT NULL AND rate_date <= accounting_date
      AND rate_factor_id IS NOT NULL)),
  -- The frozen rate names its stored rate row (FX-1-review finding 7, ruling 7).
  ADD CONSTRAINT ledger_entries_rate_factor FOREIGN KEY (tenant_id, environment_id, rate_factor_id) REFERENCES platform.dated_factors (tenant_id, environment_id, factor_id),
  -- FX-1: union with REVERSE-1's replacement of these (0154; `reversal` kept).
  DROP CONSTRAINT ledger_entries_entry_kind_check,
  ADD CONSTRAINT ledger_entries_entry_kind_check CHECK (entry_kind IN
    ('posting','recognition','repost','reclass','opening','manual','reversal','exchange','revaluation')),
  DROP CONSTRAINT ledger_entries_kind_shape,
  ADD CONSTRAINT ledger_entries_kind_shape CHECK (
    (entry_kind IN ('posting','recognition','exchange') AND source_type_id IS NOT NULL AND record_id IS NOT NULL
      AND source_header_revision IS NOT NULL AND source_line_set_version IS NOT NULL
      AND rule_id IS NOT NULL AND rule_version IS NOT NULL
      AND operation_receipt_id IS NULL AND entry_ordinal IS NULL)
    OR (entry_kind IN ('repost','reclass','opening','manual','revaluation')
      AND operation_receipt_id IS NOT NULL AND entry_ordinal IS NOT NULL)
    OR (entry_kind = 'reversal' AND operation_receipt_id IS NULL AND entry_ordinal IS NULL));
-- The reserved FX kinds' keys: one realised exchange entry per settled source
-- revision (a retried settlement posts once), one revaluation entry per
-- operation ordinal.
CREATE UNIQUE INDEX ledger_entries_exchange_key ON platform.ledger_entries
  (tenant_id, environment_id, company_id, record_id, rule_id, rule_version, source_header_revision,
   source_line_set_version, currency_code, accounting_date)
  NULLS NOT DISTINCT WHERE entry_kind = 'exchange';
CREATE UNIQUE INDEX ledger_entries_revaluation_key ON platform.ledger_entries
  (tenant_id, environment_id, company_id, operation_receipt_id, entry_ordinal)
  NULLS NOT DISTINCT WHERE entry_kind = 'revaluation';

ALTER TABLE platform.ledger_lines
  ALTER COLUMN home_amount SET NOT NULL,
  ADD CONSTRAINT ledger_lines_line_kind CHECK (line_kind IN ('ordinary','rounding','homeOnly')),
  DROP CONSTRAINT ledger_lines_amount_positive,
  -- Door 1 holds for every ordinary line; a rounding or home-only line has no
  -- transaction amount. Every posted line carries a nonzero home amount
  -- (ADR-0093 D1 amendment, fix round 2; FX-1-review finding 5, ruling 5).
  ADD CONSTRAINT ledger_lines_amount_positive CHECK (
    (line_kind = 'ordinary' AND amount > 0 AND home_amount > 0)
    OR (line_kind <> 'ordinary' AND amount = 0 AND home_amount > 0));
ALTER TABLE platform.ledger_balances
  ALTER COLUMN home_debit_total DROP DEFAULT,
  ALTER COLUMN home_credit_total DROP DEFAULT,
  ADD CONSTRAINT ledger_balances_home_totals CHECK (home_debit_total >= 0 AND home_credit_total >= 0);

-- round_half_even(amount x rate x 10^exponent) in exact numeric. Amount is a
-- non-negative count of minor units; so is the result.
CREATE FUNCTION north_star_internal.ledger_home_amount(amount bigint, rate numeric, exponent integer) RETURNS bigint
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
DECLARE exact numeric := amount::numeric * rate * power(10::numeric, exponent); whole numeric := floor(exact); BEGIN
  IF exact - whole > 0.5 OR (exact - whole = 0.5 AND mod(whole, 2) = 1) THEN RETURN (whole + 1)::bigint; END IF;
  RETURN whole::bigint; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_home_amount(bigint, numeric, integer) FROM PUBLIC;

-- The rounding account, resolved as open_item_post_plan resolves a role: the
-- map's binding for the currency, else its currency-free binding, else the one
-- active account of that kind; several -> ambiguous; none -> unmapped.
CREATE FUNCTION north_star_internal.ledger_rounding_account(company uuid, currency text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  account uuid; candidates uuid[]; BEGIN
  SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, company, 'northstar.ledger:role.rounding_difference')
      AND b.qualifier IS NULL AND (b.currency_code = currency OR b.currency_code IS NULL)
    ORDER BY b.currency_code NULLS LAST LIMIT 1;
  IF account IS NULL THEN
    SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id)
          = (t, e, company, 'northstar.ledger:role.rounding_difference') AND a.active;
    IF cardinality(candidates) > 1 THEN
      RAISE EXCEPTION 'ledger.ambiguousRole: northstar.ledger:role.rounding_difference'; END IF;
    account := candidates[1]; END IF;
  IF account IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: northstar.ledger:role.rounding_difference'; END IF;
  RETURN account; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_rounding_account(uuid, text) FROM PUBLIC;

-- Checked before commit, every entry, both units (I1, I2, I4, I5). The order
-- names the first broken rule: lines, transaction balance, home-only lines,
-- the rounding residue bound, each ordinary line's conversion, home balance.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_balanced() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE x platform.ledger_entries; exponent integer; line_count bigint; debits numeric; credits numeric;
  ordinary_count bigint; home_debits numeric; home_credits numeric; rounding_count bigint; rounding_home numeric;
  home_only_count bigint; BEGIN
  SELECT * INTO x FROM platform.ledger_entries
    WHERE (tenant_id, environment_id, entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.entry_id);
  SELECT count(*), coalesce(sum(amount) FILTER (WHERE side = 'D'), 0), coalesce(sum(amount) FILTER (WHERE side = 'C'), 0),
         count(*) FILTER (WHERE line_kind = 'ordinary'),
         coalesce(sum(home_amount) FILTER (WHERE side = 'D'), 0), coalesce(sum(home_amount) FILTER (WHERE side = 'C'), 0),
         count(*) FILTER (WHERE line_kind = 'rounding'), coalesce(sum(home_amount) FILTER (WHERE line_kind = 'rounding'), 0),
         count(*) FILTER (WHERE line_kind = 'homeOnly')
    INTO line_count, debits, credits, ordinary_count, home_debits, home_credits, rounding_count, rounding_home,
         home_only_count
    FROM platform.ledger_lines
    WHERE (tenant_id, environment_id, entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.entry_id);
  IF line_count < 2 THEN RAISE EXCEPTION 'ledger.tooFewLines'; END IF;
  IF debits <> credits THEN RAISE EXCEPTION 'ledger.unbalanced'; END IF;
  -- I5: home-only lines on the two FX kinds only; a rounding line only on an
  -- entry in another currency, one at most, on the rounding role.
  IF home_only_count > 0 AND x.entry_kind NOT IN ('exchange','revaluation') THEN
    RAISE EXCEPTION 'ledger.homeOnlyRefused'; END IF;
  IF rounding_count > 0 AND (x.currency_code = x.home_currency OR rounding_count > 1 OR EXISTS (
      SELECT FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
        AND l.line_kind = 'rounding' AND l.role_id <> 'northstar.ledger:role.rounding_difference')) THEN
    RAISE EXCEPTION 'ledger.homeOnlyRefused'; END IF;
  -- The residue of n half-even roundings is at most n/2 minor units; more
  -- means a home amount did not come from the conversion.
  IF rounding_home > ceil(ordinary_count / 2.0) THEN RAISE EXCEPTION 'ledger.roundingResidue'; END IF;
  -- I4 (and I3 at rate 1): each ordinary line is its amount converted at the
  -- entry's stored rate, recomputed here.
  SELECT h.minor_unit - c.minor_unit INTO exponent FROM platform.ledger_currencies h, platform.ledger_currencies c
    WHERE (h.currency_code, c.currency_code) = (x.home_currency, x.currency_code);
  IF EXISTS (SELECT FROM platform.ledger_lines l
      WHERE (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
        AND l.line_kind = 'ordinary'
        AND l.home_amount IS DISTINCT FROM north_star_internal.ledger_home_amount(l.amount, x.rate, exponent)) THEN
    RAISE EXCEPTION 'ledger.homeAmountMismatch'; END IF;
  -- I2: home debits equal home credits.
  IF home_debits <> home_credits THEN RAISE EXCEPTION 'ledger.homeUnbalanced'; END IF;
  RETURN NULL; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(
  released uuid, company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb, original_entry uuid
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
  -- FX-1 was: reverses uuid; BEGIN
  -- FX-1 {
  reverses uuid;
  -- FX-1: the entry's home currency, its frozen rate and the rounding line.
  home text; converts boolean; exponent integer; rate numeric(24,12) := 1; rate_source text; rate_date date;
  rate_factor uuid; pinned platform.dated_factors; source_entry platform.ledger_entries; original_homes jsonb;
  original_rounding jsonb; residue bigint := 0; rounding_account uuid; BEGIN
  -- FX-1 }
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3: one writer call per transaction (see header).
  IF current_setting('north_star.ledger_entry_written', true) = 'yes' THEN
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
           -- FX-1 was: jsonb_agg(l.dimension_set_id ORDER BY l.line_number)
      -- FX-1 was: INTO lines,original_sets FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
           -- FX-1 {
           jsonb_agg(l.dimension_set_id ORDER BY l.line_number), jsonb_agg(l.home_amount ORDER BY l.line_number)
      INTO lines,original_sets,original_homes FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
           -- FX-1 }
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      -- FX-1 was: WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency);
    -- FX-1 was: IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    -- FX-1 {
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency)
        AND l.line_kind = 'ordinary';
    IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    -- FX-1 (design read amendment 14): a mirror (an open-item void, a carry-in
    -- void, a scheduled reversal) copies the original's rate, its home amounts
    -- and its rounding line, flipped; it never re-converts at today's rate.
    SELECT * INTO source_entry FROM platform.ledger_entries x
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code)=(t,e,company,original_entry,currency);
    IF EXISTS (SELECT FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,original_entry)
        AND l.line_kind = 'homeOnly') THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    SELECT jsonb_build_object('accountId',l.account_id,'side',CASE WHEN l.side = 'D' THEN 'C' ELSE 'D' END,
             'homeAmount',l.home_amount)
      INTO original_rounding FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,original_entry) AND l.line_kind = 'rounding';
    -- FX-1 }
  ELSIF provenance->>'reasonCode' IN ('openItem.void','openItem.carryInVoid') OR kind = 'reversal'
      OR (provenance->>'reasonCode' = 'openItem.carryIn' AND kind IS DISTINCT FROM 'opening') THEN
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
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void'))) THEN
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
  -- FX-1 {
  -- FX-1: every entry carries its company's home currency (ME-1a's column).
  -- A company whose home currency is owed posts nothing until it is named.
  home := period.home_currency;
  IF home IS NULL THEN RAISE EXCEPTION 'ledger.homeCurrencyOwed'; END IF;
  converts := currency IS DISTINCT FROM home;
  IF converts AND original_entry IS NOT NULL THEN
    IF source_entry.home_currency IS DISTINCT FROM home THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    rate := source_entry.rate; rate_source := source_entry.rate_source; rate_date := source_entry.rate_date;
    rate_factor := source_entry.rate_factor_id;
  ELSIF converts THEN
    -- A backfilled or defaulted home currency is provisional (ME-1a): nobody
    -- chose it, so nothing is converted into it until the owner names it.
    IF period.home_currency_source IS DISTINCT FROM 'owner' THEN
      RAISE EXCEPTION 'ledger.homeCurrencyProvisional'; END IF;
    -- The owner-entered rate of the accounting date (FX-2, source 'owner'),
    -- frozen on the entry with its row ID. Missing or stale refuses
    -- (FX-RATES); a missing rate is never 1.
    pinned := north_star_internal.dated_factor_on(company, 'currency', currency, home, entry_day, 'owner');
    rate := pinned.factor; rate_source := pinned.source; rate_date := pinned.factor_date;
    rate_factor := pinned.factor_id; END IF;
  IF converts THEN
    SELECT h.minor_unit - c.minor_unit INTO exponent FROM platform.ledger_currencies h, platform.ledger_currencies c
      WHERE (h.currency_code, c.currency_code) = (home, currency);
    IF exponent IS NULL THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
    -- Home amounts are computed here, never taken from a caller (a line that
    -- names one is refused below). The residue of per-line half-even rounding
    -- goes on one rounding line to the rounding_difference account, resolved
    -- under lock 4 (the map row) before the account lock it then joins.
    IF original_entry IS NOT NULL THEN
      rounding_account := (original_rounding->>'accountId')::uuid;
    ELSE
      -- Every posted line carries a nonzero home amount (ADR-0093 D1): a line
      -- too small to convert is refused, never stored at 0.
      IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE (l->>'amount')::bigint > 0
          AND north_star_internal.ledger_home_amount((l->>'amount')::bigint, rate, exponent) = 0) THEN
        RAISE EXCEPTION 'ledger.homeAmountZero'; END IF;
      SELECT coalesce(sum(CASE WHEN l->>'side' = 'D' THEN 1 ELSE -1 END
          * north_star_internal.ledger_home_amount((l->>'amount')::bigint, rate, exponent)), 0)
        INTO residue FROM jsonb_array_elements(lines) l;
      IF residue <> 0 THEN
        -- Lock 4: the company account-map row.
        PERFORM FROM platform.ledger_account_maps m
          WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) FOR SHARE OF m;
        IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
        rounding_account := north_star_internal.ledger_rounding_account(company, currency); END IF; END IF; END IF;
  -- FX-1 }
  entry_month := entry_day - (extract(day FROM entry_day)::integer - 1);
  -- Lock 5: the entry's accounts, ascending. Lock 4 (the map row) joins in 1a-iii.
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      -- FX-1 was: AND a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(lines) l)
      -- FX-1 {
      AND (a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(lines) l)
        OR a.account_id = rounding_account)
      -- FX-1 }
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
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class IS DISTINCT FROM acct.role_class THEN RAISE EXCEPTION 'ledger.roleMisfit'; END IF; END IF;
    -- FX-1 {
    -- FX-LANDING-1 (FOREIGN-CURRENCY-1 ruling 5): which rate GST/HST converts at
    -- is the accountant's open question, so an entry in another currency that
    -- carries tax is refused until it is answered; a mirror restores a stored one.
    IF converts AND original_entry IS NULL
        AND line_role IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable') THEN
      RAISE EXCEPTION 'ledger.foreignTaxRefused'; END IF;
    -- FX-1 }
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
      -- FX-1 was: CASE WHEN line ? 'dimensions' THEN jsonb_build_object('dimensions',line->'dimensions') ELSE '{}'::jsonb END); END LOOP;
      -- FX-1 {
      CASE WHEN line ? 'dimensions' THEN jsonb_build_object('dimensions',line->'dimensions') ELSE '{}'::jsonb END ||
      CASE WHEN NOT converts THEN '{}'::jsonb WHEN original_entry IS NOT NULL
        THEN jsonb_build_object('homeAmount', (original_homes->>(n::integer - 1))::bigint)
        ELSE jsonb_build_object('homeAmount',
          north_star_internal.ledger_home_amount((line->>'amount')::bigint, rate, exponent)) END); END LOOP;
  -- The one rounding line (D5): transaction amount 0, home amount the residue,
  -- last. A mirror restores the original's, flipped, even on a retired account.
  IF rounding_account IS NOT NULL THEN
    SELECT a.kind_role_id, a.active INTO acct FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, rounding_account);
    IF NOT FOUND OR acct.kind_role_id IS DISTINCT FROM 'northstar.ledger:role.rounding_difference' THEN
      RAISE EXCEPTION 'ledger.unmappedRole: northstar.ledger:role.rounding_difference'; END IF;
    IF original_entry IS NULL AND NOT acct.active THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', jsonb_array_length(accepted) + 1,
      'accountId', rounding_account, 'roleId', 'northstar.ledger:role.rounding_difference', 'qualifier', NULL,
      'side', CASE WHEN original_entry IS NOT NULL THEN original_rounding->>'side' WHEN residue > 0 THEN 'C' ELSE 'D' END,
      'amount', 0, 'lineKind', 'rounding', 'homeAmount',
      CASE WHEN original_entry IS NOT NULL THEN (original_rounding->>'homeAmount')::bigint ELSE abs(residue) END)); END IF;
      -- FX-1 }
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
        ORDER BY (m->>'dimensionId') COLLATE "C",(m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      IF member->>'dimensionId' = 'costObject' THEN
        target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      ELSE
        IF NOT EXISTS (SELECT FROM jsonb_array_elements(dimension_catalog->'kinds') d
            WHERE d->>'dimensionId'=member->>'dimensionId' AND d->>'entityId'=member->>'entityId')
          THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
        target_sql := north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ' FOR SHARE NOWAIT)' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF; END LOOP;
    -- All targets are held. Concurrent interns acquire missing unique keys in the same order.
    FOR member IN SELECT m FROM (SELECT DISTINCT north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions') AS m
        FROM jsonb_array_elements(accepted) leg WHERE leg ? 'costObject' OR leg ? 'dimensions') members ORDER BY m::text COLLATE "C" LOOP
      INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
        VALUES(t,e,company,member) ON CONFLICT (tenant_id,environment_id,company_id,members) DO NOTHING;
      SELECT s.set_id INTO STRICT stored_set FROM platform.ledger_dimension_sets s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.members)=(t,e,company,member);
      set_ids := set_ids || jsonb_build_object(member::text,stored_set); END LOOP; END IF;
  -- Lock 6: balance rows, ascending, missing rows included.
  INSERT INTO platform.ledger_balances AS b (tenant_id, environment_id, company_id, account_id, currency_code,
      -- FX-1 was: accounting_month, debit_total, credit_total, recorded_horizon)
    -- FX-1 was: SELECT t, e, company, (a->>'accountId')::uuid, currency, entry_month,
      -- FX-1 {
      accounting_month, debit_total, credit_total, recorded_horizon, home_debit_total, home_credit_total)
    SELECT t, e, company, (a->>'accountId')::uuid, currency, entry_month,
      -- FX-1 }
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0),
      -- FX-1 was: coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0), recorded
      -- FX-1 was: FROM jsonb_array_elements(accepted) a GROUP BY (a->>'accountId')::uuid
      -- FX-1 {
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0), recorded,
      coalesce(sum(coalesce((a->>'homeAmount')::bigint, (a->>'amount')::bigint)) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum(coalesce((a->>'homeAmount')::bigint, (a->>'amount')::bigint)) FILTER (WHERE a->>'side' = 'C'), 0)
      FROM jsonb_array_elements(accepted) a GROUP BY (a->>'accountId')::uuid
      -- FX-1 }
      ORDER BY (a->>'accountId')::uuid
    ON CONFLICT (tenant_id, environment_id, company_id, account_id, currency_code, accounting_month) DO UPDATE
      SET debit_total = b.debit_total + EXCLUDED.debit_total, credit_total = b.credit_total + EXCLUDED.credit_total,
          -- FX-1 was: recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon);
          -- FX-1 {
          recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon),
          home_debit_total = b.home_debit_total + EXCLUDED.home_debit_total,
          home_credit_total = b.home_credit_total + EXCLUDED.home_credit_total;
          -- FX-1 }
  -- Lock 7: the per-company entry-number counter, last.
  UPDATE platform.ledger_entry_counters SET last_number = last_number + 1
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) RETURNING last_number INTO entry_no;
  IF entry_no IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code, accounting_date,
      recorded_at, entry_kind, source_type_id, record_id, source_header_revision, source_line_set_version, rule_id,
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest,
      -- FX-1 was: reverses_entry_id)
    -- FX-1 was: VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      -- FX-1 {
      reverses_entry_id, home_currency, rate, rate_source, rate_date, rate_factor_id)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      -- FX-1 }
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      -- FX-1 was: entry_no, digest, reverses);
      -- FX-1 {
      entry_no, digest, reverses, home, rate, rate_source, rate_date, rate_factor);
      -- FX-1 }
  INSERT INTO platform.ledger_lines (tenant_id, environment_id, entry_id, line_number, company_id, account_id, role_id,
      -- FX-1 was: qualifier, side, currency_code, amount, dimension_set_id)
      -- FX-1 {
      qualifier, side, currency_code, amount, home_amount, line_kind, dimension_set_id)
      -- FX-1 }
    SELECT t, e, entry, (a->>'n')::integer, company, (a->>'accountId')::uuid, a->>'roleId', a->>'qualifier', a->>'side',
      -- FX-1 was: currency, (a->>'amount')::bigint, CASE WHEN original_entry IS NOT NULL THEN (original_sets->>((a->>'n')::integer-1))::uuid
      -- FX-1 {
      currency, (a->>'amount')::bigint, coalesce((a->>'homeAmount')::bigint, (a->>'amount')::bigint),
      coalesce(a->>'lineKind', 'ordinary'), CASE WHEN original_entry IS NOT NULL AND a->>'lineKind' IS NULL
        THEN (original_sets->>((a->>'n')::integer-1))::uuid
      -- FX-1 }
        ELSE (set_ids->>(north_star_internal.ledger_dimension_join(a->'costObject',a->'dimensions')::text))::uuid END FROM jsonb_array_elements(accepted) a;
  -- The projection equals the sum of lines and their greatest recorded_at,
  -- recomputed in this transaction for every row this entry touched.
  IF EXISTS (SELECT FROM platform.ledger_balances b
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.currency_code, b.accounting_month) =
            (t, e, company, currency, entry_month)
        AND b.account_id IN (SELECT (a->>'accountId')::uuid FROM jsonb_array_elements(accepted) a)
        AND NOT EXISTS (SELECT FROM (
          SELECT coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0) AS debits,
                 -- FX-1 was: coalesce(sum(l.amount) FILTER (WHERE l.side = 'C'), 0) AS credits, max(x.recorded_at) AS horizon
                 -- FX-1 {
                 coalesce(sum(l.amount) FILTER (WHERE l.side = 'C'), 0) AS credits, max(x.recorded_at) AS horizon,
                 coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'D'), 0) AS home_debits,
                 coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'C'), 0) AS home_credits
                 -- FX-1 }
            FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) =
                  (b.tenant_id, b.environment_id, b.company_id, b.account_id, b.currency_code)
              AND x.accounting_date >= b.accounting_month
              AND x.accounting_date < b.accounting_month + interval '1 month') summed
          -- FX-1 was: WHERE (summed.debits, summed.credits, summed.horizon) IS NOT DISTINCT FROM
                -- FX-1 was: (b.debit_total, b.credit_total, b.recorded_horizon))) THEN
          -- FX-1 {
          WHERE (summed.debits, summed.credits, summed.horizon, summed.home_debits, summed.home_credits) IS NOT DISTINCT FROM
                (b.debit_total, b.credit_total, b.recorded_horizon, b.home_debit_total, b.home_credit_total))) THEN
          -- FX-1 }
    RAISE EXCEPTION 'ledger.projectionMismatch'; END IF;
  RETURN entry; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid) FROM PUBLIC;
