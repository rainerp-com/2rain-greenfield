-- WRITE-FENCE-1 (docs/design-notes/WRITE-FENCE-1.md, ruling A2). Every fresh
-- business write holds the exact pointer generation that admitted it -- pointer,
-- release and fence -- FOR SHARE until it commits, so the activation kernel's
-- FOR UPDATE on the same row (and the live-row check behind it) waits for the
-- write, and a write admitted before a swap that already committed finds no
-- row and refuses. A pilot store revokes the runtime's UPDATE on the pointer,
-- which PostgreSQL requires for FOR SHARE, so the lock is taken here, by the
-- owner, and only in the trusted tenant environment of the session: the caller
-- names the generation, never the scope. It answers whether the admitting
-- generation is still the live one; the row lock lasts to the end of the
-- caller's transaction.
CREATE FUNCTION platform.hold_business_write_fence(
  admitted_pointer_id uuid, admitted_release_id uuid, admitted_fence bigint
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid; BEGIN
  IF t IS NULL OR e IS NULL
     OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'business write fence requires the trusted session scope'
      USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM platform.active_release_pointers AS pointer
   WHERE pointer.tenant_id = t AND pointer.environment_id = e
     AND pointer.pointer_id = admitted_pointer_id
     AND pointer.release_id = admitted_release_id
     AND pointer.fence = admitted_fence
   FOR SHARE;
  RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION platform.hold_business_write_fence(uuid, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.hold_business_write_fence(uuid, uuid, bigint)
  TO north_star_runtime;
