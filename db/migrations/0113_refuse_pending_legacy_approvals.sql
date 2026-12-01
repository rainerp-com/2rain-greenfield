-- X30 Stage 3: pre-tenant lineage reset cannot take a pending legacy request
-- out of service. These physical names are the immutable Stage 2 bindings.
DO $$ DECLARE
  approvals regclass := to_regclass('north_star_module.nsm_t_7zfp7uecpgflgubc5xum2lmzwm7ybt65f3c5odakwnup455yimha');
  amendments regclass := to_regclass('north_star_module.nsm_t_fb5hgqtv4ufbyhzhsvtsw4pdinz36wa47qbyxssuicdbvt3ezb4a');
  pending boolean; BEGIN
  IF approvals IS NOT NULL THEN
    EXECUTE format('LOCK TABLE %s IN SHARE MODE', approvals);
    EXECUTE format(
      'SELECT EXISTS (SELECT FROM %s WHERE archived_at IS NULL AND nsm_c_jchid5qlqetiy224ts4u3g75c7tgj5i5c2piw6kbkvay2hmw5dra = $1)',
      approvals
    ) INTO pending USING 'northstar.app:option.purchase_order_approval_state_pending';
    IF pending THEN
      RAISE EXCEPTION 'Legacy purchase approvals are pending. Decide them before resetting the application release.' USING ERRCODE = '55000'; END IF; END IF;
  IF amendments IS NOT NULL THEN
    EXECUTE format('LOCK TABLE %s IN SHARE MODE', amendments);
    EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE archived_at IS NULL)', amendments) INTO pending;
    IF pending THEN
      RAISE EXCEPTION 'Legacy purchase amendments are pending. Resolve them before resetting the application release.' USING ERRCODE = '55000'; END IF; END IF; END $$;
