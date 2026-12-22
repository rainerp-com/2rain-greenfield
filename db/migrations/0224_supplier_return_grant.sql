-- SUPPLIER-RETURN-1 (number provisional). Sending received goods back to the
-- supplier is given to nobody by default. Its capability is explicit-only
-- (0192), so a role with "all" (Admin) does not receive the permission; a role
-- that names it and the owner seat (which names every permission) do. The
-- engine grant is the operation's own permission, so it adds no other right.
INSERT INTO platform.capability_engine_grants(capability_id,binding,permission_id,resource_id,explicit_only) VALUES
  ('northstar.purchasing:capability.supplier_return','','northstar.app:permission.goods_receipt_return','northstar.app:entity.goods_receipt',true);
