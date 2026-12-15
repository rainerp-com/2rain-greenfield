-- Append-only receipt settlement history for matching. This migration does
-- not add an issuer to ledger_claimed_origins. A preview grants no authority.
CREATE TABLE platform.bill_clearing_claims (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  claim_id uuid NOT NULL DEFAULT gen_random_uuid(),
  entity_id text NOT NULL CHECK (entity_id<>''), record_id uuid NOT NULL,
  reason_code text NOT NULL CHECK (reason_code IN ('openItem.issue','openItem.void')),
  grant_id uuid NOT NULL UNIQUE, release_id uuid NOT NULL, original_entry_id uuid,
  claimed_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  inputs_digest text NOT NULL CHECK (inputs_digest ~ '^[0-9a-f]{64}$'),
  CHECK ((reason_code='openItem.void') = (original_entry_id IS NOT NULL)),
  PRIMARY KEY (tenant_id,environment_id,company_id,claim_id),
  UNIQUE (tenant_id,environment_id,company_id,entity_id,record_id,reason_code),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.ledger_companies,
  FOREIGN KEY (tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id)
);
CREATE TABLE platform.bill_clearing_settlements (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  settlement_id uuid NOT NULL DEFAULT gen_random_uuid(), claim_id uuid NOT NULL,
  movement_id uuid NOT NULL, bill_line_id uuid NOT NULL, currency_code text NOT NULL,
  -- Reject excess precision instead of letting a numeric typmod round the input.
  quantity numeric NOT NULL CHECK (abs(quantity)<1e20 AND quantity=trunc(quantity,18)),
  clearing_minor bigint NOT NULL, line_cost_minor bigint NOT NULL,
  price_variance_minor bigint NOT NULL, tax_variance_minor bigint NOT NULL,
  reversal_of uuid,
  PRIMARY KEY (tenant_id,environment_id,company_id,settlement_id),
  UNIQUE (tenant_id,environment_id,company_id,claim_id,bill_line_id),
  UNIQUE (tenant_id,environment_id,company_id,reversal_of),
  FOREIGN KEY (tenant_id,environment_id,company_id,claim_id) REFERENCES platform.bill_clearing_claims,
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.stock_clearing_entitlements,
  FOREIGN KEY (tenant_id,environment_id,company_id,reversal_of) REFERENCES platform.bill_clearing_settlements,
  CHECK (line_cost_minor=clearing_minor::numeric+price_variance_minor+tax_variance_minor),
  CHECK ((reversal_of IS NULL AND quantity>0 AND clearing_minor>=0 AND line_cost_minor>=tax_variance_minor AND tax_variance_minor>=0)
      OR (reversal_of IS NOT NULL AND quantity<0 AND clearing_minor<=0 AND line_cost_minor<=tax_variance_minor AND tax_variance_minor<=0))
);
CREATE INDEX bill_clearing_by_movement ON platform.bill_clearing_settlements
  (tenant_id,environment_id,company_id,movement_id) WHERE reversal_of IS NULL;

ALTER TABLE platform.bill_clearing_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.bill_clearing_claims FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.bill_clearing_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.bill_clearing_settlements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.bill_clearing_claims FROM PUBLIC,north_star_runtime,north_star_module_runtime;
REVOKE ALL ON platform.bill_clearing_settlements FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER bill_claim_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.bill_clearing_claims
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();
CREATE TRIGGER bill_settlement_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.bill_clearing_settlements
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();

-- A void negates a stored split, including a zero-cent share. Never reprice
-- it from today's open balance. A committed claim cannot acquire new lines.
CREATE FUNCTION north_star_internal.bill_settlement_origin() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE header platform.bill_clearing_claims; BEGIN
  SELECT * INTO header FROM platform.bill_clearing_claims h
    WHERE (h.tenant_id,h.environment_id,h.company_id,h.claim_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id);
  IF NOT FOUND OR header.claimed_xact<>pg_current_xact_id()
     OR (header.reason_code='openItem.void')<>(NEW.reversal_of IS NOT NULL) THEN
    RAISE EXCEPTION 'billClaim.claimInvalid'; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id,r.currency_code)=
            (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.movement_id,NEW.currency_code)) THEN
    RAISE EXCEPTION 'billClaim.entitlementUnavailable'; END IF;
  IF NEW.reversal_of IS NOT NULL AND NOT EXISTS (
    SELECT FROM platform.bill_clearing_settlements s
    JOIN platform.bill_clearing_claims original USING(tenant_id,environment_id,company_id,claim_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.settlement_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.reversal_of)
      AND s.reversal_of IS NULL
      AND (original.entity_id,original.record_id)=(header.entity_id,header.record_id)
      AND (s.movement_id,s.bill_line_id,s.currency_code)=(NEW.movement_id,NEW.bill_line_id,NEW.currency_code)
      AND (s.quantity,s.clearing_minor,s.line_cost_minor,s.price_variance_minor,s.tax_variance_minor)=
          (-NEW.quantity,-NEW.clearing_minor::numeric,-NEW.line_cost_minor::numeric,-NEW.price_variance_minor::numeric,-NEW.tax_variance_minor::numeric)
  ) THEN RAISE EXCEPTION 'billClaim.reversalMismatch'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_settlement_origin() FROM PUBLIC;
CREATE TRIGGER bill_settlement_origin BEFORE INSERT ON platform.bill_clearing_settlements
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.bill_settlement_origin();

-- The stock writer is still the only issuer. No bill may piggyback on its
-- authority. Until the bill writer and full reconciliation are installed
-- together, this admits no committed claims, even from a privileged fixture.
CREATE FUNCTION north_star_internal.bill_claim_posted() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NEW.claimed_xact<>pg_current_xact_id() OR NOT EXISTS (
    SELECT FROM platform.open_item_post_dispositions d
    JOIN platform.open_item_approval_grants g USING(tenant_id,environment_id,grant_id)
    JOIN platform.ledger_entries e USING(tenant_id,environment_id,company_id,entry_id,currency_code)
    JOIN north_star_internal.ledger_claimed_origins a
      ON (a.tenant_id,a.environment_id,a.company_id,a.release_id,a.claimed_xact,a.inputs_digest)=
         (d.tenant_id,d.environment_id,d.company_id,g.release_id,g.consumed_xact,e.inputs_digest)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,NEW.reason_code,NEW.grant_id)
      AND (a.release_id,a.claimed_xact,a.inputs_digest)=(NEW.release_id,NEW.claimed_xact,NEW.inputs_digest)
      AND a.original_entry_id IS NOT DISTINCT FROM NEW.original_entry_id
      AND NOT EXISTS (SELECT FROM platform.stock_books_claims b WHERE b.claimed_xact=a.claimed_xact)
  ) THEN RAISE EXCEPTION 'billClaim.postingRequired'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_claim_posted() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER bill_claim_posted AFTER INSERT ON platform.bill_clearing_claims
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.bill_claim_posted();
