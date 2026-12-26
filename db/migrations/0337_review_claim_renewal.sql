-- APP-SIZE-1, cure 3: the worker says it is still at work on a review.
--
-- A claim is given back after five minutes, so that the request of a worker that
-- died is taken up again. Checking a large design takes minutes, and a worker that
-- is alive could lose its claim to another one in the middle. It renews the claim
-- while it works, by its token alone. The answer is "no" where the claim is no
-- longer its own: withdrawn, given back, taken up by another, or 15 minutes after
-- it was asked for, which no renewal changes. The worker stops then.
-- No table, column, role or right of a person changes.
CREATE FUNCTION platform.staff_renew_review_claim(t uuid,e uuid,requested uuid,token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE changed integer; BEGIN
  UPDATE platform.staff_customize_review_requests r SET claimed_at=clock_timestamp()
    WHERE (r.tenant_id,r.environment_id,r.request_id,r.claim_token)=(t,e,requested,token) AND r.status='PREPARING'
      AND r.requested_at > clock_timestamp() - interval '15 minutes';
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed=1; END $$;
REVOKE ALL ON FUNCTION platform.staff_renew_review_claim(uuid,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_renew_review_claim(uuid,uuid,uuid,uuid) TO north_star_activation_verifier;
