-- ACCT-DOC-COVERAGE: the one generic "no journal entry" count (design
-- ACCT-DOC-POSTING section 4, design-read amendments 2-5). A Books read beside
-- ledger_report_page, under the same grant. Its population is every open-item
-- declaration of the active release, resolved by canonical ID from the
-- release's operation catalog and storage plan; it names no entity.
--
-- An issued record (open, partially settled, settled or void; archived rows
-- included, so archiving never hides one) of company C falls in the window by
-- its document date when its release names one (the posting rule's date),
-- otherwise by the business day its issue grant was consumed. A record with
-- neither is counted in every window, never dropped. The window is applied
-- before the row budget, so a narrower window is always a smaller ask; the scan
-- is still one company's issued rows of each type (a date index is a later
-- performance packet). A company with no calendar at an issue instant answers
-- NULL (unavailable), never an error. Each record takes exactly one reason:
--   posted            issue entry (and, when void, the reversing void entry)
--   zeroTotal         shown, never counted as missing
--   noDisposition     issued with no issue disposition at all
--   undeclared        open item with no posting rule
--   booksNotStarted   issued before the company's books started
--   voidNotReversed   issue posted, void without a reversing entry
-- Counts are per currency of the record itself; no currency is dropped. A
-- stored value that is not three capital letters is counted under currency
-- NULL (the unrecognised bucket), never lost. Past the row budget the answer is
-- {"kind":"narrow"}, never a partial count.
-- Drill-down rows carry a document's identity only when the reader may read
-- that type (ledger_visible_source, 0106); otherwise the row is withheld and
-- still counted. The check runs on the listed rows only. Rows are ordered and
-- sought by (currency, sha256 of type:record), so the cursor names nothing.
-- An archived record is counted; 0106 withholds its identity from every reader
-- (filed for the mount round).
CREATE FUNCTION platform.ledger_posting_coverage(company uuid, released uuid, pinned_fence bigint, epoch text,
  from_day date, to_day date, seek jsonb, page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; queries jsonb; item jsonb; header jsonb; scanned jsonb; issued jsonb := '[]';
  budget integer := 10000; seen integer := 0; dated text; books date; closed date; answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  IF from_day IS NULL OR to_day IS NULL OR NOT isfinite(from_day) OR NOT isfinite(to_day) OR from_day > to_day
     OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 50
     OR (seek IS NOT NULL AND (jsonb_typeof(seek) <> 'array' OR jsonb_array_length(seek) <> 2)) THEN RETURN NULL; END IF;
  SELECT c.books_start, c.closed_through INTO books, closed FROM platform.ledger_companies c
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.operation-catalog');
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  IF catalog IS NULL OR storage IS NULL THEN RETURN NULL; END IF;
  -- One declaration per type: an issue or void binding carries the whole item.
  FOR item IN SELECT d.item FROM (SELECT op#>'{openItem,item}' AS item, row_number() OVER (
        PARTITION BY op#>>'{openItem,item,entityId}'
        ORDER BY (op#>'{openItem,item}' ? 'posting') DESC, op->>'operationId' COLLATE "C") AS n
      FROM jsonb_array_elements(catalog->'operations') op
      WHERE op#>>'{openItem,bindingVersion}' ~ '^openItem\.(issue|void)/' AND op#>>'{openItem,item,entityId}' IS NOT NULL) d
      WHERE d.n = 1 ORDER BY d.item->>'entityId' COLLATE "C" LOOP
    header := NULL;
    SELECT h INTO header FROM jsonb_array_elements(storage->'entities') h
      WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
    -- A declared type the storage plan cannot place refuses the whole read.
    IF header IS NULL THEN RETURN NULL; END IF;
    -- The posting document date is the open item's date field (dateFieldType, a date column; open-item.ts),
    -- so it is read as stored: no conversion outside ledger_business_day.
    dated := CASE WHEN item#>>'{posting,documentDateFieldId}' IS NOT NULL THEN
      format('h.%I',north_star_internal.ledger_bound_column(header,item#>>'{posting,documentDateFieldId}')) ELSE 'NULL' END; BEGIN
    EXECUTE format($q$
      SELECT coalesce(jsonb_agg(jsonb_build_object('entity',$6::text,'record',r.record,'revision',r.revision,
        'number',r.number,'currency',r.currency,'day',r.day,'reason',r.reason)) FILTER (WHERE r.inside),'[]'),
        count(*)::integer FROM (
        SELECT * FROM (SELECT c.*, (c.day IS NULL OR c.day BETWEEN $4 AND $5) AS inside FROM (
          SELECT h.%1$I AS record, h.%2$I::bigint AS revision, h.%3$I::text AS number,
            CASE WHEN h.%4$I::text ~ '^[A-Z]{3}$' THEN h.%4$I::text END AS currency,
            coalesce(%5$s, CASE WHEN i.grant_id IS NOT NULL THEN
              north_star_internal.business_day($1,$2,$3,(SELECT g.consumed_at FROM platform.open_item_approval_grants g
                WHERE (g.tenant_id,g.environment_id,g.grant_id)=($1,$2,i.grant_id))) END) AS day,
            CASE WHEN i.record_id IS NULL THEN 'noDisposition'
              WHEN i.not_posted IS NOT NULL THEN i.not_posted
              WHEN h.%6$I::text = $10 AND (v.record_id IS NULL OR v.entry_id IS NULL) THEN 'voidNotReversed'
              ELSE 'posted' END AS reason
          FROM north_star_module.%7$I h
          LEFT JOIN platform.open_item_post_dispositions i ON (i.tenant_id,i.environment_id,i.entity_id,i.record_id,i.reason_code)
            =($1,$2,$6::text,h.%1$I,'openItem.issue')
          LEFT JOIN platform.open_item_post_dispositions v ON (v.tenant_id,v.environment_id,v.entity_id,v.record_id,v.reason_code)
            =($1,$2,$6::text,h.%1$I,'openItem.void')
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.%8$I=$3 AND h.%6$I::text IN ($7,$8,$9,$10)
        ) c) w
        -- The window is applied before the budget's LIMIT: the budget counts window candidates only.
        WHERE w.inside LIMIT $11) r$q$,
      header#>>'{recordIdentity,column}', coalesce(header#>>'{optimisticRevision,column}','revision'),
      north_star_internal.ledger_bound_column(header,item->>'numberFieldId'),
      north_star_internal.ledger_bound_column(header,item->>'currencyFieldId'), dated,
      north_star_internal.ledger_bound_column(header,item->>'stateFieldId'),
      header->>'physicalTableName', header#>>'{legalEntity,column}')
      INTO scanned, seen
      USING t,e,company,from_day,to_day,item->>'entityId',item#>>'{states,open}',item#>>'{states,partiallySettled}',
        item#>>'{states,settled}',item#>>'{states,void}',budget+1;
    -- No calendar resolves at an issue instant: the read is unavailable, not an error.
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM = 'calendar.undeclared' THEN RETURN NULL; END IF; RAISE; END;
    issued := issued || scanned;
    -- The budget counts every candidate in the window (undated ones included).
    budget := budget - seen;
    IF budget < 0 THEN RETURN '{"kind":"narrow"}'::jsonb; END IF; END LOOP;
  IF jsonb_array_length(issued) > 0 THEN
    SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb INTO queries
    FROM platform.tenant_release_chunk_links l JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
    WHERE (l.tenant_id,l.environment_id,l.release_id)=(t,e,released) AND p.projection_family_id='northstar.compiler:projection-family.query-catalog'
      AND convert_from(b.canonical_bytes,'UTF8')::jsonb->>'kind'='queryCatalogPayload' LIMIT 1; END IF;
  WITH facts AS (
    SELECT f.*, encode(sha256(convert_to(f.entity||':'||f.record::text,'UTF8')),'hex') AS key
    FROM jsonb_to_recordset(issued) AS f(entity text, record uuid, revision bigint, number text, currency text, day date, reason text)
  ), totals AS (
    SELECT currency, reason, count(*) AS n FROM facts GROUP BY 1,2
  ), listed AS (
    SELECT * FROM facts WHERE reason IN ('noDisposition','undeclared','booksNotStarted','voidNotReversed')
      AND (seek IS NULL OR (coalesce(currency,'') COLLATE "C",key COLLATE "C") > (seek->>0,seek->>1))
    ORDER BY coalesce(currency,'') COLLATE "C",key COLLATE "C" LIMIT page_size+1
  ), shown AS (
    SELECT f.*, north_star_internal.ledger_visible_source(t,e,company,f.entity,f.record,f.revision,storage,queries) AS visible FROM listed f
  )
  SELECT jsonb_build_object('kind','coverage',
    'meta',jsonb_build_object('company',company,'from',from_day,'to',to_day,'booksStart',books,'closedThrough',closed,
      'readInstant',statement_timestamp()),
    'totals',coalesce((SELECT jsonb_agg(jsonb_build_object('currency_code',currency,'reason',reason,'count',n)
      ORDER BY currency COLLATE "C",reason COLLATE "C") FROM totals),'[]'),
    'missing',coalesce((SELECT jsonb_agg(jsonb_build_object('currency_code',currency,'count',n) ORDER BY currency COLLATE "C") FROM
      (SELECT currency,sum(n) AS n FROM totals WHERE reason NOT IN ('posted','zeroTotal') GROUP BY 1) m),'[]'),
    -- A cursor names nothing: (currency, sha256 of type:record) for every row.
    'rows',coalesce((SELECT jsonb_agg(CASE WHEN s.visible IS NULL THEN
        jsonb_build_object('currency_code',s.currency,'reason',s.reason,'withheld',true,'seek',jsonb_build_array(coalesce(s.currency,''),s.key))
      ELSE jsonb_build_object('currency_code',s.currency,'reason',s.reason,'withheld',false,'source_type_id',s.entity,
          'record_id',s.record,'number',s.number,'day',s.day,'seek',jsonb_build_array(coalesce(s.currency,''),s.key)) END
      ORDER BY coalesce(s.currency,'') COLLATE "C",s.key COLLATE "C") FROM shown s),'[]'))
    INTO answer;
  IF octet_length(answer::text) > 2097152 THEN RETURN '{"kind":"narrow"}'::jsonb; END IF;
  RETURN answer; END $$;

REVOKE ALL ON FUNCTION platform.ledger_posting_coverage(uuid,uuid,bigint,text,date,date,jsonb,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_posting_coverage(uuid,uuid,bigint,text,date,date,jsonb,integer) TO north_star_runtime;
