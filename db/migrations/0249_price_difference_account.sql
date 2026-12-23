-- SUPPLIER-CREDIT-1: the "Price difference" account.
--
-- The owner was asked on 2026-12-22 'Add a "Price difference" account so goods a
-- supplier already billed can go back?' and answered "Yes, add it". That ratifies
-- the reserved role purchase_price_variance (ADR-0093 section 3) for returns of
-- billed goods. It does not let an ordinary bill post a difference: no bill plan
-- names this role, and the refusal stays.
INSERT INTO platform.ledger_core_roles (role_id, role_class, normal_balance, control_subledger_id) VALUES
  ('northstar.ledger:role.purchase_price_variance','expense','D',NULL);

-- Starter version 3: version 2 whole, plus the one account. Versions 1 and 2
-- stay as they are; a company that used one of them adds the account itself.
INSERT INTO platform.ledger_chart_starter_accounts (starter_id, starter_version, account_code, kind_role_id, default_label, jurisdiction)
  SELECT starter_id,3,account_code,kind_role_id,default_label,jurisdiction
    FROM platform.ledger_chart_starter_accounts WHERE starter_id='northstar.ledger:starter.canada' AND starter_version=2;
INSERT INTO platform.ledger_chart_starter_accounts (starter_id, starter_version, account_code, kind_role_id, default_label, jurisdiction) VALUES
  ('northstar.ledger:starter.canada', 3, '5100', 'northstar.ledger:role.purchase_price_variance', 'Price difference', 'CA');
