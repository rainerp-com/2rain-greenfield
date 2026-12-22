-- STOCK-BOOKS-CARRY-2 slice 1: an enabled stock action stays enabled when a design
-- goes live that leaves the action itself as it was.
--
-- The comments of 0165 and 0193 say a release change always needs fresh setup. That
-- is no longer true for an unchanged action. A changed one still needs it, and a
-- person is still the only one who can enable an action in the first place: this
-- file only continues a stored choice, one release at a time. Every check that looks
-- a route up by the current release is unchanged.
-- No role, permission, table grant or EXECUTE grant. No backfill: an action that is
-- off today was confirmed by nobody for the release that is live.

-- The release this row was continued from; NULL when a person's setup wrote it. The
-- key to the same table makes a carried row impossible without its parent.
ALTER TABLE platform.stock_document_routes
  ADD COLUMN carried_from uuid,
  ADD CONSTRAINT stock_document_routes_carried CHECK (carried_from <> release_id),
  ADD CONSTRAINT stock_document_routes_parent
    FOREIGN KEY (tenant_id,environment_id,company_id,carried_from,operation_id) REFERENCES platform.stock_document_routes;

-- What one stock action does, from a release's stored storage plan: its whole block,
-- the whole block of the take it puts back, and the shape of every field and link
-- that either names. NULL when the plan has no such action, or a put back's take is
-- missing. Left out on purpose: the dependency root and members (they change when
-- another action is added), the reads (checked on every use), labels, option lists,
-- and defaults or calculations that fill a field in.
-- packages/customization/src/stock-action-meaning.ts says the same to the reviewer.
CREATE FUNCTION north_star_internal.stock_action_meaning(plan jsonb,op text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH acts AS (SELECT v->>'operationId' AS id,v->'block' AS block
      FROM jsonb_array_elements(plan#>'{documentStock,operations}') v),
    act AS (SELECT a.block,(SELECT i.block FROM acts i WHERE i.id=a.block->>'issueOperation') AS issue
      FROM acts a WHERE a.id=op),
    named AS (SELECT DISTINCT x#>>'{}' AS id FROM act
      CROSS JOIN LATERAL jsonb_path_query(jsonb_build_array(act.block,act.issue),'strict $.**') x
      WHERE jsonb_typeof(x)='string')
  SELECT jsonb_build_object('block',act.block,'issue',act.issue,
    'fields',(SELECT jsonb_object_agg(k->>'canonicalFieldId',jsonb_build_object('entity',ent->'entityId',
        'column',k->'physicalName','type',k->'postgresqlType','kind',k#>'{fieldContract,fieldKind}',
        'bounds',k#>'{fieldContract,bounds}','temporal',k#>'{fieldContract,temporal}'))
      FROM jsonb_array_elements(plan->'entities') ent CROSS JOIN LATERAL jsonb_array_elements(ent->'columns') k
      WHERE k->>'canonicalFieldId' IN (SELECT id FROM named)),
    'links',(SELECT jsonb_object_agg(l->>'relationId',jsonb_build_object('source',l->'sourceEntityId',
        'target',l->'targetEntityId','column',l#>'{relationColumn,physicalName}'))
      FROM jsonb_array_elements(plan->'relations') l WHERE l->>'relationId' IN (SELECT id FROM named)))
  FROM act WHERE NOT act.block ? 'issueOperation' OR act.issue IS NOT NULL
$$;

-- Inside the pointer write, for every activation and rollback. A setup holds the
-- pointer FOR SHARE, so one that was first has committed and is seen here. It copies
-- a row or it does not; it never refuses a go-live.
CREATE FUNCTION north_star_internal.stock_routes_carry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE was jsonb; next jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.stock_document_routes r
    WHERE (r.tenant_id,r.environment_id,r.release_id)=(NEW.tenant_id,NEW.environment_id,OLD.release_id)) THEN RETURN NULL; END IF;
  was:=north_star_internal.inventory_stock_plan(NEW.tenant_id,NEW.environment_id,OLD.release_id);
  next:=north_star_internal.inventory_stock_plan(NEW.tenant_id,NEW.environment_id,NEW.release_id);
  INSERT INTO platform.stock_document_routes(tenant_id,environment_id,company_id,release_id,operation_id,carried_from)
    SELECT r.tenant_id,r.environment_id,r.company_id,NEW.release_id,r.operation_id,r.release_id
      FROM platform.stock_document_routes r
      WHERE (r.tenant_id,r.environment_id)=(NEW.tenant_id,NEW.environment_id)
        AND r.release_id=OLD.release_id
        AND north_star_internal.stock_action_meaning(next,r.operation_id)=north_star_internal.stock_action_meaning(was,r.operation_id)
    ON CONFLICT DO NOTHING;
  RETURN NULL; END $$;
CREATE TRIGGER stock_routes_carry AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)
  EXECUTE FUNCTION north_star_internal.stock_routes_carry();
REVOKE ALL ON FUNCTION north_star_internal.stock_action_meaning(jsonb,text),
  north_star_internal.stock_routes_carry() FROM PUBLIC;
