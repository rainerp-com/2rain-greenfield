-- PAY-ONLINE-1, slice 1: a customer pays a paper online, whatever the paper and the service.
--
-- The card connection of 0117 goes, whole: it wrote a payment on its paper in SQL of its own,
-- knew one currency and one whole invoice, and booked by itself. No customer has a row of it
-- (ADR-0066). What takes its place:
--   * A connection of 0150 that says in which currencies it takes payments. Nothing else tells
--     it apart; which service it is stands in its connector ID and is asked nowhere.
--   * pay_links: a person asked for an amount on one paper. The worker has the service open a
--     page, asks what became of it, and closes it. Under the paper's lock, what may still be
--     asked is what is left, minus every link the service has not confirmed as closed and
--     unpaid, minus every payment that came and is not booked.
--   * pay_payments: money the service says it took. A message only says "ask": a payment
--     counts once the worker asked the service itself and it said the same.
--   * pay_knocks: one row a connection, how often it was knocked, and how often falsely.
-- Nothing here writes an entry, an application or a balance. A payment is put on its paper by
-- the ordinary acts of a person (openItem.apply), as every other one.
--
-- New login: north_star_pay_listener, in place of the two of 0117. No table right for anybody.
-- Lock order: the party, the paper, the link; the worker takes a link or a payment alone and
-- reads the paper without a lock.

-- ---------------------------------------------------------------------------
-- 0117 goes.
-- ---------------------------------------------------------------------------
-- A kind of decision that is no more keeps its row, for the decisions that name it, and is
-- retired: nobody is offered it and nobody can ask for it.
ALTER TABLE platform.staff_decision_kinds ADD COLUMN retired boolean NOT NULL DEFAULT false;
GRANT SELECT (retired) ON platform.staff_decision_kinds TO north_star_identity;
UPDATE platform.staff_decision_kinds SET retired = true, choices_reader = NULL WHERE kind IN ('cardMerchant','cardCollection');
CREATE OR REPLACE FUNCTION north_star_internal.staff_decision_registration(requested text,answer text,company uuid,target_count integer)
RETURNS platform.staff_decision_kinds LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE registration platform.staff_decision_kinds; BEGIN
  SELECT * INTO registration FROM platform.staff_decision_kinds k WHERE k.kind=requested AND NOT k.retired FOR SHARE;
  IF NOT FOUND OR (registration.company_mode='required' AND company IS NULL)
    OR (registration.company_mode='none' AND company IS NOT NULL)
    OR target_count > registration.max_targets
    OR (answer IS NULL AND cardinality(registration.outcomes) <> 1)
    OR (answer IS NOT NULL AND NOT (answer=ANY(registration.outcomes)))
    THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  RETURN registration; END $$;

DO $$ DECLARE f regprocedure; tab text; BEGIN
  IF EXISTS (SELECT FROM platform.card_merchants) OR EXISTS (SELECT FROM platform.card_collections)
     OR EXISTS (SELECT FROM platform.card_inbox) THEN RAISE EXCEPTION 'pay.cardRowsStand'; END IF;
  FOR tab IN SELECT table_name FROM north_star_internal.card_guard_registry LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS card_funded_receipt ON north_star_module.%I', tab); END LOOP;
  DROP TRIGGER card_funding_guard ON platform.open_item_approval_grants;
  DROP TRIGGER card_install_guards ON platform.release_activation_verification_receipts;
  -- Functions that take or return a row of a table go with their table.
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('platform','north_star_internal') AND left(p.proname, 5) = 'card_' LOOP
    EXECUTE format('DROP FUNCTION %s CASCADE', f); END LOOP;
  DROP TABLE platform.card_settlements, platform.card_reviews, platform.card_delivery_attempts,
    platform.card_collections, platform.card_inbox, platform.card_merchants, north_star_internal.card_guard_registry CASCADE; END $$;
REVOKE USAGE ON SCHEMA platform FROM north_star_card_verifier, north_star_card_settlement;
DROP ROLE north_star_card_verifier;
DROP ROLE north_star_card_settlement;

CREATE ROLE north_star_pay_listener LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA platform TO north_star_pay_listener;
ALTER ROLE north_star_pay_listener SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_pay_listener SET log_parameter_max_length = 0;

-- ---------------------------------------------------------------------------
-- A connection that takes payments.
-- ---------------------------------------------------------------------------
-- The currencies it pays out unchanged. Null: a connection of another kind.
ALTER TABLE platform.connections
  ADD COLUMN takes_payments_in text[] CHECK (takes_payments_in IS NULL
    OR array_to_string(takes_payments_in, ',', '?') ~ '^[A-Z]{3}(,[A-Z]{3}){0,19}$'),
  -- Who asked to end it while pages of it were open; it ends when the last is closed.
  ADD COLUMN payments_end_by uuid,
  ADD CONSTRAINT connections_payments_account CHECK (takes_payments_in IS NULL OR account_ref IS NOT NULL),
  ADD CONSTRAINT connections_payments_end CHECK (payments_end_by IS NULL OR takes_payments_in IS NOT NULL);

-- The account at the service, in whatever letters it is written: everything below is known by
-- it, and not by the connection, which may be ended and made again. No connector has a space.
CREATE FUNCTION north_star_internal.pay_at(c platform.connections) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT ($1).connector_id || ' ' || lower(($1).account_ref) $$;

CREATE TABLE platform.pay_links (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  link_id uuid NOT NULL DEFAULT gen_random_uuid(), connection_id uuid NOT NULL, at_service text NOT NULL,
  -- The paper as it stood: its type and record, whose it is, what it is called.
  entity_id text NOT NULL CHECK (length(entity_id) BETWEEN 1 AND 300), record_id uuid NOT NULL,
  party_id uuid NOT NULL, paper text NOT NULL CHECK (length(paper) BETWEEN 1 AND 200),
  currency text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 999999999999),
  open_until timestamptz NOT NULL,
  client_key uuid NOT NULL, asked_by uuid NOT NULL, asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- waiting: the service was not heard to have a page yet. open: it has one. closed: it says
  -- closed and unpaid, or never had one. paid: money came on it.
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','open','closed','paid')),
  reference text CHECK (length(reference) BETWEEN 1 AND 200),
  page text CHECK (page ~ '^https://[^\s]+$' AND length(page) <= 2048),
  settled_at timestamptz,
  -- Why it is to be closed, and by whom; empty for the program itself.
  -- 'paid': money came on it and the service still says it is open.
  end_why text CHECK (end_why IN ('person','until','less','changed','connection','differs','paid')),
  end_by uuid, end_at timestamptz,
  trouble text CHECK (trouble IN ('away','refused','answer','notKnown')),
  tries integer NOT NULL DEFAULT 0 CHECK (tries >= 0),
  next_at timestamptz DEFAULT clock_timestamp(),
  ticket uuid UNIQUE, ticket_does text CHECK (ticket_does IN ('open','again','page','end')), lease_until timestamptz,
  PRIMARY KEY (tenant_id, environment_id, company_id, link_id), UNIQUE (link_id),
  UNIQUE (tenant_id, environment_id, company_id, client_key),
  UNIQUE (tenant_id, environment_id, at_service, reference),
  CHECK ((state IN ('closed','paid')) = (settled_at IS NOT NULL)),
  CHECK (state <> 'open' OR (reference IS NOT NULL AND page IS NOT NULL)),
  CHECK ((end_why IS NULL) = (end_at IS NULL)),
  CHECK ((ticket IS NULL) = (lease_until IS NULL) AND (ticket IS NULL) = (ticket_does IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
CREATE INDEX pay_links_paper ON platform.pay_links (tenant_id, environment_id, company_id, entity_id, record_id);
CREATE INDEX pay_links_due ON platform.pay_links (tenant_id, environment_id, next_at) WHERE next_at IS NOT NULL;
CREATE INDEX pay_links_listed ON platform.pay_links (tenant_id, environment_id, company_id, asked_at DESC);

CREATE TABLE platform.pay_payments (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  payment_id uuid NOT NULL DEFAULT gen_random_uuid(), connection_id uuid NOT NULL, at_service text NOT NULL,
  link_id uuid,
  -- The service's own reference of the money, or of a page nobody here asked for.
  about text NOT NULL CHECK (about IN ('payment','page')),
  reference text NOT NULL CHECK (length(reference) BETWEEN 1 AND 200),
  heard_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- What a message said, kept only to be held against the answer.
  said_amount bigint, said_currency text CHECK (said_currency ~ '^[A-Z]{3}$'),
  -- heard: the service did not confirm it yet. confirmed: it said so itself. none: it says
  -- there is no such money.
  state text NOT NULL DEFAULT 'heard' CHECK (state IN ('heard','confirmed','none')),
  confirmed_at timestamptz, amount bigint CHECK (amount > 0), currency text CHECK (currency ~ '^[A-Z]{3}$'),
  paid_at timestamptz, fee bigint CHECK (fee >= 0), trial boolean,
  -- The service said two things that do not agree: a person looks.
  -- 'before', with 'none': it is of the time when the account stood in another company.
  differs text CHECK (differs IN ('account','message','later','messages','before')),
  trouble text CHECK (trouble IN ('away','refused','answer','notKnown')),
  tries integer NOT NULL DEFAULT 0 CHECK (tries >= 0),
  next_at timestamptz DEFAULT clock_timestamp(),
  ticket uuid UNIQUE, lease_until timestamptz,
  -- The payment in the books that a person made of it; those that were made of it and voided
  -- again, after which it waits once more.
  booked_entity text, booked_record uuid, booked_by uuid, booked_at timestamptz,
  voided_records uuid[] NOT NULL DEFAULT '{}',
  -- What the service says went back to the payer until now: each return by its reference, and
  -- all of it. What of that is taken back in the books: the first so many of them, and each
  -- time the payment that was made void and the one that was made for what stayed.
  returns jsonb NOT NULL DEFAULT '[]', returned bigint NOT NULL DEFAULT 0,
  gone bigint NOT NULL DEFAULT 0, taken_back jsonb NOT NULL DEFAULT '[]',
  CHECK (jsonb_array_length(taken_back) <= jsonb_array_length(returns)),
  CHECK (gone >= 0 AND gone <= returned AND returned <= coalesce(amount, 0)),
  CHECK (booked_record IS NULL OR gone < amount),
  CHECK ((booked_record IS NULL) = (booked_entity IS NULL) AND (booked_record IS NULL) = (booked_by IS NULL) AND (booked_record IS NULL) = (booked_at IS NULL)),
  CHECK (booked_record IS NULL OR (state = 'confirmed' AND NOT trial)),
  UNIQUE (tenant_id, environment_id, booked_record),
  PRIMARY KEY (tenant_id, environment_id, company_id, payment_id), UNIQUE (payment_id),
  -- Once, whichever way it is heard of, by whichever connection, in whichever company.
  CONSTRAINT pay_payments_once UNIQUE (tenant_id, environment_id, at_service, about, reference),
  CHECK ((state = 'confirmed') = (confirmed_at IS NOT NULL)),
  CHECK (state <> 'confirmed' OR (about = 'payment' AND amount IS NOT NULL AND currency IS NOT NULL AND paid_at IS NOT NULL AND trial IS NOT NULL)),
  CHECK ((ticket IS NULL) = (lease_until IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections,
  FOREIGN KEY (tenant_id, environment_id, company_id, link_id) REFERENCES platform.pay_links
);
CREATE INDEX pay_payments_link ON platform.pay_payments (link_id) WHERE link_id IS NOT NULL;
CREATE INDEX pay_payments_due ON platform.pay_payments (tenant_id, environment_id, next_at) WHERE next_at IS NOT NULL;
CREATE INDEX pay_payments_listed ON platform.pay_payments (tenant_id, environment_id, company_id, heard_at DESC);

CREATE TABLE platform.pay_knocks (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  minute timestamptz NOT NULL, in_minute integer NOT NULL DEFAULT 0,
  -- False ones are counted by themselves, at most so many a minute.
  refused bigint NOT NULL DEFAULT 0, last_refused_at timestamptz, last_kept_at timestamptz, refused_in_minute integer NOT NULL DEFAULT 0,
  -- The other way round: once a day the service is asked which payouts it made.
  payouts_from timestamptz, payouts_next_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  payouts_tries integer NOT NULL DEFAULT 0, payouts_trouble text CHECK (payouts_trouble IN ('away','refused','answer')),
  payouts_ticket uuid UNIQUE, payouts_lease timestamptz,
  CHECK ((payouts_ticket IS NULL) = (payouts_lease IS NULL)),
  PRIMARY KEY (tenant_id, environment_id, company_id, connection_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
-- What the service sent to the bank at once, and every part of it as the service says it.
CREATE TABLE platform.pay_payouts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  payout_id uuid NOT NULL DEFAULT gen_random_uuid(), connection_id uuid NOT NULL, at_service text NOT NULL,
  reference text NOT NULL CHECK (length(reference) BETWEEN 1 AND 200),
  heard_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- heard: not said to be sent yet. sent: the service said so itself, with all its parts.
  -- none: it was sent before this company had the account.
  state text NOT NULL DEFAULT 'heard' CHECK (state IN ('heard','sent','failed','none')),
  -- Below zero where the service takes money back.
  net bigint, currency text CHECK (currency ~ '^[A-Z]{3}$'), sent_at timestamptz, trial boolean,
  -- The whole answer, to know another one by.
  digest text,
  differs text CHECK (differs IN ('account','currency','other','held','sum','again','later','before')),
  trouble text CHECK (trouble IN ('away','refused','answer','notKnown')),
  tries integer NOT NULL DEFAULT 0 CHECK (tries >= 0),
  next_at timestamptz DEFAULT clock_timestamp(),
  ticket uuid UNIQUE, lease_until timestamptz,
  PRIMARY KEY (tenant_id, environment_id, company_id, payout_id), UNIQUE (payout_id),
  CONSTRAINT pay_payouts_once UNIQUE (tenant_id, environment_id, company_id, at_service, reference),
  CHECK (state <> 'sent' OR (net IS NOT NULL AND currency IS NOT NULL AND sent_at IS NOT NULL AND trial IS NOT NULL AND digest IS NOT NULL)),
  CHECK ((ticket IS NULL) = (lease_until IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
-- One that was sent is of one company alone; one with money of another in it is of nobody.
CREATE UNIQUE INDEX pay_payouts_one_company ON platform.pay_payouts (tenant_id, environment_id, at_service, reference)
  WHERE state = 'sent' AND differs IS DISTINCT FROM 'before';
CREATE INDEX pay_payouts_due ON platform.pay_payouts (tenant_id, environment_id, next_at) WHERE next_at IS NOT NULL;
CREATE INDEX pay_payouts_listed ON platform.pay_payouts (tenant_id, environment_id, company_id, heard_at DESC);

CREATE TABLE platform.pay_payout_parts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  payout_id uuid NOT NULL, part integer NOT NULL CHECK (part BETWEEN 1 AND 5000), connection_id uuid NOT NULL, at_service text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('payment','return','charge','held','other')),
  reference text NOT NULL CHECK (length(reference) BETWEEN 1 AND 200),
  -- The payment a return is of.
  of_payment text CHECK (length(of_payment) BETWEEN 1 AND 200),
  -- Before the fee; a payment above zero, what is taken off below. The fee is what the service kept of it.
  gross bigint NOT NULL, fee bigint NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, payout_id, part),
  CHECK (kind <> 'payment' OR gross > 0), CHECK (kind NOT IN ('return','charge','held') OR gross <= 0),
  FOREIGN KEY (tenant_id, environment_id, company_id, payout_id) REFERENCES platform.pay_payouts
);
CREATE INDEX pay_payout_parts_return ON platform.pay_payout_parts (at_service, reference) WHERE kind = 'return';
CREATE INDEX pay_payout_parts_payment ON platform.pay_payout_parts (at_service, reference) WHERE kind = 'payment';

-- The account is the connection's own: nobody who writes a row says it.
CREATE FUNCTION north_star_internal.pay_at_service() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  SELECT north_star_internal.pay_at(c) INTO STRICT NEW.at_service FROM platform.connections c WHERE c.connection_id = NEW.connection_id;
  RETURN NEW; END $$;
CREATE TRIGGER pay_links_account BEFORE INSERT ON platform.pay_links FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_at_service();
CREATE TRIGGER pay_payments_account BEFORE INSERT ON platform.pay_payments FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_at_service();
CREATE TRIGGER pay_payouts_account BEFORE INSERT ON platform.pay_payouts FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_at_service();
CREATE TRIGGER pay_payout_parts_account BEFORE INSERT ON platform.pay_payout_parts FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_at_service();

-- The connection of this company that speaks with the account now; where all are ended, the last.
CREATE FUNCTION north_star_internal.pay_connection_now(company uuid, at_service text) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.connection_id FROM platform.connections c WHERE (c.tenant_id, c.environment_id, c.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
    AND c.takes_payments_in IS NOT NULL AND c.status <> 'draft' AND north_star_internal.pay_at(c) = $2
    ORDER BY c.status IN ('active','paused') DESC, c.created_at DESC, c.connection_id LIMIT 1 $$;
-- Whether the account stood in another company before this connection of it was made; and
-- whether another company has it by now.
CREATE FUNCTION north_star_internal.pay_stood_elsewhere(c platform.connections) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.connections x WHERE (x.tenant_id, x.environment_id, x.connector_id, lower(x.account_ref))
      = (($1).tenant_id, ($1).environment_id, ($1).connector_id, lower(($1).account_ref)) AND x.company_id <> ($1).company_id
    AND x.takes_payments_in IS NOT NULL AND x.enabled_by IS NOT NULL AND x.created_at < ($1).created_at) $$;
CREATE FUNCTION north_star_internal.pay_taken_over(c platform.connections) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT ($1).status = 'revoked' AND EXISTS (SELECT FROM platform.connections x WHERE (x.tenant_id, x.environment_id, x.connector_id, lower(x.account_ref))
      = (($1).tenant_id, ($1).environment_id, ($1).connector_id, lower(($1).account_ref)) AND x.company_id <> ($1).company_id
    AND x.status IN ('active','paused')) $$;
-- What another company heard of this account, by its reference: nothing of it is told here.
CREATE FUNCTION north_star_internal.pay_known_elsewhere(c platform.connections, about text, reference text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.pay_payments y WHERE (y.tenant_id, y.environment_id, y.at_service, y.about, y.reference)
      = (($1).tenant_id, ($1).environment_id, north_star_internal.pay_at($1), $2, $3) AND y.company_id <> ($1).company_id)
    OR ($2 = 'page' AND EXISTS (SELECT FROM platform.pay_links k WHERE (k.tenant_id, k.environment_id, k.at_service, k.reference)
      = (($1).tenant_id, ($1).environment_id, north_star_internal.pay_at($1), $3) AND k.company_id <> ($1).company_id)) $$;
-- A payment as the service says it, that is of the time before: another company heard of it or
-- of its page, or it was paid before this connection was made and this company never had it. A
-- service may say whole seconds. Never one that this company confirmed itself.
CREATE FUNCTION north_star_internal.pay_from_before(c platform.connections, said jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM platform.pay_payments m WHERE (m.tenant_id, m.environment_id, m.company_id, m.at_service, m.about, m.reference, m.state)
      = (($1).tenant_id, ($1).environment_id, ($1).company_id, north_star_internal.pay_at($1), 'payment', $2->>'reference', 'confirmed'))
    AND (north_star_internal.pay_known_elsewhere($1, 'payment', $2->>'reference') OR coalesce(north_star_internal.pay_known_elsewhere($1, 'page', $2->>'page'), false)
    OR ((($2->>'at')::timestamptz < date_trunc('second', ($1).created_at)) AND north_star_internal.pay_stood_elsewhere($1)
      AND NOT EXISTS (SELECT FROM platform.pay_payments y WHERE (y.tenant_id, y.environment_id, y.company_id, y.at_service, y.about, y.reference)
        = (($1).tenant_id, ($1).environment_id, ($1).company_id, north_star_internal.pay_at($1), 'payment', $2->>'reference')
        AND (y.state = 'confirmed' OR y.connection_id <> ($1).connection_id))
      AND NOT EXISTS (SELECT FROM platform.pay_links k WHERE (k.tenant_id, k.environment_id, k.company_id, k.at_service, k.reference)
        = (($1).tenant_id, ($1).environment_id, ($1).company_id, north_star_internal.pay_at($1), $2->>'page')))) $$;
-- A payout that holds a part of the time before, known at once or only when the part was asked for.
CREATE FUNCTION north_star_internal.pay_payout_before(o platform.pay_payouts) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(($1).differs = 'before', false) OR EXISTS (SELECT FROM platform.pay_payout_parts r JOIN platform.pay_payments y
      ON (y.tenant_id, y.environment_id, y.company_id, y.at_service, y.about, y.reference) = (r.tenant_id, r.environment_id, r.company_id, r.at_service, 'payment',
        CASE r.kind WHEN 'payment' THEN r.reference ELSE r.of_payment END) AND y.differs = 'before'
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.payout_id) = (($1).tenant_id, ($1).environment_id, ($1).company_id, ($1).payout_id)) $$;

DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['pay_links','pay_payments','pay_knocks','pay_payouts','pay_payout_parts'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime, north_star_module_runtime,
      north_star_workflow_worker, north_star_connector_worker, north_star_pay_listener', tab); END LOOP; END $$;

-- What was asked and what the service confirmed never changes, and nothing is taken away.
CREATE FUNCTION north_star_internal.pay_rows_stand() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' OR TG_TABLE_NAME = 'pay_payout_parts' THEN RAISE EXCEPTION 'pay.rowsStand'; END IF;
  IF TG_TABLE_NAME = 'pay_links' THEN
    IF (to_jsonb(NEW) - ARRAY['state','reference','page','settled_at','end_why','end_by','end_at','trouble','tries','next_at','ticket','ticket_does','lease_until'])
         IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['state','reference','page','settled_at','end_why','end_by','end_at','trouble','tries','next_at','ticket','ticket_does','lease_until'])
       OR (OLD.reference IS NOT NULL AND NEW.reference IS DISTINCT FROM OLD.reference)
       OR (OLD.end_why IS NOT NULL AND (NEW.end_why, NEW.end_by, NEW.end_at) IS DISTINCT FROM (OLD.end_why, OLD.end_by, OLD.end_at))
       -- Closed may turn out to be paid; nothing else goes back.
       OR (OLD.state, NEW.state) NOT IN (('waiting','waiting'),('waiting','open'),('waiting','closed'),('waiting','paid'),('open','open'),
         ('open','closed'),('open','paid'),('closed','closed'),('closed','paid'),('paid','paid')) THEN
      RAISE EXCEPTION 'pay.rowsStand'; END IF;
  ELSIF TG_TABLE_NAME = 'pay_payouts' THEN
    IF (to_jsonb(NEW) - ARRAY['state','net','currency','sent_at','trial','digest','differs','trouble','tries','next_at','ticket','lease_until'])
         IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['state','net','currency','sent_at','trial','digest','differs','trouble','tries','next_at','ticket','lease_until'])
       OR (OLD.state = 'sent' AND (NEW.state, NEW.net, NEW.currency, NEW.sent_at, NEW.trial, NEW.digest)
         IS DISTINCT FROM (OLD.state, OLD.net, OLD.currency, OLD.sent_at, OLD.trial, OLD.digest))
       OR (OLD.differs IS NOT NULL AND NEW.differs IS DISTINCT FROM OLD.differs) THEN RAISE EXCEPTION 'pay.rowsStand'; END IF;
  ELSIF (to_jsonb(NEW) - ARRAY['link_id','said_amount','said_currency','state','confirmed_at','amount','currency','paid_at','fee','trial','differs','trouble','tries','next_at','ticket','lease_until','booked_entity','booked_record','booked_by','booked_at','voided_records','returns','returned','gone','taken_back'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['link_id','said_amount','said_currency','state','confirmed_at','amount','currency','paid_at','fee','trial','differs','trouble','tries','next_at','ticket','lease_until','booked_entity','booked_record','booked_by','booked_at','voided_records','returns','returned','gone','taken_back'])
     OR (OLD.link_id IS NOT NULL AND NEW.link_id IS DISTINCT FROM OLD.link_id)
     OR (OLD.booked_record IS NOT NULL AND NEW.booked_record IS NOT NULL AND NEW.booked_record <> OLD.booked_record)
     OR NEW.returned < OLD.returned OR NEW.gone < OLD.gone OR NOT (NEW.voided_records @> OLD.voided_records)
     OR EXISTS (SELECT FROM jsonb_array_elements(OLD.taken_back) WITH ORDINALITY o(one, n) WHERE NEW.taken_back->(n::integer - 1) IS DISTINCT FROM o.one)
     OR EXISTS (SELECT FROM jsonb_array_elements(OLD.returns) WITH ORDINALITY o(one, n) WHERE NEW.returns->(n::integer - 1) IS DISTINCT FROM o.one)
     OR (OLD.state = 'confirmed' AND (NEW.state, NEW.confirmed_at, NEW.amount, NEW.currency, NEW.paid_at, NEW.trial)
       IS DISTINCT FROM (OLD.state, OLD.confirmed_at, OLD.amount, OLD.currency, OLD.paid_at, OLD.trial)) THEN
    RAISE EXCEPTION 'pay.rowsStand'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER pay_links_stand BEFORE UPDATE OR DELETE ON platform.pay_links
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_rows_stand();
CREATE TRIGGER pay_payments_stand BEFORE UPDATE OR DELETE ON platform.pay_payments
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_rows_stand();
CREATE TRIGGER pay_payouts_stand BEFORE UPDATE OR DELETE ON platform.pay_payouts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_rows_stand();
CREATE TRIGGER pay_payout_parts_stand BEFORE UPDATE OR DELETE ON platform.pay_payout_parts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_rows_stand();
CREATE TRIGGER pay_payouts_no_truncate BEFORE TRUNCATE ON platform.pay_payouts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.pay_rows_stand();
CREATE TRIGGER pay_payout_parts_no_truncate BEFORE TRUNCATE ON platform.pay_payout_parts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.pay_rows_stand();
CREATE TRIGGER pay_links_no_truncate BEFORE TRUNCATE ON platform.pay_links
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.pay_rows_stand();
CREATE TRIGGER pay_payments_no_truncate BEFORE TRUNCATE ON platform.pay_payments
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.pay_rows_stand();

-- Whatever function of 0150 writes it: which currencies, and the account, are said before the
-- owner's yes and never after; and it does not end while a page of it may still take money,
-- unless the owner knowingly goes on. A draft took nothing and goes freely.
CREATE FUNCTION north_star_internal.pay_pages_open(c platform.connections) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  -- Also one that was paid, and that the service was asked to close since it is still open there.
  SELECT EXISTS (SELECT FROM platform.pay_links k WHERE (k.tenant_id, k.environment_id, k.company_id, k.at_service)
      = (($1).tenant_id, ($1).environment_id, ($1).company_id, north_star_internal.pay_at($1))
    AND (k.state IN ('waiting','open') OR (k.state = 'paid' AND k.next_at IS NOT NULL))) $$;
CREATE FUNCTION north_star_internal.pay_connection_stands() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF (OLD.status <> 'draft' OR OLD.takes_payments_in IS NOT NULL) AND NEW.takes_payments_in IS DISTINCT FROM OLD.takes_payments_in
     OR (OLD.takes_payments_in IS NOT NULL AND NEW.account_ref IS DISTINCT FROM OLD.account_ref) THEN
    RAISE EXCEPTION 'pay.connectionStands'; END IF;
  IF OLD.status = 'draft' THEN RETURN NEW; END IF;
  IF NEW.status = 'revoked' AND OLD.status <> 'revoked' AND NEW.takes_payments_in IS NOT NULL
     AND current_setting('north_star.pay_ends_knowingly', true) IS DISTINCT FROM NEW.connection_id::text
     AND north_star_internal.pay_pages_open(NEW) THEN
    RAISE EXCEPTION 'pay.pagesOpen'; END IF;
  IF NEW.status = 'revoked' AND OLD.status <> 'revoked' AND current_setting('north_star.pay_ends_knowingly', true) IS DISTINCT FROM NEW.connection_id::text
     AND NEW.takes_payments_in IS NOT NULL AND EXISTS (SELECT FROM north_star_internal.pay_still_out(NEW.connection_id)) THEN RAISE EXCEPTION 'pay.payoutsToCome'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER pay_connection_stands BEFORE UPDATE ON platform.connections
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.pay_connection_stands();

-- 0459's text and one line more: the key that checks messages is the listener's alone.
CREATE OR REPLACE FUNCTION platform.connection_secret_read(scope_company uuid, scope_connection uuid, scope_slot text)
RETURNS TABLE (version integer, kek_id text, nonce bytea, ciphertext bytea, aad text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  -- The rows worker by its name too: with no service registered it finds nothing, as before.
  IF session_user <> 'north_star_rows_worker'
     AND NOT EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.key_login = session_user) THEN
    PERFORM north_star_internal.connection_guard(scope_company,'worker'); END IF;
  RETURN QUERY SELECT o.version,o.kek_id,o.nonce,o.ciphertext,o.aad FROM platform.connection_secret_slots o
    JOIN platform.connections oc USING (tenant_id,environment_id,company_id,connection_id)
   WHERE (o.tenant_id,o.environment_id,o.company_id,o.connection_id,o.slot) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_connection,scope_slot)
     AND north_star_internal.connection_key_login(oc.connector_id) = session_user
     AND NOT (oc.takes_payments_in IS NOT NULL AND o.slot = 'signing')
     AND o.retired_at IS NULL AND oc.status IN ('draft','active','paused'); END $$;

-- 0460's text and one line more: nor does the program that calls the service put one in.
CREATE OR REPLACE FUNCTION platform.connection_secret_put(scope_company uuid, scope_connection uuid, scope_slot text,
  next_version integer, sealed_kek text, sealed_nonce bytea, sealed_ciphertext bytea) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; latest integer; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.key_login = session_user) THEN
    PERFORM north_star_internal.connection_guard(scope_company,'work'); END IF;
  c := north_star_internal.connection_row(scope_company,scope_connection,false);
  IF c.status = 'revoked' THEN RAISE EXCEPTION 'connection.notActive' USING ERRCODE='55000'; END IF;
  IF c.takes_payments_in IS NOT NULL AND scope_slot = 'signing' THEN PERFORM north_star_internal.connection_guard(scope_company,'manage'); END IF;
  SELECT max(s.version) INTO latest FROM platform.connection_secret_slots s
   WHERE (s.tenant_id,s.environment_id,s.company_id,s.connection_id,s.slot) =
         (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_slot);
  IF next_version <> coalesce(latest,0) + 1 THEN RAISE EXCEPTION 'secret.versionTaken' USING ERRCODE='40001'; END IF;
  UPDATE platform.connection_secret_slots s SET retired_at = clock_timestamp()
   WHERE (s.tenant_id,s.environment_id,s.company_id,s.connection_id,s.slot) =
         (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_slot) AND s.retired_at IS NULL;
  INSERT INTO platform.connection_secret_slots(tenant_id,environment_id,company_id,connection_id,slot,version,kek_id,nonce,ciphertext)
  VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_slot,next_version,sealed_kek,sealed_nonce,sealed_ciphertext);
  RETURN c.tenant_id::text||'|'||c.environment_id::text||'|'||scope_company::text||'|'||c.connection_id::text||'|'||scope_slot||'|'||next_version::text; END $$;
-- 0150's text, under the name it has since 0433; and the yes to a connection says that it takes payments, and in which currencies.
CREATE OR REPLACE FUNCTION north_star_internal.connection_staff_terms_general(t uuid,e uuid,p uuid,c uuid,kind text,answer text,target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE x platform.connections; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'demo') THEN RETURN NULL; END IF;
  SELECT * INTO x FROM platform.connections WHERE (tenant_id,environment_id,company_id,connection_id) = (t,e,c,target)
    AND status = 'draft' AND enabled_by IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('label','Connect '||x.connector_id||coalesce(' account '||x.account_ref,'')
      ||coalesce(' to take payments of customers in '||array_to_string(x.takes_payments_in,', '),''),'connection',target,
    'connector',x.connector_id,'contractVersion',x.contract_version,'account',x.account_ref,'revision',x.revision,'mode','demo')
    ||CASE WHEN x.takes_payments_in IS NULL THEN '{}' ELSE jsonb_build_object('takesPaymentsIn',to_jsonb(x.takes_payments_in)) END; END $$;

-- ---------------------------------------------------------------------------
-- The paper, whatever its type: known by what it is made of, never by its name.
-- ---------------------------------------------------------------------------
-- The type as a thing customers owe on, that a payment into undeposited funds can be used on:
-- its table and the columns that count. Null for any other type.
CREATE FUNCTION north_star_internal.pay_shape(released uuid, entity text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE ops jsonb; item jsonb; storage jsonb; spec jsonb; fields jsonb; shape jsonb; BEGIN
  ops := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations';
  SELECT u#>'{openItem,target}' INTO item FROM jsonb_array_elements(ops) u
    WHERE u->>'lifecycle' = 'active' AND u#>>'{openItem,bindingVersion}' = 'openItem.apply/v1'
      AND u#>>'{openItem,target,entityId}' = entity AND u#>>'{openItem,target,side}' = 'debit'
      AND u#>>'{openItem,source,side}' = 'credit' AND u#>>'{openItem,source,direction}' = 'receivable'
      AND EXISTS (SELECT FROM jsonb_array_elements(ops) i WHERE i->>'lifecycle' = 'active'
        AND i#>>'{openItem,bindingVersion}' IN ('openItem.issue/v1','openItem.issue/v2')
        AND i#>>'{openItem,item,entityId}' = u#>>'{openItem,source,entityId}'
        AND i#>>'{openItem,item,posting,counterRole,defaultRoleId}' = 'northstar.ledger:role.undeposited_funds')
    ORDER BY u->>'operationId' COLLATE "C" LIMIT 1;
  IF item IS NULL THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO spec FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = entity AND h ? 'legalEntity';
  IF spec IS NULL THEN RETURN NULL; END IF;
  SELECT jsonb_object_agg(c->>'canonicalFieldId', c->>'physicalName') INTO fields FROM jsonb_array_elements(spec->'columns') c;
  shape := jsonb_build_object('table', spec->>'physicalTableName', 'company', spec#>>'{legalEntity,column}',
    'state', fields->>(item->>'stateFieldId'), 'left', fields->>(item->>'balanceFieldId'),
    'currency', fields->>(item->>'currencyFieldId'), 'number', fields->>(item->>'numberFieldId'),
    'party', (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = item->>'counterpartyRelationId'),
    'partyType', (SELECT r->>'targetEntityId' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = item->>'counterpartyRelationId'),
    'open', jsonb_build_array(item#>'{states,open}', item#>'{states,partiallySettled}'));
  IF EXISTS (SELECT FROM jsonb_each(shape) one WHERE one.value = 'null') THEN RETURN NULL; END IF;
  RETURN shape; END $$;

-- The paper as it stands: whose, how much is left in minor units, whether it is open.
CREATE FUNCTION north_star_internal.pay_paper(shape jsonb, company uuid, record uuid, locking boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r record; places smallint; BEGIN
  IF shape IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT revision, %I::text AS state, %I::numeric AS remains, %I::text AS currency, %I::text AS number, %I::uuid AS party
      FROM north_star_module.%I WHERE (tenant_id, environment_id, %I, record_id) = ($1,$2,$3,$4) AND archived_at IS NULL %s',
    shape->>'state', shape->>'left', shape->>'currency', shape->>'number', shape->>'party', shape->>'table', shape->>'company',
    CASE WHEN locking THEN 'FOR NO KEY UPDATE' ELSE '' END) INTO r
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, record;
  IF r.revision IS NULL THEN RETURN NULL; END IF;
  SELECT c.minor_unit INTO places FROM platform.ledger_currencies c WHERE c.currency_code = r.currency;
  RETURN jsonb_build_object('revision', r.revision, 'open', coalesce(shape->'open' ? r.state, false), 'number', r.number, 'party', r.party,
    'currency', r.currency, 'places', places,
    'left', CASE WHEN places IS NOT NULL AND trunc(r.remains, places) = r.remains THEN (r.remains * 10::numeric ^ places)::bigint END); END $$;

-- What is asked for already, or came and is not booked, of one paper. In minor units.
CREATE FUNCTION north_star_internal.pay_taken_up(company uuid, entity text, record uuid) RETURNS TABLE (asked bigint, came bigint, came_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH links AS (SELECT k.link_id, k.amount,
        -- Where the owner ended the connection knowingly nobody can be asked: it counts until its last day.
        CASE WHEN k.open_until < clock_timestamp() AND EXISTS (SELECT FROM platform.connections c
          WHERE c.connection_id = north_star_internal.pay_connection_now(k.company_id, k.at_service) AND c.status = 'revoked') THEN 'closed' ELSE k.state END AS state FROM platform.pay_links k
      WHERE (k.tenant_id, k.environment_id, k.company_id, k.entity_id, k.record_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record))
  SELECT (SELECT coalesce(sum(l.amount), 0)::bigint FROM links l WHERE l.state IN ('waiting','open')
           AND NOT EXISTS (SELECT FROM platform.pay_payments p WHERE p.link_id = l.link_id AND p.state <> 'none' AND p.trial IS NOT TRUE)),
         (SELECT coalesce(sum(coalesce(p.amount - p.gone, p.said_amount, l.amount)), 0)::bigint FROM links l JOIN platform.pay_payments p USING (link_id)
           WHERE p.state <> 'none' AND p.trial IS NOT TRUE AND p.booked_record IS NULL AND p.gone IS DISTINCT FROM p.amount),
         (SELECT min(coalesce(p.paid_at, p.heard_at)) FROM links l JOIN platform.pay_payments p USING (link_id)
           WHERE p.state <> 'none' AND p.trial IS NOT TRUE AND p.booked_record IS NULL AND p.gone IS DISTINCT FROM p.amount)
$$;

-- Whether this person may ask for money online on papers of this type in this company.
CREATE FUNCTION north_star_internal.pay_may_ask(company uuid, entity text) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE app jsonb; q jsonb; BEGIN
  IF NOT north_star_internal.ledger_may(company, 'northstar.runtime:permission.payment_ask', 'northstar.runtime:connector.payments') THEN
    RETURN false; END IF;
  IF entity IS NULL THEN RETURN true; END IF;
  app := platform.document_app(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id());
  SELECT value INTO q FROM jsonb_array_elements(app->'queries') WHERE value->>'queryType' = 'get' AND value->>'lifecycle' = 'active'
      AND value#>>'{sourceEntity,targetId}' = entity ORDER BY value->>'queryId' COLLATE "C" LIMIT 1;
  RETURN q IS NOT NULL AND platform.document_record_query_granted(app, q, company::text); END $$;

-- ---------------------------------------------------------------------------
-- A person: makes the connection, asks for a payment, ends a link or the connection.
-- ---------------------------------------------------------------------------
-- 0150's connection_add, and in which currencies it pays out unchanged. It is a draft until
-- the owner's signed yes.
CREATE FUNCTION platform.pay_connection_add(company uuid, requested_connector text, requested_version integer, account text, currencies text[])
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE made uuid; BEGIN
  IF account IS NULL OR cardinality(coalesce(currencies, '{}')) = 0
     OR EXISTS (SELECT FROM unnest(currencies) c WHERE NOT EXISTS (SELECT FROM platform.ledger_currencies k WHERE k.currency_code = c)) THEN
    RAISE EXCEPTION 'pay.connectionInput'; END IF;
  made := platform.connection_add(company, requested_connector, requested_version, account);
  UPDATE platform.connections x SET takes_payments_in = (SELECT array_agg(DISTINCT c ORDER BY c) FROM unnest(currencies) c)
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.connection_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, made);
  RETURN made; END $$;

-- What a person reads before the yes; also what the act itself goes by, then with the lock.
CREATE FUNCTION north_star_internal.pay_stand(company uuid, entity text, record uuid, locking boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  released uuid; shape jsonb; paper jsonb; up record; booked boolean; party uuid; BEGIN
  SELECT p.release_id INTO STRICT released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
  shape := north_star_internal.pay_shape(released, entity);
  IF shape IS NULL THEN RETURN jsonb_build_object('refused', 'pay.notThisType'); END IF;
  IF locking THEN
    party := (north_star_internal.pay_paper(shape, company, record, false)->>'party')::uuid;
    PERFORM pg_advisory_xact_lock(hashtextextended('northstar.openitem:counterparty:'||t||':'||e||':'||company||':'||party, 0)); END IF;
  paper := north_star_internal.pay_paper(shape, company, record, locking);
  IF paper IS NULL OR (locking AND (paper->>'party')::uuid IS DISTINCT FROM party) THEN
    RETURN jsonb_build_object('refused', 'pay.changed'); END IF;
  SELECT * INTO up FROM north_star_internal.pay_taken_up(company, entity, record);
  -- Whether the books hold the paper has to be as the books of the company are now.
  SELECT d.entry_id IS NOT NULL INTO booked FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id, d.reason_code) = (t, e, company, entity, record, 'openItem.issue');
  RETURN paper || jsonb_build_object('asked', up.asked, 'came', up.came, 'cameAt', up.came_at,
    'free', greatest((paper->>'left')::bigint - up.asked - up.came, 0),
    'connections', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.connection_id, 'connector', c.connector_id, 'account', c.account_ref)
        ORDER BY c.created_at, c.connection_id), '[]') FROM platform.connections c
      WHERE (c.tenant_id, c.environment_id, c.company_id, c.status) = (t, e, company, 'active') AND c.payments_end_by IS NULL
        AND paper->>'currency' = ANY (c.takes_payments_in)),
    'refused', CASE WHEN north_star_internal.ledger_company_live(company, locking) IS NULL THEN 'pay.unavailable'
      WHEN NOT (paper->>'open')::boolean THEN 'pay.notOpen'
      WHEN (paper->>'left') IS NULL OR booked IS DISTINCT FROM (SELECT b.books_start IS NOT NULL FROM platform.ledger_companies b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company)) THEN 'pay.books' END); END $$;

CREATE FUNCTION platform.pay_link_review(company uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.pay_may_ask(company, entity) THEN RETURN NULL; END IF;
  RETURN north_star_internal.pay_stand(company, entity, record, false); END $$;

CREATE FUNCTION platform.pay_link_open(company uuid, entity text, record uuid, expected_revision bigint, connection uuid, amount bigint,
  until timestamptz, request_key uuid, admitted_pointer uuid, admitted_release uuid, admitted_fence bigint) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); k platform.pay_links; stand jsonb; made uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF p IS NULL OR NOT north_star_internal.pay_may_ask(company, entity) THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('pay-link/'||t||'/'||e||'/'||company||'/'||request_key, 0));
  SELECT * INTO k FROM platform.pay_links x WHERE (x.tenant_id, x.environment_id, x.company_id, x.client_key) = (t, e, company, request_key);
  IF FOUND THEN
    IF (k.asked_by, k.entity_id, k.record_id, k.connection_id, k.amount) IS DISTINCT FROM (p, entity, record, connection, amount) THEN
      RAISE EXCEPTION 'pay.requestConflict'; END IF;
    RETURN k.link_id; END IF;
  IF NOT platform.hold_business_write_fence(admitted_pointer, admitted_release, admitted_fence) THEN RAISE EXCEPTION 'MODULE_WRITE_RELEASE_MOVED'; END IF;
  PERFORM platform.lock_current_policy_epoch(t, e);
  stand := north_star_internal.pay_stand(company, entity, record, true);
  IF stand->>'refused' IS NOT NULL THEN RAISE EXCEPTION '%', stand->>'refused'; END IF;
  IF (stand->>'revision')::bigint IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'pay.changed'; END IF;
  -- The connection is held, so it cannot begin to end while a link of it is made.
  PERFORM FROM platform.connections c WHERE (c.tenant_id, c.environment_id, c.company_id, c.connection_id, c.status)
      = (t, e, company, connection, 'active') AND c.payments_end_by IS NULL AND stand->>'currency' = ANY (c.takes_payments_in) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'pay.connection'; END IF;
  IF amount IS NULL OR amount < 1 OR amount > (stand->>'free')::bigint THEN
    RAISE EXCEPTION 'pay.more: % % %', stand->>'free', stand->>'asked', stand->>'came'; END IF;
  IF until IS NULL OR until <= clock_timestamp() + interval '10 minutes' OR until > clock_timestamp() + interval '366 days' THEN
    RAISE EXCEPTION 'pay.until'; END IF;
  INSERT INTO platform.pay_links (tenant_id, environment_id, company_id, connection_id, entity_id, record_id, party_id, paper, currency, amount,
      open_until, client_key, asked_by)
    VALUES (t, e, company, connection, entity, record, (stand->>'party')::uuid, stand->>'number', stand->>'currency', amount,
      date_trunc('second', until), request_key, p) RETURNING link_id INTO made;
  RETURN made; END $$;

-- One that no worker ever took to the service is closed at once; any other waits for its word.
CREATE FUNCTION north_star_internal.pay_link_stop(link uuid, why text, who uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE k platform.pay_links; BEGIN
  SELECT * INTO STRICT k FROM platform.pay_links x WHERE x.link_id = link FOR UPDATE;
  IF k.state NOT IN ('waiting','open') OR k.end_why IS NOT NULL THEN RETURN k.state; END IF;
  UPDATE platform.pay_links x SET end_why = why, end_by = who, end_at = clock_timestamp(),
      state = CASE WHEN k.state = 'waiting' AND k.tries = 0 THEN 'closed' ELSE k.state END,
      settled_at = CASE WHEN k.state = 'waiting' AND k.tries = 0 THEN clock_timestamp() END,
      next_at = CASE WHEN k.state = 'waiting' AND k.tries = 0 THEN NULL ELSE clock_timestamp() END
    WHERE x.link_id = link RETURNING * INTO k;
  RETURN k.state; END $$;

CREATE FUNCTION platform.pay_link_end(company uuid, link uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE k platform.pay_links; BEGIN
  SELECT * INTO k FROM platform.pay_links x WHERE (x.tenant_id, x.environment_id, x.company_id, x.link_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, link);
  IF NOT FOUND OR NOT north_star_internal.pay_may_ask(company, k.entity_id) THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
  RETURN north_star_internal.pay_link_stop(link, 'person', north_star_internal.address_principal()); END $$;

-- Whether a person still may ask here; whoever looks need not be that person.
CREATE FUNCTION north_star_internal.pay_person_may(company uuid, person uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
      WHERE (m.tenant_id, m.environment_id, m.principal_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), person)
        AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)
        AND (g.permission_id, g.resource_id) = ('northstar.runtime:permission.payment_ask', 'northstar.runtime:connector.payments'))
$$;

-- What a form with this key did already, for the person who sent it.
CREATE FUNCTION platform.pay_link_did(company uuid, request_key uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.pay_links k WHERE (k.tenant_id, k.environment_id, k.company_id, k.client_key, k.asked_by)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, request_key, north_star_internal.address_principal()))
$$;
-- One link, for whoever may ask on that paper; null for anybody else.
CREATE FUNCTION platform.pay_link_told(company uuid, link uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE k platform.pay_links; BEGIN
  SELECT * INTO k FROM platform.pay_links x WHERE (x.tenant_id, x.environment_id, x.company_id, x.link_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, link);
  IF NOT FOUND OR NOT north_star_internal.pay_may_ask(company, k.entity_id) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('paper', k.paper, 'amount', k.amount::text, 'currency', k.currency, 'state', k.state, 'ending', k.end_why IS NOT NULL,
    'places', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = k.currency)); END $$;

-- The company's own day of an instant, where there is one.
CREATE FUNCTION north_star_internal.pay_day(company uuid, instant timestamptz) RETURNS date
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF instant IS NULL THEN RETURN NULL; END IF;
  RETURN north_star_internal.ledger_business_day(company, instant); END $$;

-- These papers of one type as they stand now, read at once and without a lock.
CREATE FUNCTION north_star_internal.pay_papers_now(shape jsonb, company uuid, records uuid[])
RETURNS TABLE (record uuid, is_open boolean, remains bigint, party uuid, currency text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF shape IS NULL THEN RETURN; END IF;
  RETURN QUERY EXECUTE format('SELECT r.record_id, $5 ? r.%I::text, trunc(r.%I::numeric * 10::numeric ^ c.minor_unit)::bigint, r.%I::uuid, c.currency_code
      FROM north_star_module.%I r JOIN platform.ledger_currencies c ON c.currency_code = r.%I::text
      WHERE (r.tenant_id, r.environment_id, r.%I) = ($1,$2,$3) AND r.record_id = ANY ($4) AND r.archived_at IS NULL',
    shape->>'state', shape->>'left', shape->>'party', shape->>'table', shape->>'currency', shape->>'company')
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, records, shape->'open'; END $$;

-- Why a payment that came does not simply fit its paper; null where it does.
CREATE FUNCTION north_star_internal.pay_why(differs text, link uuid, others bigint, amount bigint, currency text, wanted bigint, wanted_in text,
  paper_open boolean, remains bigint) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN $1 IS NOT NULL THEN $1 WHEN $2 IS NULL THEN 'unknown' WHEN $3 > 0 THEN 'twice' WHEN ($4, $5) IS DISTINCT FROM ($6, $7) THEN 'amount'
    WHEN NOT $8 THEN 'notOpen' WHEN $9 < $4 THEN 'less' END $$;

-- The list: every link nobody paid on yet, and every payment that was heard of. `why` says what
-- a person has to look at; empty where it fits its paper. A person reads their papers alone:
-- the reader joins each paper as its own list does.
CREATE FUNCTION north_star_internal.pay_source_payments(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, link text, entity text, record uuid, paper text, amount numeric, fee numeric, currency text, stands text, why text,
  asked_at timestamptz, open_until timestamptz, paid_at timestamptz, page text, waits_for text, service text, paid_out_at timestamptz, went_back numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence))
     OR NOT north_star_internal.pay_may_ask(company, NULL) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'pay.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN
    row_id := 'may'; RETURN NEXT; RETURN; END IF;
  RETURN QUERY
    WITH conns AS MATERIALIZED (SELECT v.connection_id, v.account_ref, v.created_by, north_star_internal.pay_at(v) AS at_service,
          v.status IN ('active','paused') AS live, north_star_internal.pay_stood_elsewhere(v) AS elsewhere FROM platform.connections v
        WHERE (v.tenant_id, v.environment_id, v.company_id) = (t, e, $1) AND v.takes_payments_in IS NOT NULL AND v.status <> 'draft'),
      came AS MATERIALIZED (SELECT p.*, k.entity_id, k.record_id, k.paper AS called, k.party_id, k.amount AS wanted, k.currency AS wanted_in, k.asked_at, k.asked_by,
          -- Every other one on the link that is booked or came, whenever it was paid.
          count(*) FILTER (WHERE p.trial IS NOT TRUE AND p.gone IS DISTINCT FROM p.amount) OVER (PARTITION BY p.link_id)
            - (p.trial IS NOT TRUE AND p.gone IS DISTINCT FROM p.amount)::integer AS others, v.account_ref, v.created_by
        FROM platform.pay_payments p JOIN conns v ON v.connection_id = p.connection_id LEFT JOIN platform.pay_links k ON k.link_id = p.link_id
        -- Where the account stood elsewhere before, nothing is told until the service said when it was paid.
        WHERE (p.tenant_id, p.environment_id, p.company_id) = (t, e, $1) AND p.state <> 'none' AND NOT (p.state = 'heard' AND p.link_id IS NULL AND v.elsewhere)),
      now AS MATERIALIZED (SELECT x.entity_id, o.* FROM (SELECT z.entity_id, array_agg(DISTINCT z.record_id) AS records FROM came z WHERE z.link_id IS NOT NULL GROUP BY 1) x
        CROSS JOIN LATERAL north_star_internal.pay_papers_now(north_star_internal.pay_shape($2, x.entity_id), $1, x.records) o),
      paid_out AS MATERIALIZED (SELECT DISTINCT ON (r.at_service, r.reference) r.at_service, r.reference, r.fee, o.sent_at FROM platform.pay_payout_parts r
        JOIN platform.pay_payouts o USING (payout_id) WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, $1) AND r.kind = 'payment'
        ORDER BY r.at_service, r.reference, o.sent_at),
      person AS MATERIALIZED (SELECT x.asked_by, north_star_internal.pay_person_may($1, x.asked_by) AS may FROM (SELECT DISTINCT z.asked_by FROM came z WHERE z.asked_by IS NOT NULL) x)
    SELECT z.payment_id::text, z.link_id::text, z.entity_id, z.record_id, z.called, round(coalesce(z.amount, z.said_amount, z.wanted) / 10::numeric ^ u.minor_unit, u.minor_unit),
        round(coalesce(z.fee, o2.fee) / 10::numeric ^ u.minor_unit, u.minor_unit), coalesce(z.currency, z.said_currency, z.wanted_in),
        CASE WHEN z.trial THEN 'trial' WHEN z.state = 'heard' THEN 'heard' WHEN z.booked_record IS NOT NULL THEN CASE WHEN z.returned > z.gone THEN 'cameBack' ELSE 'booked' END WHEN z.gone = z.amount THEN 'back' ELSE 'waits' END,
        CASE WHEN z.trial OR z.state = 'heard' OR z.gone = z.amount THEN NULL WHEN z.booked_record IS NULL AND z.returned > z.gone AND z.differs IS NULL THEN 'returned' WHEN z.booked_record IS NOT NULL THEN nullif(z.differs, 'messages')
          ELSE north_star_internal.pay_why(z.differs, z.link_id, z.others, z.amount, z.currency, z.wanted, z.wanted_in,
            o.is_open IS TRUE AND o.party IS NOT DISTINCT FROM z.party_id, o.remains) END,
        z.asked_at, NULL::timestamptz, z.paid_at, NULL::text, a.display_name, z.account_ref, o2.sent_at,
        CASE WHEN z.returned > 0 THEN round(z.returned / 10::numeric ^ u.minor_unit, u.minor_unit) END
      FROM came z
      LEFT JOIN now o ON (o.entity_id, o.record) = (z.entity_id, z.record_id)
      LEFT JOIN person w ON w.asked_by = z.asked_by
      LEFT JOIN platform.staff_accounts a ON (a.tenant_id, a.environment_id, a.principal_id) = (t, e, CASE WHEN w.may THEN z.asked_by ELSE z.created_by END)
      LEFT JOIN platform.ledger_currencies u ON u.currency_code = coalesce(z.currency, z.said_currency, z.wanted_in)
      LEFT JOIN paid_out o2 ON z.about = 'payment' AND (o2.at_service, o2.reference) = (z.at_service, z.reference)
    UNION ALL
    -- Open to the end of a day: said as that day.
    SELECT k.link_id::text, k.link_id::text, k.entity_id, k.record_id, k.paper, round(k.amount / 10::numeric ^ u.minor_unit, u.minor_unit), NULL::numeric, k.currency,
        CASE WHEN k.state = 'closed' THEN 'closed' WHEN l.at_service IS NULL THEN 'left' WHEN k.end_why IS NOT NULL THEN 'closing'
          WHEN k.state = 'waiting' THEN 'preparing' ELSE 'open' END,
        CASE WHEN k.trouble IS NOT NULL AND k.state <> 'closed' THEN k.trouble WHEN k.trouble = 'refused' THEN 'refused' ELSE k.end_why END,
        k.asked_at, k.open_until - interval '1 second', NULL::timestamptz,
        CASE WHEN k.state = 'open' AND k.end_why IS NULL AND l.at_service IS NOT NULL THEN k.page END, NULL::text, c.account_ref, NULL::timestamptz, NULL::numeric
      FROM platform.pay_links k JOIN conns c ON c.connection_id = k.connection_id
      LEFT JOIN conns l ON l.live AND l.at_service = k.at_service
      JOIN platform.ledger_currencies u ON u.currency_code = k.currency
      WHERE (k.tenant_id, k.environment_id, k.company_id) = (t, e, $1)
        AND NOT EXISTS (SELECT FROM platform.pay_payments p WHERE p.link_id = k.link_id AND p.state <> 'none'); END $$;

-- The payouts, each with what its parts come to. `why` says what a person has to look at; the
-- first thing that keeps it from the bank. `stuck`: of one that waits for good, what its payments and
-- returns stand with in the money that waits for the bank, and `apart` the same in every other currency.
-- `to_book`: a payment in it is not booked yet, or a return not taken back; `to_hear`: the service has
-- still to confirm one. While either is so, `stuck` and `apart` are not the whole and are not told.
-- Of one with money of the time before this company had the account: what arrives, the day and the
-- reference are told, for the line of the bank; nothing of the single payments, fees and returns.
CREATE FUNCTION north_star_internal.pay_source_payouts(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, reference text, net numeric, payments numeric, returned numeric, fees numeric, charges numeric, many bigint, currency text,
  stands text, why text, sent_at timestamptz, service text, stuck numeric, apart text, to_book boolean, to_hear boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence))
     OR NOT north_star_internal.pay_may_ask(company, NULL) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'pay.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN
    row_id := 'may'; RETURN NEXT; RETURN; END IF;
  RETURN QUERY
    WITH conns AS MATERIALIZED (SELECT v.connection_id, v.account_ref, north_star_internal.pay_stood_elsewhere(v) AS elsewhere,
          -- Also where a later connection of this company was made after another one had the account.
          bool_or(north_star_internal.pay_stood_elsewhere(v)) OVER (PARTITION BY north_star_internal.pay_at(v)) AS since FROM platform.connections v
        WHERE (v.tenant_id, v.environment_id, v.company_id) = (t, e, $1) AND v.takes_payments_in IS NOT NULL AND v.status <> 'draft'),
      parts AS MATERIALIZED (SELECT r.payout_id, coalesce(sum(r.gross) FILTER (WHERE r.kind = 'payment'), 0) AS payments,
          coalesce(sum(r.gross) FILTER (WHERE r.kind = 'return'), 0) AS returned, sum(r.fee) AS fees,
          coalesce(sum(r.gross) FILTER (WHERE r.kind = 'charge'), 0) AS charges, count(*) FILTER (WHERE r.kind = 'payment') AS many
        FROM platform.pay_payout_parts r
        WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, $1) GROUP BY 1),
      brought AS MATERIALIZED (SELECT d.payout_id, d.total <> 0 AND coalesce(m.matched, 0) = 0 AS alone, d.total = 0 AS nothing FROM platform.bank_deposits d
        LEFT JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id, l.account_id) = (d.tenant_id, d.environment_id, d.entry_id, d.bank_account_id)
        LEFT JOIN platform.bank_entry_totals m ON (m.tenant_id, m.environment_id, m.entry_id, m.entry_line) = (l.tenant_id, l.environment_id, l.entry_id, l.line_number)
        WHERE (d.tenant_id, d.environment_id, d.company_id, d.state) = (t, e, $1, 'posted') AND d.payout_id IS NOT NULL),
      -- As `pay_payout_before` has it, asked once for all of them.
      old AS MATERIALIZED (SELECT DISTINCT r.payout_id FROM platform.pay_payments y JOIN platform.pay_payout_parts r
          ON (r.tenant_id, r.environment_id, r.company_id, r.at_service) = (y.tenant_id, y.environment_id, y.company_id, y.at_service)
            AND y.reference = CASE r.kind WHEN 'payment' THEN r.reference ELSE r.of_payment END
        WHERE (y.tenant_id, y.environment_id, y.company_id, y.about, y.differs) = (t, e, $1, 'payment', 'before')),
      lines AS MATERIALIZED (SELECT q.* FROM north_star_internal.pay_payout_lines($1, ARRAY(SELECT o.payout_id FROM platform.pay_payouts o WHERE (o.tenant_id, o.environment_id, o.company_id, o.state) = (t, e, $1, 'sent')
            AND NOT o.trial AND o.payout_id NOT IN (SELECT b.payout_id FROM brought b))) q),
      stand AS MATERIALIZED (SELECT x.payout, x.currency, round(x.amount / 10::numeric ^ v.minor_unit, v.minor_unit) AS amount
        FROM (SELECT q.payout, q.currency, sum(q.amount) AS amount FROM lines q WHERE q.why IS NULL OR q.why = 'another' GROUP BY 1, 2) x
        JOIN platform.ledger_currencies v ON v.currency_code = x.currency WHERE x.amount <> 0),
      open AS MATERIALIZED (SELECT w.payout, min(w.why) AS why, bool_or(w.uneven) AS uneven, bool_or(w.to_book) AS to_book, bool_or(w.to_hear) AS to_hear
        FROM (SELECT q.payout, min(q.why) AS why, sum(q.amount) IS DISTINCT FROM q.gross AS uneven,
            coalesce(bool_or(q.why IN ('notBooked','notTakenBack')), false) AS to_book, coalesce(bool_or(q.why = 'unsaid'), false) AS to_hear
          FROM lines q GROUP BY q.payout, q.part, q.gross) w GROUP BY 1)
    SELECT o.payout_id::text, o.reference, round(o.net / u.one, u.minor_unit), CASE WHEN f.told THEN round(p.payments / u.one, u.minor_unit) END,
        CASE WHEN f.told THEN round(p.returned / u.one, u.minor_unit) END, CASE WHEN f.told THEN round(p.fees / u.one, u.minor_unit) END,
        CASE WHEN f.told THEN round(p.charges / u.one, u.minor_unit) END, CASE WHEN f.told THEN p.many END, o.currency,
        CASE WHEN o.trial THEN 'trial' WHEN b.payout_id IS NOT NULL THEN 'brought' WHEN o.state = 'sent' THEN 'waits' ELSE o.state END,
        CASE WHEN o.trial THEN NULL WHEN o.state <> 'sent' THEN o.trouble WHEN f.before THEN 'before' WHEN NOT f.told THEN 'unsaid' WHEN o.differs IS NOT NULL THEN o.differs
          WHEN b.alone THEN 'notMatched' WHEN b.nothing AND o.net <> 0 THEN 'costsAlone' WHEN w.why IS NOT NULL THEN w.why WHEN w.uneven THEN 'another'
          WHEN b.payout_id IS NULL AND w.payout IS NULL THEN 'onlyCosts' END,
        o.sent_at, c.account_ref,
        CASE WHEN g.stuck AND NOT coalesce(w.to_book OR w.to_hear, false) THEN coalesce((SELECT s.amount FROM stand s WHERE (s.payout, s.currency) = (o.payout_id, o.currency)), round(0::numeric, u.minor_unit)) END,
        CASE WHEN g.stuck AND NOT coalesce(w.to_book OR w.to_hear, false) THEN (SELECT string_agg(CASE WHEN s.amount < 0 THEN '-' ELSE '' END || to_char(trunc(abs(s.amount)), 'FM999,999,999,990') || coalesce(substring(s.amount::text from '[.][0-9]+$'), '') || ' ' || s.currency, ' and ' ORDER BY s.currency)
          FROM stand s WHERE s.payout = o.payout_id AND s.currency <> o.currency) END,
        g.stuck AND coalesce(w.to_book, false), g.stuck AND coalesce(w.to_hear, false)
      FROM platform.pay_payouts o JOIN conns c ON c.connection_id = o.connection_id
      CROSS JOIN LATERAL (SELECT coalesce(o.differs = 'before', false) OR o.payout_id IN (SELECT x.payout_id FROM old x) AS before) z
      -- Until the service said of every payment in it when it was paid, nothing of them is told either.
      CROSS JOIN LATERAL (SELECT z.before, NOT z.before AND NOT (c.since AND EXISTS (SELECT FROM platform.pay_payout_parts r JOIN platform.pay_payments y
          ON (y.tenant_id, y.environment_id, y.company_id, y.at_service, y.about, y.state) = (r.tenant_id, r.environment_id, r.company_id, r.at_service, 'payment', 'heard')
            AND y.reference = CASE r.kind WHEN 'payment' THEN r.reference ELSE r.of_payment END WHERE r.payout_id = o.payout_id)) AS told) f
      LEFT JOIN parts p ON p.payout_id = o.payout_id LEFT JOIN brought b ON b.payout_id = o.payout_id LEFT JOIN open w ON w.payout = o.payout_id
      -- It waits for good, and a person books it.
      CROSS JOIN LATERAL (SELECT coalesce(o.state = 'sent' AND NOT o.trial AND b.payout_id IS NULL AND (f.before OR (f.told AND (o.differs IS NOT NULL OR w.why = 'another' OR (w.why IS NULL AND w.uneven)))), false) AS stuck) g
      LEFT JOIN (SELECT k.currency_code, k.minor_unit::integer AS minor_unit, 10::numeric ^ k.minor_unit AS one FROM platform.ledger_currencies k) u ON u.currency_code = o.currency
      WHERE (o.tenant_id, o.environment_id, o.company_id) = (t, e, $1) AND o.state <> 'none' AND NOT (o.state = 'heard' AND c.elsewhere); END $$;

-- Beside each paper of a type, for whoever reads that paper: where it can be paid now, and what
-- came and waits to be booked.
CREATE FUNCTION north_star_internal.pay_source_papers(company uuid, entity text)
RETURNS TABLE (record uuid, page text, open_until timestamptz, came numeric, currency text, came_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT k.record_id, (array_agg(k.page ORDER BY k.asked_at DESC, k.link_id) FILTER (WHERE k.live))[1],
      (array_agg(k.open_until ORDER BY k.asked_at DESC, k.link_id) FILTER (WHERE k.live))[1] - interval '1 second',
      round(sum(p.came) / 10::numeric ^ min(u.minor_unit), min(u.minor_unit)), min(k.currency), north_star_internal.pay_day($1, min(p.came_at))
    FROM (SELECT x.*, x.state = 'open' AND x.end_why IS NULL AND EXISTS (SELECT FROM platform.connections c
          WHERE c.connection_id = north_star_internal.pay_connection_now(x.company_id, x.at_service) AND c.status <> 'revoked') AS live FROM platform.pay_links x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.entity_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2)) k
    JOIN platform.ledger_currencies u ON u.currency_code = k.currency
    LEFT JOIN LATERAL (SELECT sum(coalesce(y.amount - y.gone, y.said_amount, k.amount)) AS came, min(coalesce(y.paid_at, y.heard_at)) AS came_at
      FROM platform.pay_payments y WHERE y.link_id = k.link_id AND y.state <> 'none' AND y.trial IS NOT TRUE AND y.booked_record IS NULL AND y.gone IS DISTINCT FROM y.amount) p ON true
    GROUP BY k.record_id
$$;

-- The last link is closed: the connection ends and its keys go, as whoever asked for it.
-- What a connection still has to hear of the money it took: a payment that is in no payout yet;
-- a return that is in none (below zero); and what a payout names and the service has not
-- confirmed by itself. What went back whole before any payout is nothing any more.
CREATE FUNCTION north_star_internal.pay_still_out(connection uuid) RETURNS TABLE (payment uuid, reference text, amount bigint, currency text, unsaid boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  -- Of the account in this company, whichever connection of it heard of the money.
  WITH mine AS MATERIALIZED (SELECT y.* FROM platform.connections c JOIN platform.pay_payments y ON (y.tenant_id, y.environment_id, y.company_id, y.at_service)
      = (c.tenant_id, c.environment_id, c.company_id, north_star_internal.pay_at(c)) WHERE c.connection_id = $1),
    parts AS MATERIALIZED (SELECT r.* FROM platform.connections c JOIN platform.pay_payout_parts r ON (r.tenant_id, r.environment_id, r.company_id, r.at_service)
      = (c.tenant_id, c.environment_id, c.company_id, north_star_internal.pay_at(c)) WHERE c.connection_id = $1)
  SELECT y.payment_id, y.reference, y.amount - y.returned, y.currency, false FROM mine y
    WHERE y.state = 'confirmed' AND NOT y.trial AND y.differs IS DISTINCT FROM 'account' AND y.returned < y.amount
      AND NOT EXISTS (SELECT FROM parts r WHERE r.reference = y.reference AND r.kind = 'payment')
  UNION ALL
  SELECT y.payment_id, y.reference, -(q.one->>'amount')::bigint, y.currency, false FROM mine y CROSS JOIN LATERAL jsonb_array_elements(y.returns) q(one)
    WHERE y.state = 'confirmed' AND NOT y.trial AND y.returns <> '[]'
      AND EXISTS (SELECT FROM parts r WHERE r.reference = y.reference AND r.kind = 'payment')
      AND NOT EXISTS (SELECT FROM parts r WHERE (r.kind, r.reference) = ('return', q.one->>'reference'))
  UNION ALL
  -- On its way, on a page of ours, whether that page is closed or paid by now.
  SELECT y.payment_id, y.reference, NULL, NULL, true FROM mine y WHERE y.state = 'heard' AND y.link_id IS NOT NULL
  UNION ALL
  SELECT y.payment_id, y.reference, NULL, NULL, true FROM parts r JOIN platform.pay_payouts o ON o.payout_id = r.payout_id AND NOT o.trial AND o.differs IS DISTINCT FROM 'account'
      JOIN mine y ON (y.about, y.reference) = ('payment', CASE r.kind WHEN 'payment' THEN r.reference ELSE r.of_payment END)
    WHERE (y.state = 'heard' AND y.link_id IS NULL) OR (r.kind = 'return' AND y.state = 'confirmed' AND y.next_at IS NOT NULL
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(y.returns) q(one) WHERE q.one->>'reference' = r.reference)) $$;
CREATE FUNCTION north_star_internal.pay_connection_finish(c platform.connections) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF c.payments_end_by IS NULL OR c.status = 'revoked' OR (c.status <> 'draft' AND current_setting('north_star.pay_ends_knowingly', true) IS DISTINCT FROM c.connection_id::text
     AND (north_star_internal.pay_pages_open(c)
       OR EXISTS (SELECT FROM north_star_internal.pay_still_out(c.connection_id)))) THEN RETURN false; END IF;
  UPDATE platform.connections x SET status = 'revoked', revision = x.revision + 1 WHERE x.connection_id = c.connection_id;
  INSERT INTO platform.connections_history (tenant_id, environment_id, company_id, connection_id, revision, status, principal_id)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, c.revision + 1, 'revoked', c.payments_end_by);
  UPDATE platform.connection_secret_slots s SET retired_at = clock_timestamp()
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.connection_id) = (c.tenant_id, c.environment_id, c.company_id, c.connection_id)
      AND s.retired_at IS NULL;
  RETURN true; END $$;

-- What the owner reads before going on knowingly, and after it: the pages that may still take
-- money there, and the payments that stay in what waits for the bank, with how much.
CREATE FUNCTION platform.pay_connection_end_review(company uuid, connection uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE c platform.connections; BEGIN
  PERFORM north_star_internal.connection_guard(company, 'manage');
  SELECT * INTO c FROM platform.connections x WHERE (x.tenant_id, x.environment_id, x.company_id, x.connection_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, connection) AND x.takes_payments_in IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
  RETURN jsonb_build_object('stands', CASE WHEN c.status = 'revoked' THEN 'ended' WHEN c.payments_end_by IS NOT NULL THEN 'closing' ELSE c.status END, 'revision', c.revision,
    'pages', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', q.currency, 'count', q.many, 'amount', q.amount::text) ORDER BY q.currency), '[]')
      FROM (SELECT k.currency, count(*) AS many, sum(k.amount) AS amount FROM platform.pay_links k WHERE (k.tenant_id, k.environment_id, k.company_id, k.at_service)
        = (c.tenant_id, c.environment_id, c.company_id, north_star_internal.pay_at(c)) AND k.state IN ('waiting','open') GROUP BY 1) q),
    'stays', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', q.currency, 'count', q.many, 'amount', q.amount::text) ORDER BY q.currency), '[]')
      FROM (SELECT w.currency, count(*) AS many, sum(w.amount) AS amount FROM north_star_internal.pay_still_out(c.connection_id) w WHERE NOT w.unsaid GROUP BY 1) q),
    'after', 'Once it is ended nobody here hears of money that goes back to a payer later, after a dispute for instance: look at the service, and take it back in the books by hand.',
    -- The oldest two hundred, by name for whoever may ask for payments on such papers; the sums above count all of them.
    'payments', (SELECT coalesce(jsonb_agg(q.one ORDER BY q.paid_at, q.payment), '[]') FROM (SELECT w.payment, y.paid_at, CASE WHEN north_star_internal.pay_may_ask(company, k.entity_id)
            THEN jsonb_build_object('reference', w.reference, 'paper', k.paper) ELSE '{}' END || jsonb_build_object('amount', w.amount::text, 'currency', w.currency, 'paidOn', north_star_internal.pay_day(company, y.paid_at), 'booked', y.booked_record IS NOT NULL) AS one
        FROM north_star_internal.pay_still_out(c.connection_id) w JOIN platform.pay_payments y ON y.payment_id = w.payment LEFT JOIN platform.pay_links k ON k.link_id = y.link_id
        WHERE NOT w.unsaid ORDER BY y.paid_at, w.payment LIMIT 200) q)); END $$;

-- 'ended', or 'closing' while pages of it have to be closed first, or a payout of money it took
-- is still to come. From here on it opens no page, and only its payouts are asked for.
-- `knowingly`: the owner read what may stay open there and what stays here, and goes on.
CREATE FUNCTION platform.pay_connection_end(company uuid, connection uuid, expected_revision bigint, knowingly boolean) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE c platform.connections; link uuid; BEGIN
  PERFORM north_star_internal.connection_guard(company, 'manage');
  c := north_star_internal.connection_row(company, connection, false);
  IF c.takes_payments_in IS NULL OR c.status = 'revoked' THEN RAISE EXCEPTION 'connection.notActive'; END IF;
  IF c.revision <> expected_revision THEN RAISE EXCEPTION 'connection.staleRevision' USING ERRCODE = '40001'; END IF;
  UPDATE platform.connections x SET payments_end_by = north_star_internal.address_principal()
    WHERE x.connection_id = connection RETURNING * INTO c;
  -- A draft has no page: those of an earlier connection of the account stay as they are.
  FOR link IN SELECT k.link_id FROM platform.pay_links k WHERE c.status <> 'draft' AND (k.tenant_id, k.environment_id, k.company_id, k.at_service)
      = (c.tenant_id, c.environment_id, company, north_star_internal.pay_at(c)) AND k.state IN ('waiting','open') ORDER BY k.link_id LOOP
    PERFORM north_star_internal.pay_link_stop(link, 'connection', c.payments_end_by); END LOOP;
  IF knowingly THEN PERFORM set_config('north_star.pay_ends_knowingly', connection::text, true); END IF;
  RETURN CASE WHEN north_star_internal.pay_connection_finish(c) THEN 'ended' ELSE 'closing' END; END $$;

-- The digits after the point of every currency the books know, for whoever reads an amount.
CREATE FUNCTION north_star_internal.pay_places() RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT jsonb_object_agg(currency_code, minor_unit) FROM platform.ledger_currencies $$;

-- ---------------------------------------------------------------------------
-- What came is booked by a person, by the acts that make, issue and use any payment. Here
-- stands only what may be booked, and afterwards whether it is what the service confirmed.
-- ---------------------------------------------------------------------------
-- The first day the books of the company still take, from the day it was paid on.
CREATE FUNCTION north_star_internal.pay_book_day(company uuid, paid timestamptz) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT greatest(north_star_internal.pay_day($1, $2), (SELECT c.closed_through + 1 FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)))
$$;
-- One payment and its paper as both stand now. Null for who may not.
CREATE FUNCTION north_star_internal.pay_book_stand(company uuid, payment uuid, locking boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  y platform.pay_payments; k platform.pay_links; c platform.connections; released uuid; paper jsonb; others bigint; BEGIN
  IF locking THEN
    SELECT * INTO y FROM platform.pay_payments x WHERE (x.tenant_id, x.environment_id, x.company_id, x.payment_id) = (t, e, company, payment) FOR UPDATE;
  ELSE
    SELECT * INTO y FROM platform.pay_payments x WHERE (x.tenant_id, x.environment_id, x.company_id, x.payment_id) = (t, e, company, payment); END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO k FROM platform.pay_links x WHERE x.link_id = y.link_id;
  IF NOT north_star_internal.pay_may_ask(company, k.entity_id) THEN RETURN NULL; END IF;
  SELECT * INTO STRICT c FROM platform.connections x WHERE x.connection_id = y.connection_id;
  IF k.link_id IS NOT NULL THEN
    SELECT p.release_id INTO STRICT released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
    paper := north_star_internal.pay_paper(north_star_internal.pay_shape(released, k.entity_id), company, k.record_id, false);
    SELECT count(*) INTO others FROM platform.pay_payments x WHERE x.link_id = y.link_id AND x.payment_id <> y.payment_id AND x.state <> 'none' AND x.trial IS NOT TRUE AND x.gone IS DISTINCT FROM x.amount; END IF;
  RETURN jsonb_build_object('refused', CASE WHEN north_star_internal.ledger_company_live(company, false) IS NULL THEN 'pay.unavailable'
        WHEN y.booked_record IS NOT NULL THEN 'pay.bookedAlready' WHEN y.state <> 'confirmed' THEN 'pay.notConfirmed'
        WHEN y.trial THEN 'pay.trial' WHEN y.differs = 'account' THEN 'pay.otherAccount' WHEN y.gone = y.amount THEN 'pay.wentBack' END,
    'amount', (y.amount - y.gone)::text, 'back', (y.returned - y.gone)::text, 'currency', y.currency, 'places', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = y.currency),
    'paidOn', north_star_internal.pay_day(company, y.paid_at), 'day', north_star_internal.pay_book_day(company, y.paid_at),
    'reference', y.reference, 'account', c.account_ref,
    'why', north_star_internal.pay_why(y.differs, k.link_id, others, y.amount, y.currency, k.amount, k.currency,
      coalesce((paper->>'open')::boolean, false) AND paper->>'party' IS NOT DISTINCT FROM k.party_id::text, (paper->>'left')::bigint),
    'entity', k.entity_id, 'record', k.record_id, 'revision', (paper->>'revision')::bigint, 'party', coalesce(paper->>'party', k.party_id::text), 'number', coalesce(paper->>'number', k.paper),
    -- What of it can still be used on its paper: nothing of another currency.
    'left', CASE WHEN (paper->>'open')::boolean AND paper->>'currency' = y.currency THEN paper->>'left' ELSE '0' END); END $$;
CREATE FUNCTION platform.pay_book_review(company uuid, payment uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.pay_book_stand($1, $2, false) $$;
-- What fits its paper whole and needs no answer: these can be booked together.
CREATE FUNCTION platform.pay_book_fitting(company uuid) RETURNS TABLE (payment uuid, told jsonb)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT y.payment_id, w.told FROM platform.pay_payments y
    CROSS JOIN LATERAL (SELECT north_star_internal.pay_book_stand($1, y.payment_id, false) AS told) w
    WHERE (y.tenant_id, y.environment_id, y.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND y.state = 'confirmed' AND y.booked_record IS NULL AND NOT y.trial AND y.differs IS NULL AND y.link_id IS NOT NULL
      AND w.told->>'refused' IS NULL AND w.told->>'why' IS NULL AND w.told IS NOT NULL ORDER BY y.paid_at, y.payment_id LIMIT 200 $$;

-- The locks of a press, in the one order: first the payments that came; and, once the caller
-- holds the customers and the papers, the company (as bank_match_hold does).
CREATE FUNCTION platform.pay_book_hold(company uuid, payments uuid[], books boolean) RETURNS SETOF jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); one uuid; master text; stand jsonb; BEGIN
  IF books THEN
    IF NOT north_star_internal.pay_may_ask(company, NULL) THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
    SELECT v->>'physicalTableName' INTO STRICT master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v WHERE v ? 'legalEntityMaster';
    EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) FOR NO KEY UPDATE) c', master)
      USING t, e, company;
    IF north_star_internal.ledger_company_live(company, false) IS NULL THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
    RETURN; END IF;
  FOR one IN SELECT DISTINCT q FROM unnest(payments) q ORDER BY 1 LOOP
    stand := north_star_internal.pay_book_stand(company, one, true);
    IF stand IS NULL THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
    RETURN NEXT stand || jsonb_build_object('payment', one); END LOOP; END $$;

-- One payment of the books against what the service confirmed: made in this very press, of this
-- amount, currency, day and one of these customers, waiting to be brought to the bank, and used
-- on none but these papers. Nothing the caller says is believed.
CREATE FUNCTION north_star_internal.pay_booked_right(company uuid, entity text, record uuid, amount bigint, currency text, on_day date, parties uuid[], papers uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  released uuid; ops jsonb; storage jsonb; item jsonb; spec jsonb; fields jsonb; made record; one record; elsewhere bigint; posted record; places integer; BEGIN
  SELECT p.release_id INTO STRICT released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
  SELECT u.minor_unit INTO STRICT places FROM platform.ledger_currencies u WHERE u.currency_code = currency;
  ops := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT u#>'{openItem,item}' INTO item FROM jsonb_array_elements(ops) u WHERE u->>'lifecycle' = 'active'
    AND u#>>'{openItem,bindingVersion}' IN ('openItem.issue/v1','openItem.issue/v2') AND u#>>'{openItem,item,entityId}' = entity;
  SELECT h INTO spec FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = entity;
  IF item IS NULL OR spec IS NULL OR item->>'direction' <> 'receivable' OR item->>'side' <> 'credit'
     OR item#>>'{posting,counterRole,defaultRoleId}' <> 'northstar.ledger:role.undeposited_funds' THEN RAISE EXCEPTION 'pay.bookedOtherwise'; END IF;
  SELECT jsonb_object_agg(q->>'canonicalFieldId', q->>'physicalName') INTO fields FROM jsonb_array_elements(spec->'columns') q;
  EXECUTE format('SELECT %I::numeric AS amount, %I::text AS currency, %I::date AS day, %I::uuid AS party FROM north_star_module.%I
      WHERE (tenant_id, environment_id, %I, record_id) = ($1, $2, $3, $4) AND archived_at IS NULL',
    fields->>(item->>'amountFieldId'), fields->>(item->>'currencyFieldId'), fields->>(item#>>'{posting,documentDateFieldId}'),
    (SELECT q#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') q WHERE q->>'relationId' = item->>'counterpartyRelationId'),
    spec->>'physicalTableName', spec#>>'{legalEntity,column}') INTO made USING t, e, company, record;
  IF (made.amount * 10::numeric ^ places, made.currency, made.day) IS DISTINCT FROM (amount::numeric, currency, on_day)
     OR made.party IS NULL OR made.party <> ALL (parties) THEN RAISE EXCEPTION 'pay.bookedOtherwise: payment'; END IF;
  -- Issued in this press; where the company keeps books, with the one entry it says.
  IF NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id, d.reason_code)
      = (t, e, company, entity, record, 'openItem.issue') AND d.xmin = pg_current_xact_id()::xid) THEN RAISE EXCEPTION 'pay.bookedOtherwise: press'; END IF;
  FOR posted IN SELECT x.entry_id, x.currency_code, x.accounting_date FROM platform.open_item_post_dispositions d JOIN platform.ledger_entries x
      ON (x.tenant_id, x.environment_id, x.entry_id) = (d.tenant_id, d.environment_id, d.entry_id)
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id, d.reason_code) = (t, e, company, entity, record, 'openItem.issue') LOOP
    IF (posted.currency_code, posted.accounting_date) IS DISTINCT FROM (currency, on_day)
       OR (SELECT array_agg((l.role_id, l.side, l.amount)::text ORDER BY l.side) FROM platform.ledger_lines l
         WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, posted.entry_id))
       IS DISTINCT FROM ARRAY[('northstar.ledger:role.receivable', 'C', amount)::text, ('northstar.ledger:role.undeposited_funds', 'D', amount)::text] THEN
      RAISE EXCEPTION 'pay.bookedOtherwise: entry'; END IF; END LOOP;
  FOR one IN SELECT * FROM north_star_internal.pay_uses(ops, storage, entity) LOOP
    EXECUTE format('SELECT count(*) FROM north_star_module.%I u WHERE (u.tenant_id, u.environment_id, u.%I) = ($1, $2, $3) AND u.archived_at IS NULL AND NOT (u.%I = ANY ($4))',
      one.tab, one.source, one.target) INTO elsewhere USING t, e, record, papers;
    IF elsewhere > 0 THEN RAISE EXCEPTION 'pay.bookedOtherwise: paper'; END IF; END LOOP; END $$;
-- Where the uses of a type of payment stand: the table and its two ends.
CREATE FUNCTION north_star_internal.pay_uses(ops jsonb, storage jsonb, entity text) RETURNS TABLE (tab text, source text, target text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT h->>'physicalTableName',
      (SELECT q#>>'{relationColumn,physicalName}' FROM jsonb_array_elements($2->'relations') q WHERE q->>'relationId' = u#>>'{openItem,application,sourceRelationId}'),
      (SELECT q#>>'{relationColumn,physicalName}' FROM jsonb_array_elements($2->'relations') q WHERE q->>'relationId' = u#>>'{openItem,application,targetRelationId}')
    FROM jsonb_array_elements($1) u JOIN jsonb_array_elements($2->'entities') h ON h->>'entityId' = u#>>'{openItem,application,entityId}'
    WHERE u->>'lifecycle' = 'active' AND u#>>'{openItem,bindingVersion}' = 'openItem.apply/v1' AND u#>>'{openItem,source,entityId}' = $3 $$;
-- Who presses: a person, never a robot.
CREATE FUNCTION north_star_internal.pay_presser() RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.address_principal(); BEGIN
  IF p IS NULL OR north_star_internal.is_not_a_person(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p) THEN
    RAISE EXCEPTION 'pay.unavailable'; END IF;
  RETURN p; END $$;

-- For money that nobody here asked for, the customer is the one the person named.
CREATE FUNCTION platform.pay_book_done(company uuid, payment uuid, entity text, record uuid, customer uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE stand jsonb; k platform.pay_links; who uuid := north_star_internal.pay_presser(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  stand := north_star_internal.pay_book_stand(company, payment, true);
  IF stand IS NULL THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
  IF stand->>'refused' IS NOT NULL THEN RAISE EXCEPTION '%', stand->>'refused'; END IF;
  SELECT x.* INTO k FROM platform.pay_links x JOIN platform.pay_payments y ON y.link_id = x.link_id WHERE y.payment_id = payment;
  PERFORM north_star_internal.pay_booked_right(company, entity, record, (stand->>'amount')::bigint, stand->>'currency', (stand->>'day')::date,
    CASE WHEN k.link_id IS NULL THEN ARRAY[customer] ELSE ARRAY[k.party_id, (stand->>'party')::uuid] END,
    CASE WHEN k.link_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[k.record_id] END);
  UPDATE platform.pay_payments x SET booked_entity = entity, booked_record = record, booked_by = who, booked_at = clock_timestamp()
    WHERE x.payment_id = payment; END $$;

-- ---------------------------------------------------------------------------
-- What came back. The service says how much of a payment went back; a person takes that back in
-- the books: the payment comes off its papers and is made void, and what stayed is booked anew
-- on the same papers. All of the day of the press.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.pay_next_back(y platform.pay_payments) RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT coalesce((($1).returns->jsonb_array_length(($1).taken_back)->>'amount')::bigint, 0) $$;
CREATE FUNCTION north_star_internal.pay_return_stand(company uuid, payment uuid, locking boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); y platform.pay_payments; k platform.pay_links; BEGIN
  IF locking THEN
    SELECT * INTO y FROM platform.pay_payments x WHERE (x.tenant_id, x.environment_id, x.company_id, x.payment_id) = (t, e, company, payment) FOR UPDATE;
  ELSE
    SELECT * INTO y FROM platform.pay_payments x WHERE (x.tenant_id, x.environment_id, x.company_id, x.payment_id) = (t, e, company, payment); END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO k FROM platform.pay_links x WHERE x.link_id = y.link_id;
  IF NOT north_star_internal.pay_may_ask(company, k.entity_id) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('refused', CASE WHEN north_star_internal.ledger_company_live(company, false) IS NULL THEN 'pay.unavailable'
        WHEN y.state <> 'confirmed' THEN 'pay.notConfirmed' WHEN y.returned = y.gone THEN 'pay.nothingBack' WHEN y.booked_record IS NULL THEN 'pay.bookFirst' END,
    -- One return at a time, the oldest first: a payout names each by itself.
    'back', north_star_internal.pay_next_back(y)::text, 'rest', (y.amount - y.gone - north_star_internal.pay_next_back(y))::text,
    'more', (y.returned - y.gone - north_star_internal.pay_next_back(y))::text, 'currency', y.currency,
    'places', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = y.currency),
    'reference', y.reference, 'entity', y.booked_entity, 'record', y.booked_record, 'own', k.record_id, 'last', y.taken_back->-1->>'voided',
    'day', north_star_internal.pay_book_day(company, clock_timestamp())); END $$;
CREATE FUNCTION platform.pay_return_review(company uuid, payment uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.pay_return_stand($1, $2, false) $$;
CREATE FUNCTION platform.pay_return_hold(company uuid, payment uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
  SELECT north_star_internal.pay_return_stand($1, $2, true) $$;

-- Where something stayed the press writes two entries: the opposite of the first, and the new
-- one. The plan of 0273 for these two, with the one series of numbers the new one takes from.
-- The caller holds the customer, the papers and the company already.
CREATE FUNCTION platform.pay_return_plan(company uuid, payment uuid, series text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); stand jsonb; original uuid; closed date; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  stand := north_star_internal.pay_return_stand(company, payment, true);
  IF stand IS NULL THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
  IF stand->>'refused' IS NOT NULL THEN RAISE EXCEPTION '%', stand->>'refused'; END IF;
  SELECT d.entry_id INTO original FROM platform.open_item_post_dispositions d WHERE (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id, d.reason_code)
    = (t, e, company, stand->>'entity', (stand->>'record')::uuid, 'openItem.issue');
  IF original IS NULL OR (stand->>'rest')::bigint = 0 THEN RETURN; END IF;
  IF EXISTS (SELECT FROM north_star_internal.ledger_entry_plans p WHERE (p.tenant_id, p.environment_id, p.planned_xact) = (t, e, pg_current_xact_id()))
     OR coalesce(current_setting('north_star.ledger_entry_written', true), '') <> '' THEN RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.openitem:number:' || t || ':' || e || ':' || company || ':' || q, 0))
    FROM (SELECT series AS q UNION SELECT n.sequence_id FROM platform.open_item_issued_numbers n
      WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id) = (t, e, company, (stand->>'record')::uuid) ORDER BY 1) one;
  PERFORM FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, original) FOR NO KEY UPDATE;
  SELECT c.closed_through INTO closed FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR NO KEY UPDATE;
  IF closed >= north_star_internal.ledger_business_day(company, clock_timestamp()) THEN RAISE EXCEPTION 'ledger.closedBooks: %', closed; END IF;
  INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences, mirrors)
    VALUES (t, e, company, '{}', ARRAY[series], ARRAY[original]); END $$;
-- The one new entry such a plan lets through beside the opposite: a customer's payment into what
-- waits for the bank, of exactly what stayed of the payment whose entry is turned back.
CREATE FUNCTION north_star_internal.pay_rest_planned(plan north_star_internal.ledger_entry_plans, kind text, lines jsonb, provenance jsonb, original uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce($2 = 'posting' AND $5 IS NULL AND $4->>'reasonCode' = 'openItem.issue' AND jsonb_array_length($3) = 2 AND cardinality(($1).mirrors) = 1
    AND EXISTS (SELECT FROM platform.open_item_issued_numbers n WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id)
      = (($1).tenant_id, ($1).environment_id, ($1).company_id, ($4->>'recordId')::uuid) AND n.sequence_id = ANY (($1).sequences))
    AND EXISTS (SELECT FROM platform.pay_payments y JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id) = (y.tenant_id, y.environment_id, y.company_id)
        AND x.entry_id = (($1).mirrors)[1] AND x.record_id = y.voided_records[cardinality(y.voided_records)]
      WHERE (y.tenant_id, y.environment_id, y.company_id) = (($1).tenant_id, ($1).environment_id, ($1).company_id) AND y.booked_record IS NULL
        AND NOT EXISTS (SELECT FROM jsonb_array_elements($3) l WHERE (l->>'roleId', l->>'side', (l->>'amount')::bigint)
          NOT IN (('northstar.ledger:role.undeposited_funds', 'D', y.amount - y.gone - north_star_internal.pay_next_back(y)),
            ('northstar.ledger:role.receivable', 'C', y.amount - y.gone - north_star_internal.pay_next_back(y))))), false) $$;
-- 0448's text and one more kind: what stayed of a payment, beside the opposite of the first.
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
      OR north_star_internal.bank_difference_planned(s, kind, lines, provenance, original)
      -- PAY-ONLINE-1: and what stays of a payment of which a part went back, booked anew in the same press.
      OR north_star_internal.pay_rest_planned(s, kind, lines, provenance, original))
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

CREATE FUNCTION platform.pay_return_done(company uuid, payment uuid, back bigint, entity text, rest uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); y platform.pay_payments;
  voided uuid; released uuid; ops jsonb; storage jsonb; one record; more uuid[]; papers uuid[] := '{}'; who uuid := north_star_internal.pay_presser(); parties uuid[]; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO y FROM platform.pay_payments x WHERE (x.tenant_id, x.environment_id, x.company_id, x.payment_id) = (t, e, company, payment) FOR UPDATE;
  voided := y.voided_records[cardinality(y.voided_records)];
  -- The payment that stood for it was made void in this very press, for the oldest return.
  IF NOT FOUND OR y.state <> 'confirmed' OR y.booked_record IS NOT NULL OR back <> north_star_internal.pay_next_back(y) OR back < 1 OR voided IS NULL
     OR NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE (d.tenant_id, d.environment_id, d.company_id, d.record_id, d.reason_code)
       = (t, e, company, voided, 'openItem.void') AND d.xmin = pg_current_xact_id()::xid)
     OR (rest IS NULL) <> (y.amount = y.gone + back) THEN RAISE EXCEPTION 'pay.bookedOtherwise'; END IF;
  IF rest IS NOT NULL THEN
    SELECT p.release_id INTO STRICT released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
    ops := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations';
    storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
    -- The papers and the customer the voided one had.
    FOR one IN SELECT * FROM north_star_internal.pay_uses(ops, storage, entity) LOOP
      EXECUTE format('SELECT array_agg(u.%I) FROM north_star_module.%I u WHERE (u.tenant_id, u.environment_id, u.%I) = ($1, $2, $3)', one.target, one.tab, one.source)
        INTO more USING t, e, voided;
      papers := papers || coalesce(more, '{}'); END LOOP;
    SELECT format('SELECT array_agg(%I::uuid) FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3)',
        (SELECT q#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') q WHERE q->>'relationId' = u#>>'{openItem,item,counterpartyRelationId}'),
        (SELECT h->>'physicalTableName' FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = entity)) AS sql INTO one
      FROM jsonb_array_elements(ops) u WHERE u->>'lifecycle' = 'active' AND u#>>'{openItem,bindingVersion}' IN ('openItem.issue/v1','openItem.issue/v2')
        AND u#>>'{openItem,item,entityId}' = entity;
    IF one.sql IS NULL THEN RAISE EXCEPTION 'pay.bookedOtherwise'; END IF;
    EXECUTE one.sql INTO parties USING t, e, voided;
    PERFORM north_star_internal.pay_booked_right(company, entity, rest, y.amount - y.gone - back, y.currency, north_star_internal.ledger_business_day(company, clock_timestamp()),
      coalesce(parties, '{}'), papers); END IF;
  UPDATE platform.pay_payments x SET gone = x.gone + back, taken_back = x.taken_back || jsonb_build_object('amount', back, 'entity', entity, 'voided', voided, 'rest', rest, 'by', who, 'at', clock_timestamp()),
      booked_entity = CASE WHEN rest IS NOT NULL THEN entity END, booked_record = rest, booked_by = CASE WHEN rest IS NOT NULL THEN who END,
      booked_at = CASE WHEN rest IS NOT NULL THEN clock_timestamp() END WHERE x.payment_id = payment; END $$;

-- A payment that is made void waits again, in the same transaction, so it can be put right and
-- never vanishes. A void is not undone; what was voided stays known.
CREATE FUNCTION north_star_internal.pay_void_follows() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.pay_payments x SET booked_entity = NULL, booked_record = NULL, booked_by = NULL, booked_at = NULL, voided_records = x.voided_records || NEW.record_id
    WHERE (x.tenant_id, x.environment_id, x.booked_entity, x.booked_record) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id);
  RETURN NULL; END $$;
CREATE TRIGGER pay_void_follows AFTER INSERT ON platform.open_item_post_dispositions
  FOR EACH ROW WHEN (NEW.reason_code = 'openItem.void') EXECUTE FUNCTION north_star_internal.pay_void_follows();
-- 0448's text: a payment that is in a deposit is made void only where the service said that it
-- went back.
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
        = (x.tenant_id, x.environment_id, x.company_id, x.entry_id) AND i.live)
       -- PAY-ONLINE-1: but the payment of which the service itself said that money went back.
       AND NOT (NEW.reason_code = 'openItem.void' AND EXISTS (SELECT FROM platform.pay_payments y WHERE (y.tenant_id, y.environment_id, y.company_id, y.booked_entity, y.booked_record)
         = (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id) AND y.returned > y.gone)) THEN RAISE EXCEPTION 'bank.receiptDeposited'; END IF;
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
-- And only by the act that takes back exactly that, in the same transaction.
CREATE FUNCTION north_star_internal.pay_banked_void_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.ledger_entries x JOIN platform.bank_deposit_items i ON (i.tenant_id, i.environment_id, i.company_id, i.entry_id)
        = (x.tenant_id, x.environment_id, x.company_id, x.entry_id) AND i.live
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id, x.reason_code)
        = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entity_id, NEW.record_id, 'openItem.issue'))
     AND NOT EXISTS (SELECT FROM platform.pay_payments y WHERE (y.tenant_id, y.environment_id, y.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
       AND y.taken_back @> jsonb_build_array(jsonb_build_object('voided', NEW.record_id))) THEN RAISE EXCEPTION 'bank.receiptDeposited'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER pay_banked_void_whole AFTER INSERT ON platform.open_item_post_dispositions DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.reason_code = 'openItem.void') EXECUTE FUNCTION north_star_internal.pay_banked_void_whole();

-- ---------------------------------------------------------------------------
-- A payout to the bank. It is the deposit of 0199 with exactly its parts, each an entry that
-- stands in what waits for the bank; it can come out below zero, or as nothing.
-- ---------------------------------------------------------------------------
ALTER TABLE platform.bank_deposits ADD COLUMN payout_id uuid,
  ALTER COLUMN entry_id DROP NOT NULL,
  DROP CONSTRAINT bank_deposits_total_check,
  ADD CONSTRAINT bank_deposits_total_check CHECK (total > 0 OR payout_id IS NOT NULL),
  ADD CONSTRAINT bank_deposits_entry_check CHECK ((entry_id IS NULL) = (total = 0)),
  ADD FOREIGN KEY (tenant_id, environment_id, company_id, payout_id) REFERENCES platform.pay_payouts;
CREATE UNIQUE INDEX bank_deposits_payout_once ON platform.bank_deposits (payout_id) WHERE state = 'posted' AND payout_id IS NOT NULL;
ALTER TABLE platform.bank_deposit_items DROP CONSTRAINT bank_deposit_items_amount_check,
  ADD CONSTRAINT bank_deposit_items_amount_check CHECK (amount <> 0);

-- The entries each part of these payouts stands for. A payment: the one that was made of it first,
-- also where it was made void since because it went back. A return: the opposite of the payment
-- it was taken off, and the payment of what stayed. `why`: what is missing; 'before': it is of the
-- time before this company had the account, and never comes.
CREATE FUNCTION north_star_internal.pay_payout_lines(company uuid, payouts uuid[])
RETURNS TABLE (payout uuid, part integer, why text, gross bigint, entry_id uuid, line_number integer, account_id uuid, amount bigint, currency text, day date, source_type_id text, record_id uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH parts AS MATERIALIZED (SELECT r.tenant_id, r.environment_id, r.company_id, r.payout_id, r.part, r.kind, r.gross, o.currency AS of_currency,
        y.state, y.differs IS NOT DISTINCT FROM 'before' AS before, y.amount AS paid, y.currency AS paid_in, y.booked_entity, y.booked_record, y.taken_back,
        CASE r.kind WHEN 'return' THEN (SELECT q.n::integer - 1 FROM jsonb_array_elements(y.returns) WITH ORDINALITY q(one, n)
          WHERE q.one = jsonb_build_object('reference', r.reference, 'amount', (-r.gross)::text)) END AS place
      FROM platform.pay_payout_parts r JOIN platform.pay_payouts o USING (payout_id)
      LEFT JOIN platform.pay_payments y ON (y.tenant_id, y.environment_id, y.company_id, y.at_service, y.about, y.reference)
        = (r.tenant_id, r.environment_id, r.company_id, r.at_service, 'payment', CASE r.kind WHEN 'payment' THEN r.reference ELSE r.of_payment END)
      WHERE (r.tenant_id, r.environment_id, r.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
        AND r.payout_id = ANY ($2) AND r.kind IN ('payment','return')),
    wants AS (
      SELECT p.*, coalesce(p.taken_back->0->>'entity', p.booked_entity) AS entity, coalesce((p.taken_back->0->>'voided')::uuid, p.booked_record) AS record, 'openItem.issue' AS reason,
          CASE WHEN p.state = 'none' AND p.before THEN 'before' WHEN p.state IS DISTINCT FROM 'confirmed' THEN 'unsaid' WHEN (p.paid, p.paid_in) IS DISTINCT FROM (p.gross, p.of_currency) THEN 'another'
            WHEN p.booked_record IS NULL AND p.taken_back = '[]' THEN 'notBooked' END AS missing FROM parts p WHERE p.kind = 'payment'
      UNION ALL SELECT p.*, p.taken_back->p.place->>'entity', (p.taken_back->p.place->>'voided')::uuid, 'openItem.void',
          CASE WHEN p.state = 'none' AND p.before THEN 'before' WHEN p.state IS DISTINCT FROM 'confirmed' OR p.place IS NULL THEN 'unsaid' WHEN p.taken_back->p.place IS NULL THEN 'notTakenBack' END FROM parts p WHERE p.kind = 'return'
      UNION ALL SELECT p.*, coalesce(p.taken_back->(p.place + 1)->>'entity', p.booked_entity), coalesce((p.taken_back->(p.place + 1)->>'voided')::uuid, p.booked_record), 'openItem.issue',
          CASE WHEN p.booked_record IS NULL AND p.taken_back->(p.place + 1) IS NULL THEN 'notBooked' END
        FROM parts p WHERE p.kind = 'return' AND p.taken_back->p.place->>'rest' IS NOT NULL)
  SELECT w.payout_id, w.part, coalesce(w.missing, CASE WHEN x.entry_id IS NULL THEN 'notBooked' WHEN i.entry_id IS NOT NULL THEN 'again' END), w.gross,
      x.entry_id, l.line_number, l.account_id, CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END, l.currency_code, x.accounting_date, x.source_type_id, x.record_id
    FROM wants w
    -- What the books hold of a payment stands there also where the service says another amount of it.
    LEFT JOIN platform.ledger_entries x ON (w.missing IS NULL OR w.missing = 'another') AND (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id, x.reason_code)
      = (w.tenant_id, w.environment_id, w.company_id, w.entity, w.record, w.reason)
    LEFT JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
      AND l.account_id IN (SELECT a.account_id FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id)
        = (w.tenant_id, w.environment_id, w.company_id, 'northstar.ledger:role.undeposited_funds'))
    LEFT JOIN platform.bank_deposit_items i ON (i.tenant_id, i.environment_id, i.company_id, i.entry_id, i.line_number) = (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.line_number) AND i.live $$;
CREATE FUNCTION north_star_internal.pay_payout_picked(company uuid, payout uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(jsonb_build_object('entryId', w.entry_id, 'lineNumber', w.line_number, 'accountId', w.account_id, 'amount', w.amount, 'currency', w.currency,
      'date', w.day, 'sourceTypeId', w.source_type_id, 'recordId', w.record_id, 'eligible', true) ORDER BY w.entry_id, w.line_number)
    FROM north_star_internal.pay_payout_lines($1, ARRAY[$2]) w $$;

-- One payout as it can be brought now. `kept`: what the service kept of it, fees and charges.
CREATE FUNCTION north_star_internal.pay_payout_stand(company uuid, payout uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); o platform.pay_payouts;
  why text; total bigint; newest date; kept bigint; uneven boolean; before boolean; unsaid boolean; BEGIN
  SELECT * INTO o FROM platform.pay_payouts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.payout_id) = (t, e, company, payout);
  IF NOT FOUND OR o.state = 'none' THEN RETURN NULL; END IF;
  before := north_star_internal.pay_payout_before(o);
  SELECT min(w.why), coalesce(sum(w.amount), 0), max(w.day), bool_or(w.why = 'unsaid') INTO why, total, newest, unsaid FROM north_star_internal.pay_payout_lines(company, ARRAY[payout]) w;
  -- Each part comes to what the service says of it, to the cent.
  SELECT EXISTS (SELECT FROM north_star_internal.pay_payout_lines(company, ARRAY[payout]) w GROUP BY w.part, w.gross HAVING sum(w.amount) IS DISTINCT FROM w.gross) INTO uneven;
  SELECT coalesce(sum(r.fee - CASE r.kind WHEN 'charge' THEN r.gross ELSE 0 END), 0) INTO kept FROM platform.pay_payout_parts r WHERE r.payout_id = payout;
  -- Of money from before this company had the account nothing is told, nor while that is not known.
  IF before OR (unsaid AND (SELECT north_star_internal.pay_stood_elsewhere(c) FROM platform.connections c WHERE c.connection_id = north_star_internal.pay_connection_now(company, o.at_service))) THEN
    RETURN jsonb_build_object('refused', CASE WHEN before THEN 'pay.payoutBefore' ELSE 'pay.payoutDiffers' END, 'reference', o.reference); END IF;
  RETURN jsonb_build_object('refused', CASE WHEN o.state <> 'sent' THEN 'pay.payoutNotSent' WHEN o.trial THEN 'pay.trial'
        WHEN o.differs IS NOT NULL THEN 'pay.payoutDiffers'
        WHEN EXISTS (SELECT FROM platform.bank_deposits d WHERE d.payout_id = payout AND d.state = 'posted') THEN 'pay.broughtAlready'
        WHEN why = 'notTakenBack' THEN 'pay.partNotTakenBack' WHEN why = 'notBooked' THEN 'pay.partNotBooked' WHEN why IS NOT NULL THEN 'pay.payoutDiffers'
        WHEN uneven OR total - kept <> o.net THEN 'pay.payoutDiffers' WHEN newest IS NULL THEN 'pay.payoutOnlyCosts' END,
    'net', o.net::text, 'total', total::text, 'kept', kept::text, 'currency', o.currency, 'reference', o.reference,
    'places', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = o.currency),
    'parts', (SELECT count(*) FROM platform.pay_payout_parts r WHERE r.payout_id = payout AND r.kind IN ('payment','return')),
    'sentOn', north_star_internal.pay_day(company, o.sent_at),
    -- The later of the day it was sent and that of its newest entry, on an open day of the books.
    'day', greatest(north_star_internal.pay_book_day(company, o.sent_at), newest)); END $$;
CREATE FUNCTION platform.pay_payout_review(company uuid, released uuid, payout uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  -- It names the accounts of the bank: only to whoever may bring money there.
  IF NOT north_star_internal.pay_may_ask(company, NULL) OR north_star_internal.ledger_company_live(company, false) IS NULL
     OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.bank_deposit', 'northstar.ledger:capability.bank') THEN RETURN NULL; END IF;
  RETURN north_star_internal.pay_payout_stand(company, payout) || jsonb_build_object('accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.account_id,
        'label', a.account_code || ' ' || a.label, 'after', coalesce((w.rule->>'after')::integer, 5), 'keptOn', k.name) ORDER BY a.account_code), '[]')
      FROM platform.ledger_accounts a CROSS JOIN LATERAL (SELECT north_star_internal.bank_match_rule(released, company, a.account_id) AS rule) w
      LEFT JOIN LATERAL (SELECT b.account_code || ' ' || b.label AS name FROM platform.ledger_accounts b
        WHERE (b.tenant_id, b.environment_id, b.company_id, b.account_code) = (t, e, company, w.rule#>>'{difference,account}') AND b.active) k ON true
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, company, 'northstar.ledger:role.cash') AND a.active)); END $$;

-- What a match may book above the limit of the company: that deposit whole and nothing else, and
-- exactly what the confirmed payout itself says the service kept.
CREATE FUNCTION north_star_internal.pay_told_gap(company uuid, parts jsonb, gap bigint) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_array_length($2) = 1 AND EXISTS (SELECT FROM platform.bank_deposits d JOIN platform.pay_payouts o ON o.payout_id = d.payout_id
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.state) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, 'posted')
      AND d.entry_id = ($2#>>'{0,entryId}')::uuid AND d.total = ($2#>>'{0,amount}')::bigint AND $3 = o.net - d.total) $$;
-- The same, for the form of the match: which of these entries are payouts, and what was kept of each.
CREATE FUNCTION platform.pay_told_kept(company uuid, released uuid, pinned_fence bigint, entries uuid[]) RETURNS TABLE (entry uuid, kept text, reference text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.entry_id, (d.total - o.net)::text, o.reference FROM platform.bank_deposits d JOIN platform.pay_payouts o ON o.payout_id = d.payout_id
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.state) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, 'posted')
      AND d.entry_id = ANY ($4) AND north_star_internal.bank_lines_may($1, $2, $3) $$;

-- 0211's text, and a payout: its parts are read here, and may take money back.
CREATE OR REPLACE FUNCTION platform.bank_apply_deposit(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; deposit uuid; bank uuid; receipts jsonb; picked jsonb;
  currency text; total bigint; entry uuid; legs jsonb; day date; source record; payout uuid; stand jsonb; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_deposit',
    'northstar.ledger:permission.bank_deposit', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['depositId','date','bankAccountId','receipts','expectedTotal','payout']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'deposit');
  deposit := north_star_internal.bank_uuid(args->'depositId');
  bank := north_star_internal.bank_uuid(args->'bankAccountId');
  receipts := args->'receipts';
  -- PAY-ONLINE-1: a payout names itself. What it is made of is read here, never from the request.
  IF args ? 'payout' THEN
    payout := north_star_internal.bank_uuid(args->'payout');
    IF receipts <> '[]' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
    PERFORM FROM platform.pay_payouts o WHERE (o.tenant_id, o.environment_id, o.company_id, o.payout_id) = (t, e, head.company, payout) FOR UPDATE;
    stand := north_star_internal.pay_payout_stand(head.company, payout);
    IF stand IS NULL THEN RAISE EXCEPTION 'pay.unavailable'; END IF;
    IF stand->>'refused' IS NOT NULL THEN RAISE EXCEPTION '%', stand->>'refused'; END IF;
    IF args->>'date' IS DISTINCT FROM stand->>'day' THEN RAISE EXCEPTION 'bank.depositTotalChanged: %', stand->>'day'; END IF; END IF;
  IF jsonb_typeof(args->'date') IS DISTINCT FROM 'string' OR jsonb_typeof(receipts) IS DISTINCT FROM 'array'
     OR (payout IS NULL AND jsonb_array_length(receipts) NOT BETWEEN 1 AND 200)
     OR EXISTS (SELECT FROM jsonb_array_elements(receipts) r WHERE jsonb_typeof(r) IS DISTINCT FROM 'object'
       OR r - 'entryId' - 'lineNumber' <> '{}' OR jsonb_typeof(r->'lineNumber') IS DISTINCT FROM 'number'
       OR (r->>'lineNumber') !~ '^[1-9][0-9]{0,8}$'
       OR coalesce(r->>'entryId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR (SELECT count(DISTINCT (r->>'entryId', r->>'lineNumber')) FROM jsonb_array_elements(receipts) r)
        <> jsonb_array_length(receipts) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM north_star_internal.bank_minor(args->'expectedTotal');
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF EXISTS (SELECT FROM platform.bank_deposits x WHERE (x.tenant_id, x.environment_id, x.deposit_id) = (t, e, deposit)) THEN
    RAISE EXCEPTION 'bank.depositExists'; END IF;
  PERFORM north_star_internal.bank_account(head.company, bank);
  -- Each named line, read in this company only: another company's line is not there.
  SELECT jsonb_agg(jsonb_build_object('entryId', l.entry_id, 'lineNumber', l.line_number, 'accountId', l.account_id,
           'amount', l.amount, 'currency', l.currency_code, 'date', x.accounting_date,
           'sourceTypeId', x.source_type_id, 'recordId', x.record_id, 'eligible', x.entry_kind = 'posting' AND l.side = 'D'
             AND a.kind_role_id = 'northstar.ledger:role.undeposited_funds'
             AND NOT EXISTS (SELECT FROM platform.ledger_entries v
               WHERE (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
                 = (t, e, head.company, x.source_type_id, x.record_id, 'openItem.void'))
             AND NOT north_star_internal.posting_rule_entry_undone(x))
           ORDER BY l.entry_id, l.line_number)
    INTO picked
    FROM jsonb_array_elements(receipts) r
    JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id, l.line_number)
      = (t, e, (r->>'entryId')::uuid, (r->>'lineNumber')::integer)
    JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
    WHERE l.company_id = head.company;
  IF payout IS NOT NULL THEN
    picked := north_star_internal.pay_payout_picked(head.company, payout);
  ELSIF EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.pay_payments y ON (y.tenant_id, y.environment_id, y.company_id) = (t, e, head.company)
      AND (p->>'recordId')::uuid = ANY (y.voided_records || y.booked_record)) THEN
    RAISE EXCEPTION 'bank.comesWithPayout'; END IF;
  IF payout IS NULL AND (picked IS NULL OR jsonb_array_length(picked) <> jsonb_array_length(receipts)) THEN
    RAISE EXCEPTION 'bank.receiptUnavailable'; END IF;
  IF jsonb_path_exists(picked, '$[*] ? (@.eligible == false)') THEN RAISE EXCEPTION 'bank.notUndepositedReceipt'; END IF;
  IF (SELECT count(DISTINCT p->>'currency') FROM jsonb_array_elements(picked) p) <> 1 THEN
    RAISE EXCEPTION 'bank.mixedCurrencies'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.bank_deposit_items i
      ON (i.tenant_id, i.environment_id, i.company_id, i.entry_id, i.line_number)
        = (t, e, head.company, (p->>'entryId')::uuid, (p->>'lineNumber')::integer) AND i.live) THEN
    RAISE EXCEPTION 'bank.receiptAlreadyDeposited'; END IF;
  currency := picked->0->>'currency';
  -- A deposit cannot hold money before it was received (ruling 2).
  IF day < (SELECT max((p->>'date')::date) FROM jsonb_array_elements(picked) p) THEN
    RAISE EXCEPTION 'bank.depositBeforeReceipt: %', (SELECT max(p->>'date') FROM jsonb_array_elements(picked) p); END IF;
  SELECT sum((p->>'amount')::bigint) INTO total FROM jsonb_array_elements(picked) p;
  IF total IS DISTINCT FROM north_star_internal.bank_minor(args->'expectedTotal') THEN
    RAISE EXCEPTION 'bank.depositTotalChanged: %', total; END IF;
  -- Money the service takes back goes the other way; a payout of nothing has no entry.
  SELECT jsonb_build_array(jsonb_build_object('accountId', bank, 'side', CASE WHEN total > 0 THEN 'D' ELSE 'C' END, 'amount', abs(total)))
      || jsonb_agg(jsonb_build_object('accountId', s.account, 'side', CASE WHEN s.amount > 0 THEN 'C' ELSE 'D' END, 'amount', abs(s.amount)) ORDER BY s.account)
        FILTER (WHERE s.amount <> 0)
    INTO legs FROM (SELECT (p->>'accountId')::uuid AS account, sum((p->>'amount')::bigint) AS amount
      FROM jsonb_array_elements(picked) p GROUP BY 1) s;
  IF total = 0 AND jsonb_array_length(legs) > 1 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF total <> 0 THEN entry := north_star_internal.ledger_write_entry(released, head.company, 'manual',
    jsonb_build_object('civil', args->>'date'), currency, legs,
    jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.deposit'), NULL); END IF;
  -- The receipts' locks, shared with the receipt-void guard, then the void
  -- check again: a void that committed while this entry was written is seen.
  FOR source IN SELECT DISTINCT p->>'sourceTypeId' AS type_id, (p->>'recordId')::uuid AS record_id
      FROM jsonb_array_elements(picked) p ORDER BY 1, 2 LOOP
    PERFORM north_star_internal.bank_receipt_lock(head.company, source.type_id, source.record_id); END LOOP;
  IF payout IS NOT NULL THEN
    IF picked IS DISTINCT FROM north_star_internal.pay_payout_picked(head.company, payout) THEN RAISE EXCEPTION 'bank.notUndepositedReceipt'; END IF;
  ELSIF EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.ledger_entries v
      ON (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
        = (t, e, head.company, p->>'sourceTypeId', (p->>'recordId')::uuid, 'openItem.void'))
     OR EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.ledger_entries x
      ON (x.tenant_id, x.environment_id, x.company_id, x.entry_id) = (t, e, head.company, (p->>'entryId')::uuid)
      WHERE north_star_internal.posting_rule_entry_undone(x)) THEN
    RAISE EXCEPTION 'bank.notUndepositedReceipt'; END IF;
  INSERT INTO platform.bank_deposits (tenant_id, environment_id, company_id, deposit_id, bank_account_id, currency_code,
      total, entry_id, state, invocation_id, payout_id, principal_id)
    VALUES (t, e, head.company, deposit, bank, currency, total, entry, 'posted', head.invocation, payout,
      nullif(current_setting('north_star.principal_id', true), '')::uuid);
  INSERT INTO platform.bank_deposit_items (tenant_id, environment_id, company_id, deposit_id, entry_id, line_number, amount)
    SELECT t, e, head.company, deposit, (p->>'entryId')::uuid, (p->>'lineNumber')::integer, (p->>'amount')::bigint
      FROM jsonb_array_elements(picked) p;
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact', 'deposit',
      'old', NULL, 'new', jsonb_build_object('depositId', deposit, 'entryId', entry, 'total', total,
        'currency', currency, 'receipts', jsonb_array_length(picked)))))); END $$;

-- 0211's text; a payment that came online is not offered one by one.
CREATE OR REPLACE FUNCTION platform.bank_deposit_candidates(company uuid, released uuid, pinned_fence bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_deposit') THEN
    RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_agg(c ORDER BY c->>'date', (c->>'entryNumber')::bigint, (c->>'lineNumber')::integer), '[]')
    FROM (SELECT jsonb_build_object('entryId', l.entry_id, 'lineNumber', l.line_number, 'entryNumber', x.entry_number,
        'date', to_char(x.accounting_date, 'YYYY-MM-DD'), 'accountId', l.account_id, 'currency', l.currency_code,
        'amount', l.amount, 'sourceTypeId', x.source_type_id, 'recordId', x.record_id) AS c
      FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.side = 'D' AND x.entry_kind = 'posting'
        AND a.kind_role_id = 'northstar.ledger:role.undeposited_funds'
        AND NOT EXISTS (SELECT FROM platform.ledger_entries v
          WHERE (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
            = (t, e, company, x.source_type_id, x.record_id, 'openItem.void'))
        AND NOT north_star_internal.posting_rule_entry_undone(x)
        -- What came online is brought with the payout it comes in.
        AND NOT EXISTS (SELECT FROM platform.pay_payments y WHERE (y.tenant_id, y.environment_id, y.booked_record) = (t, e, x.record_id))
        AND NOT EXISTS (SELECT FROM platform.bank_deposit_items i
          WHERE (i.tenant_id, i.environment_id, i.company_id, i.entry_id, i.line_number)
            = (t, e, company, l.entry_id, l.line_number) AND i.live)
      ORDER BY x.accounting_date, x.entry_number, l.line_number LIMIT 500) candidates); END $$;

-- 0427's text and one line: what a payment service kept of a payout.
CREATE OR REPLACE FUNCTION north_star_internal.bank_match_make(released uuid, company uuid, account uuid, currency text, parts jsonb,
  may_differ boolean, invocation uuid, together uuid[], undone jsonb) RETURNS platform.bank_match_sets
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s platform.bank_match_sets; m record; l platform.bank_lines; rule jsonb; most bigint; counter platform.ledger_accounts;
  gap bigint; line_of uuid; line_day date; entry uuid; pair uuid; minor smallint; after integer; BEGIN
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = currency;
  rule := north_star_internal.bank_match_rule(released, company, account);
  after := coalesce((rule->>'after')::integer, 5);
  -- Each line stands on this account, and the parts tell all that is left of it.
  FOR m IN SELECT p.line, sum(p.amount) AS amount FROM jsonb_to_recordset(parts) AS q("lineId" uuid, amount bigint)
      CROSS JOIN LATERAL (VALUES (q."lineId", q.amount)) p(line, amount) GROUP BY 1 ORDER BY 1 LOOP
    SELECT * INTO l FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code, x.line_id)
      = (t, e, company, account, currency, m.line) AND x.live;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.lineUnavailable'; END IF;
    IF north_star_internal.bank_line_left(l.line_id) <> l.amount THEN RAISE EXCEPTION 'bank.lineTaken'; END IF;
    IF l.amount <> m.amount THEN
      IF gap IS NOT NULL THEN RAISE EXCEPTION 'bank.differenceOneLine'; END IF;
      gap := l.amount - m.amount; line_of := l.line_id; line_day := l.day; END IF; END LOOP;
  FOR m IN SELECT q."entryId" AS entry, q."lineNumber" AS line, sum(q.amount) AS amount, max(b.day) AS day,
        max(r.period_end) AS period_end, bool_or(r.reconciliation_id IS NULL) AS free,
        min(b.day) FILTER (WHERE r.reconciliation_id IS NULL) AS first_free
      FROM jsonb_to_recordset(parts) AS q("lineId" uuid, "entryId" uuid, "lineNumber" integer, amount bigint)
      JOIN platform.bank_lines b ON (b.tenant_id, b.environment_id, b.line_id) = (t, e, q."lineId")
      LEFT JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.line_id) = (t, e, b.line_id) AND h.held
      LEFT JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (t, e, h.reconciliation_id)
      GROUP BY 1, 2 ORDER BY 1, 2 LOOP
    DECLARE j record; remains bigint; BEGIN
      SELECT x.accounting_date, x.entry_number, x.currency_code, x.source_type_id, x.record_id INTO j
        FROM platform.ledger_lines y JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
        WHERE (y.tenant_id, y.environment_id, y.company_id, y.account_id, y.entry_id, y.line_number) = (t, e, company, account, m.entry, m.line);
      IF NOT FOUND THEN RAISE EXCEPTION 'bank.entryUnavailable'; END IF;
      IF j.currency_code <> currency THEN RAISE EXCEPTION 'bank.currencyMismatch'; END IF;
      IF j.accounting_date > m.period_end OR j.accounting_date > m.first_free + after THEN RAISE EXCEPTION 'bank.entryAfterPeriod'; END IF;
      remains := north_star_internal.bank_entry_left(company, m.entry, m.line);
      IF remains = 0 THEN RAISE EXCEPTION 'bank.entryAlreadyMatched'; END IF;
      IF m.amount NOT BETWEEN least(remains, 0) AND greatest(remains, 0) OR m.amount = 0 THEN
        RAISE EXCEPTION 'bank.entryLeft: % % %', j.entry_number, round(abs(remains) / 10::numeric ^ minor, minor),
          round(abs(m.amount) / 10::numeric ^ minor, minor); END IF; END; END LOOP;
  -- A deposit's own row, shared with its void (FOR UPDATE there).
  PERFORM FROM platform.bank_deposits d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
      AND (d.entry_id IN (SELECT (p->>'entryId')::uuid FROM jsonb_array_elements(parts) p)
        OR d.void_entry_id IN (SELECT (p->>'entryId')::uuid FROM jsonb_array_elements(parts) p))
    ORDER BY d.deposit_id FOR SHARE;
  IF gap IS NOT NULL THEN
    most := greatest(north_star_internal.bank_match_most(rule, currency), 0);
    -- PAY-ONLINE-1: what a payment service kept of a payout passes the limit, as that payout itself says it.
    IF abs(gap) > most AND NOT north_star_internal.pay_told_gap(company, parts, gap) THEN
      RAISE EXCEPTION 'bank.partsDoNotAddUp: % %', round(abs(gap) / 10::numeric ^ minor, minor), round(most / 10::numeric ^ minor, minor); END IF;
    -- By the tick of who prepares the month nothing is written into the books (0378).
    IF NOT may_differ THEN RAISE EXCEPTION 'bank.differenceNeedsRight'; END IF;
    SELECT a.* INTO counter FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, rule#>>'{difference,account}')
        AND a.active AND k.role_class IN ('income', 'expense') AND k.control_subledger_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.differenceAccount: %', coalesce(rule#>>'{difference,account}', '-'); END IF;
    entry := north_star_internal.ledger_write_entry(released, company, 'manual', jsonb_build_object('civil', to_char(line_day, 'YYYY-MM-DD')), currency,
      jsonb_build_array(jsonb_build_object('accountId', account, 'side', CASE WHEN gap > 0 THEN 'D' ELSE 'C' END, 'amount', abs(gap)),
        jsonb_build_object('accountId', counter.account_id, 'side', CASE WHEN gap > 0 THEN 'C' ELSE 'D' END, 'amount', abs(gap))),
      jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.difference'), NULL);
    parts := parts || jsonb_build_array(jsonb_build_object('lineId', line_of, 'entryId', entry, 'lineNumber', 1, 'amount', gap)); END IF;
  -- Behind the writer's counter: whoever undoes one of these entries has done so, and it is
  -- seen, or waits and then sees this match. An undone entry is matched only together with
  -- its opposite: the bank shows the money and its return.
  IF undone IS NULL THEN undone := north_star_internal.bank_undone_at(company, ARRAY(SELECT (p->>'entryId')::uuid FROM jsonb_array_elements(parts) p)); END IF;
  FOR m IN SELECT p.entry_id, p.undo_id, EXISTS (SELECT FROM platform.bank_deposits d WHERE (d.tenant_id, d.environment_id) = (t, e)
          AND d.void_entry_id = p.undo_id) AS deposit, coalesce(p.undone_on <= r.until, true) AS nets
      FROM jsonb_to_recordset(undone) AS p(entry_id uuid, undo_id uuid, undone_on date)
      CROSS JOIN LATERAL (SELECT max(r.period_end) AS until FROM jsonb_array_elements(parts) q
        JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.line_id) = (t, e, (q->>'lineId')::uuid) AND h.held
        JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (t, e, h.reconciliation_id)) r
      WHERE EXISTS (SELECT FROM jsonb_array_elements(parts) q WHERE (q->>'entryId')::uuid IN (p.entry_id, p.undo_id))
        AND NOT (ARRAY[p.entry_id, p.undo_id] <@ (coalesce(together, '{}') || ARRAY(SELECT (q->>'entryId')::uuid FROM jsonb_array_elements(parts) q)))
        AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches y WHERE (y.tenant_id, y.environment_id) = (t, e)
          AND y.entry_id IN (p.entry_id, p.undo_id) AND y.live) LOOP
    IF m.nets AND m.deposit THEN RAISE EXCEPTION 'bank.depositVoided'; END IF;
    IF m.nets THEN RAISE EXCEPTION 'bank.entryReversed'; END IF; END LOOP;
  INSERT INTO platform.bank_match_sets (tenant_id, environment_id, company_id, match_set, account_id, currency_code, difference, difference_entry,
      principal_id, invocation_id)
    VALUES (t, e, company, gen_random_uuid(), account, currency, coalesce(gap, 0), entry,
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation) RETURNING * INTO s;
  INSERT INTO platform.bank_reconciliation_matches (tenant_id, environment_id, company_id, match_set, line_id, entry_id, entry_line, amount, invocation_id)
    SELECT t, e, company, s.match_set, q."lineId", q."entryId", q."lineNumber", q.amount, invocation
      FROM jsonb_to_recordset(parts) AS q("lineId" uuid, "entryId" uuid, "lineNumber" integer, amount bigint);
  RETURN s; END $$;

-- ---------------------------------------------------------------------------
-- The listener. It knows an address, and learns a key and the connector; never a paper.
-- ---------------------------------------------------------------------------
CREATE FUNCTION platform.pay_listen_key(address uuid)
RETURNS TABLE (tenant_id uuid, environment_id uuid, company_id uuid, connector_id text, version integer, kek_id text, nonce bytea, ciphertext bytea, aad text, places jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.tenant_id, c.environment_id, c.company_id, c.connector_id, s.version, s.kek_id, s.nonce, s.ciphertext, s.aad, north_star_internal.pay_places()
    FROM platform.connections c JOIN platform.connection_secret_slots s USING (tenant_id, environment_id, company_id, connection_id)
   WHERE c.connection_id = address AND c.takes_payments_in IS NOT NULL AND c.status IN ('active','paused')
     AND s.slot = 'signing' AND s.retired_at IS NULL AND session_user = 'north_star_pay_listener'
$$;

-- How many signed messages came in this minute, this one with them.
CREATE FUNCTION north_star_internal.pay_knock(c platform.connections) RETURNS integer
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.pay_knocks AS n (tenant_id, environment_id, company_id, connection_id, minute, in_minute, last_kept_at)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, date_trunc('minute', clock_timestamp()), 1, clock_timestamp())
    ON CONFLICT (tenant_id, environment_id, company_id, connection_id) DO UPDATE SET
      in_minute = CASE WHEN n.minute = excluded.minute THEN n.in_minute + 1 ELSE 1 END, minute = excluded.minute, last_kept_at = excluded.last_kept_at
    RETURNING in_minute
$$;
-- A false one, for an address that exists. After sixty in a minute nothing is written until the
-- next; it never holds up a signed one, which has a count of its own.
CREATE FUNCTION platform.pay_message_refused(address uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections; BEGIN
  IF session_user <> 'north_star_pay_listener' THEN RAISE EXCEPTION 'pay.unavailable' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM platform.connections x WHERE x.connection_id = address AND x.takes_payments_in IS NOT NULL AND x.status IN ('active','paused');
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO platform.pay_knocks AS n (tenant_id, environment_id, company_id, connection_id, minute, refused, refused_in_minute, last_refused_at)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, date_trunc('minute', clock_timestamp()), 1, 1, clock_timestamp())
    ON CONFLICT (tenant_id, environment_id, company_id, connection_id) DO UPDATE SET refused = n.refused + 1, last_refused_at = excluded.last_refused_at,
      refused_in_minute = CASE WHEN date_trunc('minute', n.last_refused_at) = date_trunc('minute', excluded.last_refused_at) THEN n.refused_in_minute + 1 ELSE 1 END
    WHERE n.refused_in_minute < 60 OR date_trunc('minute', n.last_refused_at) IS DISTINCT FROM date_trunc('minute', excluded.last_refused_at); END $$;

-- 'kept' (also the second time), or 'later'. It says nothing of what it is about.
CREATE FUNCTION platform.pay_message_put(address uuid, message_number text, digest text, key_version text, said jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE c platform.connections; earlier platform.connection_inbox; k platform.pay_links; twice boolean := false; BEGIN
  IF session_user <> 'north_star_pay_listener' THEN RAISE EXCEPTION 'pay.unavailable' USING ERRCODE = '42501'; END IF;
  -- The company is the connection's own. What the message says of itself is never asked.
  SELECT * INTO c FROM platform.connections x WHERE x.connection_id = address AND x.takes_payments_in IS NOT NULL AND x.status IN ('active','paused') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'pay.unavailable' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(said) IS DISTINCT FROM 'object' OR said - ARRAY['kind','about','reference','account','trial','amount','currency'] <> '{}'
     OR coalesce(said->>'kind','') NOT IN ('paid','cameBack','payout','other') OR coalesce(said->>'about','') NOT IN ('page','payment')
     OR (said->>'kind' <> 'other' AND said->>'reference' IS NULL) THEN RAISE EXCEPTION 'pay.message'; END IF;
  IF north_star_internal.pay_knock(c) > 240 THEN RETURN 'later'; END IF;
  INSERT INTO platform.connection_inbox (tenant_id, environment_id, company_id, connection_id, endpoint, provider_event_id, body_digest, key_version, body)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, 'payments', message_number, digest, key_version, said)
    ON CONFLICT (connection_id, endpoint, provider_event_id) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO STRICT earlier FROM platform.connection_inbox x
      WHERE (x.connection_id, x.endpoint, x.provider_event_id) = (c.connection_id, 'payments', message_number);
    IF earlier.body_digest = digest THEN RETURN 'kept'; END IF;
    INSERT INTO platform.connection_inbox_conflicts (tenant_id, environment_id, company_id, inbox_id, body_digest)
      VALUES (c.tenant_id, c.environment_id, c.company_id, earlier.inbox_id, digest) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN 'kept'; END IF;
    twice := true; END IF;
  -- Which payouts there are is asked for now, not tomorrow; a message nobody knows does nothing.
  IF said->>'kind' = 'payout' THEN
    UPDATE platform.pay_knocks n SET payouts_next_at = least(n.payouts_next_at, clock_timestamp()) WHERE n.connection_id = c.connection_id; END IF;
  IF said->>'kind' IN ('payout','other') THEN RETURN 'kept'; END IF;
  -- What another company heard of this account before is nothing of this one's.
  IF north_star_internal.pay_known_elsewhere(c, said->>'about', said->>'reference') THEN RETURN 'kept'; END IF;
  IF said->>'about' = 'page' THEN
    UPDATE platform.pay_links x SET next_at = least(x.next_at, clock_timestamp())
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.at_service, x.reference) = (c.tenant_id, c.environment_id, c.company_id, north_star_internal.pay_at(c), said->>'reference') RETURNING * INTO k; END IF;
  -- A page of ours is asked itself; what it took is written from its answer.
  IF k.link_id IS NULL THEN
    INSERT INTO platform.pay_payments AS y (tenant_id, environment_id, company_id, connection_id, about, reference, said_amount, said_currency)
      VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, said->>'about', said->>'reference',
        CASE WHEN said->>'kind' = 'paid' THEN (said->>'amount')::bigint END, CASE WHEN said->>'kind' = 'paid' THEN said->>'currency' END)
      ON CONFLICT (tenant_id, environment_id, at_service, about, reference) DO UPDATE SET next_at = clock_timestamp(),
        said_amount = coalesce(y.said_amount, excluded.said_amount), said_currency = coalesce(y.said_currency, excluded.said_currency),
        differs = CASE WHEN y.differs IS NULL AND twice THEN 'messages' ELSE y.differs END WHERE y.company_id = excluded.company_id;
  ELSIF twice THEN
    UPDATE platform.pay_payments y SET differs = 'messages' WHERE y.link_id = k.link_id AND y.differs IS NULL; END IF;
  RETURN 'kept'; END $$;

-- ---------------------------------------------------------------------------
-- The worker: one ticket for one question to the service. No transaction is open meanwhile.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.pay_later(tries integer) RETURNS timestamptz
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT clock_timestamp() + least(interval '1 minute' * (2 ^ least(greatest(tries, 1) - 1, 10)), interval '6 hours')
$$;

-- What the paper says now ends a link by itself: less is left than it asks, or whose it is, its
-- currency or its stage changed; or its last day is over. Never for a changed note.
CREATE FUNCTION north_star_internal.pay_links_outdated() RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); one record; BEGIN
  FOR one IN WITH live AS MATERIALIZED (SELECT x.* FROM platform.pay_links x
        WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.state IN ('waiting','open') AND x.end_why IS NULL),
      now AS MATERIALIZED (SELECT g.company_id, g.entity_id, o.* FROM (SELECT l.company_id, l.entity_id, array_agg(DISTINCT l.record_id) AS records FROM live l GROUP BY 1, 2) g
        CROSS JOIN LATERAL north_star_internal.pay_papers_now(north_star_internal.pay_shape(
          (SELECT p.release_id FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e)), g.entity_id), g.company_id, g.records) o)
      SELECT w.* FROM (SELECT l.link_id, CASE WHEN l.open_until <= clock_timestamp() THEN 'until'
          WHEN o.is_open IS NOT TRUE OR (o.party, o.currency) IS DISTINCT FROM (l.party_id, l.currency) THEN 'changed'
          WHEN coalesce(o.remains, 0) < l.amount THEN 'less' END AS why
        FROM live l LEFT JOIN now o ON (o.company_id, o.entity_id, o.record) = (l.company_id, l.entity_id, l.record_id)) w
      WHERE w.why IS NOT NULL ORDER BY w.link_id LOOP
    -- Whoever holds it now is asking the service about it: the next round ends it.
    IF EXISTS (SELECT FROM platform.pay_links x WHERE x.link_id = one.link_id FOR UPDATE SKIP LOCKED) THEN
      PERFORM north_star_internal.pay_link_stop(one.link_id, one.why, NULL); END IF; END LOOP; END $$;

CREATE FUNCTION platform.pay_work_next() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  k platform.pay_links; y platform.pay_payments; o platform.pay_payouts; n platform.pay_knocks; c platform.connections; does text; one uuid := gen_random_uuid(); BEGIN
  IF session_user <> 'north_star_connector_worker' OR t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'pay.unavailable' USING ERRCODE = '42501'; END IF;
  PERFORM north_star_internal.pay_links_outdated();
  -- One that is ending ends when its last page is closed and its last money is paid out.
  FOR c IN SELECT x.* FROM platform.connections x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.payments_end_by IS NOT NULL AND x.status IN ('active','paused')
      ORDER BY x.connection_id FOR UPDATE SKIP LOCKED LOOP
    PERFORM north_star_internal.pay_connection_finish(c); END LOOP;
  -- The account is connected again: the pages that were left open there are asked about, and closed.
  UPDATE platform.pay_links x SET next_at = clock_timestamp() FROM platform.connections v WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.state IN ('waiting','open')
    AND x.next_at IS NULL AND v.connection_id = north_star_internal.pay_connection_now(x.company_id, x.at_service) AND v.status IN ('active','paused');
  LOOP
    SELECT x.* INTO k FROM platform.pay_links x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.next_at <= clock_timestamp()
        AND (x.lease_until IS NULL OR x.lease_until < clock_timestamp())
      ORDER BY x.next_at, x.link_id FOR UPDATE SKIP LOCKED LIMIT 1;
    EXIT WHEN NOT FOUND;
    SELECT * INTO STRICT c FROM platform.connections x WHERE x.connection_id = north_star_internal.pay_connection_now(k.company_id, k.at_service);
    IF c.status = 'revoked' THEN
      -- The owner went on knowingly: nobody asks there any more, and it is not said to be closed.
      UPDATE platform.pay_links x SET next_at = NULL, ticket = NULL, ticket_does = NULL, lease_until = NULL WHERE x.link_id = k.link_id; CONTINUE; END IF;
    -- A paused connection opens no page.
    IF c.status <> 'active' AND k.state = 'waiting' AND k.tries = 0 THEN
      PERFORM north_star_internal.pay_link_stop(k.link_id, 'connection', NULL); CONTINUE; END IF;
    does := CASE WHEN k.state = 'waiting' AND k.tries = 0 THEN 'open' WHEN k.state = 'waiting' THEN 'again'
      WHEN k.state IN ('open','paid') AND k.end_why IS NOT NULL THEN 'end' ELSE 'page' END;
    UPDATE platform.pay_links x SET ticket = one, ticket_does = does, lease_until = clock_timestamp() + interval '2 minutes', tries = x.tries + 1
      WHERE x.link_id = k.link_id;
    RETURN jsonb_build_object('ticket', one, 'do', does, 'connector', c.connector_id, 'connection', c.connection_id, 'company', c.company_id,
      'key', k.link_id, 'reference', k.reference, 'amount', k.amount::text, 'currency', k.currency, 'paper', k.paper,
      'until', to_char(k.open_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'closing', k.end_why IS NOT NULL OR c.status <> 'active',
      'places', north_star_internal.pay_places()); END LOOP;
  SELECT x.* INTO y FROM platform.pay_payments x JOIN platform.connections v ON v.connection_id = north_star_internal.pay_connection_now(x.company_id, x.at_service)
    WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.next_at <= clock_timestamp()
      AND (x.lease_until IS NULL OR x.lease_until < clock_timestamp()) AND v.status IN ('active','paused')
      -- Of one that is ending: what was paid on a page of ours, and what a payout names. Nothing new.
      AND (v.payments_end_by IS NULL OR x.link_id IS NOT NULL OR EXISTS (SELECT FROM platform.pay_payout_parts r WHERE (r.tenant_id, r.environment_id, r.company_id, r.at_service)
        = (x.tenant_id, x.environment_id, x.company_id, x.at_service) AND x.about = 'payment' AND x.reference IN (r.reference, r.of_payment)))
    ORDER BY x.next_at, x.payment_id FOR UPDATE OF x SKIP LOCKED LIMIT 1;
  IF FOUND THEN
    SELECT * INTO STRICT c FROM platform.connections x WHERE x.connection_id = north_star_internal.pay_connection_now(y.company_id, y.at_service);
    UPDATE platform.pay_payments x SET ticket = one, lease_until = clock_timestamp() + interval '2 minutes', tries = x.tries + 1 WHERE x.payment_id = y.payment_id;
    RETURN jsonb_build_object('ticket', one, 'do', CASE y.about WHEN 'page' THEN 'strange' ELSE 'payment' END, 'connector', c.connector_id,
      'connection', c.connection_id, 'company', c.company_id, 'reference', y.reference, 'places', north_star_internal.pay_places()); END IF;

  SELECT x.* INTO o FROM platform.pay_payouts x JOIN platform.connections v ON v.connection_id = north_star_internal.pay_connection_now(x.company_id, x.at_service)
    WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.next_at <= clock_timestamp()
      AND (x.lease_until IS NULL OR x.lease_until < clock_timestamp()) AND v.status IN ('active','paused')
    ORDER BY x.next_at, x.payout_id FOR UPDATE OF x SKIP LOCKED LIMIT 1;
  IF FOUND THEN
    SELECT * INTO STRICT c FROM platform.connections x WHERE x.connection_id = north_star_internal.pay_connection_now(o.company_id, o.at_service);
    UPDATE platform.pay_payouts x SET ticket = one, lease_until = clock_timestamp() + interval '2 minutes', tries = x.tries + 1 WHERE x.payout_id = o.payout_id;
    RETURN jsonb_build_object('ticket', one, 'do', 'payout', 'connector', c.connector_id,
      'connection', c.connection_id, 'company', c.company_id, 'reference', o.reference, 'places', north_star_internal.pay_places()); END IF;

  -- The days' round. The last week is asked for again each time: a payout may be told late.
  INSERT INTO platform.pay_knocks (tenant_id, environment_id, company_id, connection_id, minute)
    SELECT v.tenant_id, v.environment_id, v.company_id, v.connection_id, date_trunc('minute', clock_timestamp()) FROM platform.connections v
      WHERE (v.tenant_id, v.environment_id) = (t, e) AND v.takes_payments_in IS NOT NULL AND v.status = 'active'
        AND NOT EXISTS (SELECT FROM platform.pay_knocks x WHERE x.connection_id = v.connection_id)
    ON CONFLICT DO NOTHING;
  SELECT x.* INTO n FROM platform.pay_knocks x JOIN platform.connections v USING (tenant_id, environment_id, company_id, connection_id)
    WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.payouts_next_at <= clock_timestamp()
      AND (x.payouts_lease IS NULL OR x.payouts_lease < clock_timestamp()) AND v.status IN ('active','paused')
    ORDER BY x.payouts_next_at, x.connection_id FOR UPDATE OF x SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO STRICT c FROM platform.connections x WHERE x.connection_id = n.connection_id;
  UPDATE platform.pay_knocks x SET payouts_ticket = one, payouts_lease = clock_timestamp() + interval '2 minutes', payouts_tries = x.payouts_tries + 1
    WHERE x.connection_id = n.connection_id;
  RETURN jsonb_build_object('ticket', one, 'do', 'payouts', 'connector', c.connector_id, 'connection', c.connection_id, 'company', c.company_id,
    -- Since the account was asked last, by whichever connection of this company, less a week; never for
    -- the time before its first connection of the account was made. Where the account stood in another
    -- company before, never for the time before this connection was made.
    'since', (SELECT to_char(greatest(q.first, coalesce(n.payouts_from, q.asked, q.first) - interval '7 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      FROM (SELECT CASE WHEN north_star_internal.pay_stood_elsewhere(c) THEN c.created_at ELSE min(v.created_at) END AS first, max(x.payouts_from) AS asked
        FROM platform.connections v LEFT JOIN platform.pay_knocks x ON x.connection_id = v.connection_id
        WHERE (v.tenant_id, v.environment_id, v.company_id) = (t, e, c.company_id) AND v.takes_payments_in IS NOT NULL AND v.enabled_by IS NOT NULL
          AND north_star_internal.pay_at(v) = north_star_internal.pay_at(c)) q),
    'places', north_star_internal.pay_places()); END $$;

CREATE FUNCTION north_star_internal.pay_sum(returns jsonb) RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT coalesce(sum((q->>'amount')::bigint), 0)::bigint FROM jsonb_array_elements($1) q $$;
-- One payment as the service itself says it. The first word it confirms stands; another word
-- later is shown to a person and changes nothing.
CREATE FUNCTION north_star_internal.pay_payment_put(c platform.connections, link platform.pay_links, said jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE y platform.pay_payments; of_link uuid := link.link_id; wrong text; back jsonb := coalesce(said->'returns', '[]'); new_back jsonb; here text := north_star_internal.pay_at(c); BEGIN
  -- Of the time when the account stood in another company: nothing of it is kept here but that.
  IF of_link IS NULL AND north_star_internal.pay_from_before(c, said) THEN
    UPDATE platform.pay_payments x SET state = 'none', differs = 'before', said_amount = NULL, said_currency = NULL, trouble = NULL, next_at = NULL, ticket = NULL, lease_until = NULL
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.at_service, x.about, x.reference) = (c.tenant_id, c.environment_id, c.company_id, here, 'payment', said->>'reference') AND x.state <> 'confirmed';
    RETURN 'before'; END IF;
  IF of_link IS NULL AND said->>'page' IS NOT NULL THEN
    SELECT x.link_id INTO of_link FROM platform.pay_links x WHERE (x.tenant_id, x.environment_id, x.company_id, x.at_service, x.reference)
      = (c.tenant_id, c.environment_id, c.company_id, here, said->>'page'); END IF;
  INSERT INTO platform.pay_payments (tenant_id, environment_id, company_id, connection_id, link_id, about, reference)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, of_link, 'payment', said->>'reference')
    ON CONFLICT (tenant_id, environment_id, at_service, about, reference) DO NOTHING;
  SELECT * INTO STRICT y FROM platform.pay_payments x WHERE (x.tenant_id, x.environment_id, x.at_service, x.about, x.reference)
    = (c.tenant_id, c.environment_id, here, 'payment', said->>'reference') FOR UPDATE;
  -- Another company was quicker by a moment.
  IF y.company_id <> c.company_id THEN RETURN 'before'; END IF;
  IF y.link_id IS NULL AND of_link IS NOT NULL THEN
    UPDATE platform.pay_payments x SET link_id = of_link WHERE x.payment_id = y.payment_id; END IF;
  -- Heard by the payment alone: its page is asked too. Whoever holds the page now asks it already;
  -- the locks are always the link before the payment, so nobody waits here.
  IF link.link_id IS NULL AND of_link IS NOT NULL THEN
    UPDATE platform.pay_links x SET next_at = clock_timestamp() WHERE x.state <> 'paid'
      AND x.link_id = (SELECT o.link_id FROM platform.pay_links o WHERE o.link_id = of_link FOR UPDATE SKIP LOCKED); END IF;
  wrong := CASE WHEN lower(said->>'account') IS DISTINCT FROM lower(c.account_ref) THEN 'account'
    WHEN y.said_amount IS NOT NULL AND (y.said_amount, y.said_currency) IS DISTINCT FROM ((said->>'amount')::bigint, said->>'currency') THEN 'message' END;
  IF y.state = 'confirmed' AND (y.amount, y.currency) = ((said->>'amount')::bigint, said->>'currency') AND wrong IS DISTINCT FROM 'account' AND back @> y.returns THEN
    SELECT jsonb_agg(q.one ORDER BY q.n) INTO new_back FROM jsonb_array_elements(back) WITH ORDINALITY q(one, n)
      WHERE NOT y.returns @> jsonb_build_array(q.one); END IF;
  IF y.state = 'confirmed' THEN
    UPDATE platform.pay_payments x SET fee = coalesce(x.fee, (said->>'fee')::bigint), trouble = NULL, next_at = NULL, ticket = NULL, lease_until = NULL,
        differs = coalesce(x.differs, CASE WHEN said->>'state' <> 'taken' OR (x.amount, x.currency, x.trial)
          IS DISTINCT FROM ((said->>'amount')::bigint, said->>'currency', (said->>'trial')::boolean) OR NOT back @> x.returns THEN 'later' END, wrong),
        -- What was heard before stands, in its order; what is new comes behind it.
        returns = CASE WHEN new_back IS NULL THEN x.returns ELSE x.returns || new_back END,
        returned = x.returned + coalesce(north_star_internal.pay_sum(new_back), 0)
      WHERE x.payment_id = y.payment_id;
  ELSIF said->>'state' = 'taken' THEN
    UPDATE platform.pay_payments x SET state = 'confirmed', confirmed_at = clock_timestamp(), amount = (said->>'amount')::bigint, currency = said->>'currency',
        paid_at = (said->>'at')::timestamptz, fee = (said->>'fee')::bigint, trial = (said->>'trial')::boolean,
        returns = back, returned = north_star_internal.pay_sum(back), differs = coalesce(x.differs, wrong), trouble = NULL, next_at = NULL, ticket = NULL, lease_until = NULL WHERE x.payment_id = y.payment_id;
  ELSE
    -- On its way: asked again. Not taken: it never was money.
    UPDATE platform.pay_payments x SET state = CASE said->>'state' WHEN 'failed' THEN 'none' ELSE 'heard' END, trouble = NULL,
        next_at = CASE said->>'state' WHEN 'failed' THEN NULL ELSE clock_timestamp() + interval '1 hour' END, ticket = NULL, lease_until = NULL
      WHERE x.payment_id = y.payment_id; END IF;
  RETURN said->>'state'; END $$;

-- One payout as the service itself says it, once it is sent. Its parts are kept as they are
-- said; a payment nobody told of yet is asked for by itself. Another answer later is shown to a
-- person and changes nothing. The caller holds the connection, so two payouts are never read at once.
CREATE FUNCTION north_star_internal.pay_payout_put(c platform.connections, o platform.pay_payouts, said jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE wrong text; now_digest text; here text := north_star_internal.pay_at(c); names text[]; others text[] := '{}'; BEGIN
  -- What counts of it: how much, in which currency, of which account, and its parts in whatever order.
  -- Not the moment: a service may put the day of arrival right.
  now_digest := md5(jsonb_build_object('net', said->>'net', 'currency', said->>'currency', 'account', lower(said->>'account'), 'trial', said->'trial',
    'parts', (SELECT jsonb_agg(q.value ORDER BY q.value::text) FROM jsonb_array_elements(said->'parts') q))::text);
  IF o.state = 'sent' OR said->>'state' <> 'sent' THEN
    UPDATE platform.pay_payouts x SET trouble = NULL, ticket = NULL, lease_until = NULL,
        state = CASE WHEN x.state = 'sent' THEN x.state WHEN said->>'state' = 'failed' THEN 'failed' ELSE 'heard' END,
        differs = CASE WHEN x.state = 'sent' AND (said->>'state' <> 'sent' OR x.digest <> now_digest) THEN coalesce(x.differs, 'later') ELSE x.differs END,
        next_at = CASE WHEN x.state <> 'sent' AND said->>'state' = 'pending' THEN clock_timestamp() + interval '6 hours' END WHERE x.payout_id = o.payout_id;
    RETURN said->>'state'; END IF;
  -- Two connections of two companies: one after the other. What another company brought here, and what was
  -- sent before this company had the account, is none of its payouts.
  PERFORM pg_advisory_xact_lock(hashtextextended('pay-payout/'||c.tenant_id||'/'||c.environment_id||'/'||here||'/'||o.reference, 0));
  IF EXISTS (SELECT FROM platform.pay_payouts x WHERE (x.tenant_id, x.environment_id, x.at_service, x.reference, x.state) = (c.tenant_id, c.environment_id, here, o.reference, 'sent')
       AND x.differs IS DISTINCT FROM 'before' AND x.company_id <> c.company_id)
     OR ((said->>'at')::timestamptz < date_trunc('second', c.created_at) AND o.connection_id = c.connection_id AND north_star_internal.pay_stood_elsewhere(c)) THEN
    UPDATE platform.pay_payouts x SET state = 'none', trouble = NULL, next_at = NULL, ticket = NULL, lease_until = NULL WHERE x.payout_id = o.payout_id;
    RETURN 'none'; END IF;
  -- What is of another account is nothing of this company's.
  IF lower(said->>'account') = lower(c.account_ref) THEN
    names := ARRAY(SELECT DISTINCT w.name FROM jsonb_array_elements(said->'parts') q
      CROSS JOIN LATERAL (SELECT CASE q.value->>'kind' WHEN 'payment' THEN q.value->>'reference' ELSE q.value->>'of' END AS name) w WHERE w.name IS NOT NULL ORDER BY w.name);
    INSERT INTO platform.pay_payments (tenant_id, environment_id, company_id, connection_id, about, reference)
      SELECT c.tenant_id, c.environment_id, c.company_id, c.connection_id, 'payment', q FROM unnest(names) q ORDER BY q
      ON CONFLICT (tenant_id, environment_id, at_service, about, reference) DO NOTHING;
    others := ARRAY(SELECT y.reference FROM platform.pay_payments y WHERE (y.tenant_id, y.environment_id, y.at_service, y.about) = (c.tenant_id, c.environment_id, here, 'payment')
      AND y.reference = ANY (names) AND y.company_id <> c.company_id); END IF;
  SELECT CASE WHEN lower(said->>'account') IS DISTINCT FROM lower(c.account_ref) THEN 'account' WHEN cardinality(others) > 0 THEN 'before' WHEN NOT (said->>'currency' = ANY (c.takes_payments_in)) THEN 'currency'
      WHEN bool_or(q.value->>'kind' = 'other') THEN 'other' WHEN bool_or(q.value->>'kind' = 'held') THEN 'held'
      WHEN coalesce(sum((q.value->>'gross')::bigint - (q.value->>'fee')::bigint), 0) <> (said->>'net')::bigint THEN 'sum'
      WHEN count(*) FILTER (WHERE q.value->>'kind' = 'payment') <> count(DISTINCT q.value->>'reference') FILTER (WHERE q.value->>'kind' = 'payment')
        OR bool_or(q.value->>'kind' = 'payment' AND EXISTS (SELECT FROM platform.pay_payout_parts r
          WHERE (r.tenant_id, r.environment_id, r.company_id, r.at_service) = (c.tenant_id, c.environment_id, c.company_id, here)
            AND r.kind = 'payment' AND r.reference = q.value->>'reference')) THEN 'again' END
    INTO wrong FROM jsonb_array_elements(said->'parts') q;
  UPDATE platform.pay_payouts x SET state = 'sent', net = (said->>'net')::bigint, currency = said->>'currency', sent_at = (said->>'at')::timestamptz,
      trial = (said->>'trial')::boolean, digest = now_digest, differs = wrong, trouble = NULL, next_at = NULL, ticket = NULL, lease_until = NULL WHERE x.payout_id = o.payout_id;
  INSERT INTO platform.pay_payout_parts (tenant_id, environment_id, company_id, payout_id, part, connection_id, kind, reference, of_payment, gross, fee)
    SELECT c.tenant_id, c.environment_id, c.company_id, o.payout_id, q.ordinality, c.connection_id, q.value->>'kind', q.value->>'reference', q.value->>'of',
        (q.value->>'gross')::bigint, (q.value->>'fee')::bigint FROM jsonb_array_elements(said->'parts') WITH ORDINALITY q
      -- Of a part that another company heard of, nothing stands here.
      WHERE coalesce(q.value->>'of', q.value->>'reference') <> ALL (others);
  -- What a return is of is asked about once more: how much of it went back is said there.
  IF wrong IS DISTINCT FROM 'account' THEN
    UPDATE platform.pay_payments x SET next_at = clock_timestamp() WHERE (x.tenant_id, x.environment_id, x.company_id, x.at_service) = (c.tenant_id, c.environment_id, c.company_id, here)
      AND x.about = 'payment' AND x.state = 'confirmed' AND x.reference IN (SELECT q.value->>'of' FROM jsonb_array_elements(said->'parts') q WHERE q.value->>'kind' = 'return'); END IF;
  RETURN 'sent'; END $$;

-- What the service answered, under the ticket of that one question; a ticket is used once.
--   {"trouble": "away" | "refused" | "answer"}   nothing was learnt
--   {"page": {...} | null}                       what became of a page; null: not known there
--   {"payment": {...} | null}
--   {"payout": {...} | null}
--   {"payouts": ["reference", ...]}              every one since the day that was asked for
CREATE FUNCTION platform.pay_work_told(ticket_used uuid, said jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  k platform.pay_links; y platform.pay_payments; o platform.pay_payouts; n platform.pay_knocks; c platform.connections; one jsonb; seen jsonb := said->'page'; took boolean := false;
  does text; wrong boolean; next_state text; said_now text; coming boolean := false; BEGIN
  IF session_user <> 'north_star_connector_worker' OR t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'pay.unavailable' USING ERRCODE = '42501'; END IF;
  SELECT * INTO y FROM platform.pay_payments x WHERE (x.tenant_id, x.environment_id, x.ticket) = (t, e, ticket_used) FOR UPDATE;
  IF FOUND THEN
    SELECT * INTO STRICT c FROM platform.connections x WHERE x.connection_id = north_star_internal.pay_connection_now(y.company_id, y.at_service);
    -- It was asked before the connection was ended, and another company has the account by now.
    IF north_star_internal.pay_taken_over(c) THEN
      UPDATE platform.pay_payments x SET ticket = NULL, lease_until = NULL WHERE x.payment_id = y.payment_id; RETURN 'ended'; END IF;
    IF y.about = 'payment' AND jsonb_typeof(said->'payment') = 'object' THEN
      IF said#>>'{payment,reference}' IS DISTINCT FROM y.reference THEN RAISE EXCEPTION 'pay.answer'; END IF;
      RETURN north_star_internal.pay_payment_put(c, NULL, said->'payment'); END IF;
    IF y.about = 'page' AND jsonb_typeof(seen) = 'object' THEN
      IF seen->>'reference' IS DISTINCT FROM y.reference THEN RAISE EXCEPTION 'pay.answer'; END IF;
      FOR one IN SELECT value FROM jsonb_array_elements(seen->'payments') LOOP
        PERFORM north_star_internal.pay_payment_put(c, NULL, one || jsonb_build_object('page', seen->'reference')); took := true; END LOOP;
      -- Its payments stand by themselves now; a page of somebody else with none is nothing here.
      UPDATE platform.pay_payments x SET state = 'none', trouble = NULL, next_at = NULL, ticket = NULL, lease_until = NULL WHERE x.payment_id = y.payment_id;
      RETURN CASE WHEN took THEN 'taken' ELSE 'none' END; END IF;
    UPDATE platform.pay_payments x SET ticket = NULL, lease_until = NULL, trouble = coalesce(said->>'trouble', 'notKnown'),
        next_at = CASE WHEN said->>'trouble' IS NULL THEN clock_timestamp() + interval '1 day' ELSE north_star_internal.pay_later(x.tries) END
      WHERE x.payment_id = y.payment_id;
    RETURN 'later'; END IF;

  -- The connection before its links and payouts, as whoever ends it takes them.
  SELECT x.* INTO c FROM platform.connections x JOIN platform.pay_payouts v ON x.connection_id = north_star_internal.pay_connection_now(v.company_id, v.at_service)
    WHERE (v.tenant_id, v.environment_id, v.ticket) = (t, e, ticket_used) FOR UPDATE OF x;
  SELECT * INTO o FROM platform.pay_payouts x WHERE (x.tenant_id, x.environment_id, x.ticket) = (t, e, ticket_used) FOR UPDATE;
  IF FOUND THEN
    IF north_star_internal.pay_taken_over(c) THEN
      UPDATE platform.pay_payouts x SET ticket = NULL, lease_until = NULL WHERE x.payout_id = o.payout_id; RETURN 'ended'; END IF;
    IF jsonb_typeof(said->'payout') = 'object' THEN
      IF said#>>'{payout,reference}' IS DISTINCT FROM o.reference THEN RAISE EXCEPTION 'pay.answer'; END IF;
      RETURN north_star_internal.pay_payout_put(c, o, said->'payout'); END IF;
    UPDATE platform.pay_payouts x SET ticket = NULL, lease_until = NULL, trouble = coalesce(said->>'trouble', 'notKnown'),
        next_at = CASE WHEN said->>'trouble' IS NULL THEN clock_timestamp() + interval '1 day' ELSE north_star_internal.pay_later(x.tries) END
      WHERE x.payout_id = o.payout_id;
    RETURN 'later'; END IF;
  SELECT x.* INTO c FROM platform.connections x JOIN platform.pay_knocks v ON v.connection_id = x.connection_id
    WHERE (v.tenant_id, v.environment_id, v.payouts_ticket) = (t, e, ticket_used) FOR SHARE OF x;
  SELECT * INTO n FROM platform.pay_knocks x WHERE (x.tenant_id, x.environment_id, x.payouts_ticket) = (t, e, ticket_used) FOR UPDATE;
  IF FOUND THEN
    IF jsonb_typeof(said->'payouts') = 'array' AND NOT north_star_internal.pay_taken_over(c) THEN
      -- One that is known already is read once more: the bank may have sent it back.
      INSERT INTO platform.pay_payouts AS x (tenant_id, environment_id, company_id, connection_id, reference)
        SELECT DISTINCT n.tenant_id, n.environment_id, n.company_id, n.connection_id, q FROM jsonb_array_elements_text(said->'payouts') q
          WHERE NOT EXISTS (SELECT FROM platform.pay_payouts z WHERE (z.tenant_id, z.environment_id, z.at_service, z.reference, z.state) = (t, e, north_star_internal.pay_at(c), q, 'sent')
            AND z.differs IS DISTINCT FROM 'before' AND z.company_id <> n.company_id) ORDER BY q
        ON CONFLICT (tenant_id, environment_id, company_id, at_service, reference) DO UPDATE SET next_at = clock_timestamp();
      UPDATE platform.pay_knocks x SET payouts_from = clock_timestamp(), payouts_next_at = clock_timestamp() + interval '1 day', payouts_tries = 0,
        payouts_trouble = NULL, payouts_ticket = NULL, payouts_lease = NULL WHERE x.connection_id = n.connection_id;
    ELSE
      UPDATE platform.pay_knocks x SET payouts_next_at = north_star_internal.pay_later(x.payouts_tries), payouts_trouble = coalesce(said->>'trouble', 'answer'),
        payouts_ticket = NULL, payouts_lease = NULL WHERE x.connection_id = n.connection_id; END IF;
    RETURN 'payouts'; END IF;

  SELECT x.* INTO c FROM platform.connections x JOIN platform.pay_links v ON x.connection_id = north_star_internal.pay_connection_now(v.company_id, v.at_service)
    WHERE (v.tenant_id, v.environment_id, v.ticket) = (t, e, ticket_used) FOR UPDATE OF x;
  SELECT * INTO k FROM platform.pay_links x WHERE (x.tenant_id, x.environment_id, x.ticket) = (t, e, ticket_used) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'pay.ticketGone'; END IF;
  does := k.ticket_does;
  IF north_star_internal.pay_taken_over(c) THEN
    UPDATE platform.pay_links x SET ticket = NULL, ticket_does = NULL, lease_until = NULL WHERE x.link_id = k.link_id; RETURN 'ended'; END IF;
  IF jsonb_typeof(seen) = 'object' THEN
    IF k.reference IS NOT NULL AND seen->>'reference' IS DISTINCT FROM k.reference THEN RAISE EXCEPTION 'pay.answer'; END IF;
    FOR one IN SELECT value FROM jsonb_array_elements(seen->'payments') LOOP
      said_now := north_star_internal.pay_payment_put(c, k, one);
      took := took OR said_now = 'taken'; coming := coming OR said_now = 'pending'; END LOOP;
    -- Another account, or a trial on a connection for real money: never shown to a payer.
    wrong := lower(seen->>'account') IS DISTINCT FROM lower(c.account_ref) OR (seen->>'trial')::boolean;
    next_state := CASE WHEN took THEN 'paid' WHEN k.state IN ('closed','paid') THEN k.state -- Money on its way may still come, or fail and leave the page open: it is not closed yet.
      WHEN seen->>'state' = 'closed' AND NOT coming THEN 'closed' ELSE 'open' END;
    UPDATE platform.pay_links x SET reference = seen->>'reference', page = coalesce(x.page, seen->>'address'), state = next_state,
        settled_at = CASE WHEN next_state = 'open' THEN NULL ELSE coalesce(x.settled_at, clock_timestamp()) END,
        end_why = coalesce(x.end_why, CASE WHEN wrong AND next_state = 'open' THEN 'differs' WHEN next_state = 'paid' AND seen->>'state' = 'open' THEN 'paid' END),
        end_at = coalesce(x.end_at, CASE WHEN (wrong AND next_state = 'open') OR (next_state = 'paid' AND seen->>'state' = 'open') THEN clock_timestamp() END),
        trouble = CASE WHEN next_state = 'open' AND seen->>'state' = 'paid' AND NOT coming THEN 'answer' END, tries = 1, ticket = NULL, ticket_does = NULL, lease_until = NULL,
        -- It took money and is open there still: the service is asked to close it, until its last day.
        next_at = CASE WHEN next_state = 'paid' AND seen->>'state' = 'open' AND x.open_until > clock_timestamp()
            THEN clock_timestamp() + CASE does WHEN 'end' THEN interval '15 minutes' ELSE interval '0' END
          WHEN next_state <> 'open' THEN NULL WHEN coming THEN clock_timestamp() + interval '1 hour'
          -- Paid, it says, and names no payment; or asked to be closed, and still open: soon again.
          WHEN seen->>'state' = 'paid' OR does = 'end' THEN clock_timestamp() + interval '15 minutes'
          WHEN x.end_why IS NOT NULL OR wrong THEN clock_timestamp()
          ELSE least(clock_timestamp() + interval '1 day', x.open_until) END
      WHERE x.link_id = k.link_id;
  ELSIF said->>'trouble' IS NULL AND does = 'again' THEN
    -- It never had the page: closed where it was to be closed, else opened under the same key.
    next_state := CASE WHEN k.end_why IS NOT NULL OR c.status <> 'active' THEN 'closed' ELSE 'waiting' END;
    UPDATE platform.pay_links x SET state = next_state, settled_at = CASE WHEN next_state = 'closed' THEN clock_timestamp() END, trouble = NULL,
        tries = 0, next_at = CASE WHEN next_state = 'waiting' THEN clock_timestamp() END, ticket = NULL, ticket_does = NULL, lease_until = NULL
      WHERE x.link_id = k.link_id;
  ELSE
    -- A service that says no to opening made no page. Any other trouble leaves it counting.
    -- Nor is a page open that the service does not know any more, once its last day is over.
    next_state := CASE WHEN does = 'open' AND said->>'trouble' = 'refused' THEN 'closed'
      WHEN k.state = 'open' AND said->>'trouble' IS NULL AND k.open_until <= clock_timestamp() THEN 'closed' ELSE k.state END;
    UPDATE platform.pay_links x SET state = next_state, settled_at = CASE WHEN next_state IN ('closed','paid') THEN coalesce(x.settled_at, clock_timestamp()) END,
        trouble = coalesce(said->>'trouble', 'notKnown'), ticket = NULL, ticket_does = NULL, lease_until = NULL,
        next_at = CASE WHEN next_state = 'paid' AND x.end_why IS NOT NULL AND said->>'trouble' IS NOT NULL AND x.open_until > clock_timestamp() THEN north_star_internal.pay_later(x.tries)
          WHEN next_state IN ('closed','paid') THEN NULL WHEN said->>'trouble' IS NULL THEN clock_timestamp() + interval '1 day'
          ELSE north_star_internal.pay_later(x.tries) END
      WHERE x.link_id = k.link_id; END IF;
  PERFORM north_star_internal.pay_connection_finish(c);
  RETURN next_state; END $$;

-- ---------------------------------------------------------------------------
-- Rights. Nothing to PUBLIC; the owner's list stands on top of the packet's record.
-- ---------------------------------------------------------------------------
DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('platform','north_star_internal') AND left(p.proname, 4) = 'pay_' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.pay_connection_add(uuid,text,integer,text,text[]), platform.pay_connection_end(uuid,uuid,bigint,boolean), platform.pay_connection_end_review(uuid,uuid),
  platform.pay_link_review(uuid,text,uuid), platform.pay_link_open(uuid,text,uuid,bigint,uuid,bigint,timestamptz,uuid,uuid,uuid,bigint),
  platform.pay_link_end(uuid,uuid), platform.pay_link_did(uuid,uuid), platform.pay_link_told(uuid,uuid),
  platform.pay_book_review(uuid,uuid), platform.pay_book_fitting(uuid), platform.pay_book_hold(uuid,uuid[],boolean), platform.pay_book_done(uuid,uuid,text,uuid,uuid),
  platform.pay_return_review(uuid,uuid), platform.pay_return_hold(uuid,uuid), platform.pay_return_plan(uuid,uuid,text), platform.pay_return_done(uuid,uuid,bigint,text,uuid),
  platform.pay_payout_review(uuid,uuid,uuid), platform.pay_told_kept(uuid,uuid,bigint,uuid[])
  TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.pay_source_payments(uuid,uuid,bigint,boolean), north_star_internal.pay_source_payouts(uuid,uuid,bigint,boolean),
  north_star_internal.pay_source_papers(uuid,text) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.pay_listen_key(uuid), platform.pay_message_refused(uuid), platform.pay_message_put(uuid,text,text,text,jsonb)
  TO north_star_pay_listener;
GRANT EXECUTE ON FUNCTION platform.pay_work_next(), platform.pay_work_told(uuid,jsonb) TO north_star_connector_worker;
