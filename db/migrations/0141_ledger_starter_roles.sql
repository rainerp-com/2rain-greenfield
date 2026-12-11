-- LEDGER-STARTER-3 (INV-VALUATION P2; REVREC-ASSETS read amendments 2 and 16;
-- GL-CLOSE-FX D3). Every new core role the 2026-12-11 designs need, added once,
-- the Canadian starter v3, and the work-in-progress designation slot.
-- ADR-0093 section 3 amendment 2026-12-11 lists the same ten rows in the same
-- order; the architecture pin compares them. Role IDs are permanent (door 2):
-- the owner ratifies every name before this migration merges.
-- No writer, planner or operation changes here.

INSERT INTO platform.ledger_core_roles (role_id, role_class, normal_balance, control_subledger_id) VALUES
  ('northstar.ledger:role.work_in_progress','asset','D',NULL),
  ('northstar.ledger:role.accumulated_depreciation','asset','C',NULL),
  ('northstar.ledger:role.asset_disposal','income','either',NULL),
  ('northstar.ledger:role.purchase_price_variance','expense','either',NULL),
  ('northstar.ledger:role.labour_applied','expense','C',NULL),
  ('northstar.ledger:role.production_variance','expense','either',NULL),
  ('northstar.ledger:role.inventory_adjustment','expense','either',NULL),
  ('northstar.ledger:role.depreciation_expense','expense','D',NULL),
  ('northstar.ledger:role.exchange_realized','expense','either',NULL),
  ('northstar.ledger:role.exchange_unrealized','expense','either',NULL);

-- Starter v3 = v2 plus one account per new role. v1 and v2 rows are untouched;
-- a company set up from v1 or v2 keeps its chart and adds any of these with
-- putAccount. Nothing creates an account on its own.
INSERT INTO platform.ledger_chart_starter_accounts (starter_id, starter_version, account_code, kind_role_id, default_label, jurisdiction)
  SELECT starter_id, 3, account_code, kind_role_id, default_label, jurisdiction
    FROM platform.ledger_chart_starter_accounts WHERE starter_id='northstar.ledger:starter.canada' AND starter_version=2;
INSERT INTO platform.ledger_chart_starter_accounts (starter_id, starter_version, account_code, kind_role_id, default_label, jurisdiction) VALUES
  ('northstar.ledger:starter.canada', 3, '1250', 'northstar.ledger:role.work_in_progress', 'Work in progress', 'CA'),
  ('northstar.ledger:starter.canada', 3, '1590', 'northstar.ledger:role.accumulated_depreciation', 'Accumulated depreciation', 'CA'),
  ('northstar.ledger:starter.canada', 3, '4600', 'northstar.ledger:role.asset_disposal', 'Gain or loss on asset disposal', 'CA'),
  ('northstar.ledger:starter.canada', 3, '5100', 'northstar.ledger:role.purchase_price_variance', 'Purchase price variance', 'CA'),
  ('northstar.ledger:starter.canada', 3, '5200', 'northstar.ledger:role.labour_applied', 'Labour applied', 'CA'),
  ('northstar.ledger:starter.canada', 3, '5300', 'northstar.ledger:role.production_variance', 'Production variance', 'CA'),
  ('northstar.ledger:starter.canada', 3, '5400', 'northstar.ledger:role.inventory_adjustment', 'Inventory adjustments', 'CA'),
  ('northstar.ledger:starter.canada', 3, '6200', 'northstar.ledger:role.depreciation_expense', 'Depreciation', 'CA'),
  ('northstar.ledger:starter.canada', 3, '6800', 'northstar.ledger:role.exchange_realized', 'Realized exchange gain or loss', 'CA'),
  ('northstar.ledger:starter.canada', 3, '6810', 'northstar.ledger:role.exchange_unrealized', 'Unrealized exchange gain or loss', 'CA');

-- Work-in-progress protection (INV-VALUATION read amendment 11): by designated
-- account of an enrolled company, never by a role refusal. A row here names an
-- account that is already an origin designation, so ledger_write_entry refuses
-- any unclaimed journal on it (0103). Insert-only; no operation writes it yet
-- (the production packet owns the issuer, under the company's ledger lock).
CREATE TABLE platform.stock_wip_accounts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, account_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,account_id),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies,
  FOREIGN KEY (tenant_id,environment_id,company_id,account_id) REFERENCES platform.ledger_origin_accounts
);
CREATE FUNCTION north_star_internal.stock_wip_account_kind() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.ledger_accounts a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.account_id)
        AND a.kind_role_id='northstar.ledger:role.work_in_progress') THEN
    RAISE EXCEPTION 'stockAccounting.wipAccountKind'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER stock_wip_account_kind BEFORE INSERT ON platform.stock_wip_accounts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_wip_account_kind();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.stock_wip_accounts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();
ALTER TABLE platform.stock_wip_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_wip_accounts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_wip_accounts FROM PUBLIC,north_star_runtime,north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.stock_wip_account_kind() FROM PUBLIC;
