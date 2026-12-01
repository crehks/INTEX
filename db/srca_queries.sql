-- SRCA app queries (IS 402): the SQL the app runs against srca_schema.sql. $1, $2 ... are bind parameters.
-- Nothing here stores a derived number: results, pillars and the 5-day flag are always computed from the rows.

-- Q1. Headline results for the Home page: approved entries + baseline, with an as-of date.
--     'sum' metrics add up; 'latest' metrics (employees, ...) take each project's newest approved value.
WITH approved AS (
  SELECT em.metric_type_id, em.value, fe.entry_date, fe.project_id
  FROM entry_metric em JOIN field_entry fe USING (entry_id)
  WHERE fe.review_status = 'approved'),
summed AS (
  SELECT metric_type_id, SUM(value) AS v, MAX(entry_date) AS as_of FROM approved GROUP BY metric_type_id),
newest AS (
  SELECT DISTINCT ON (metric_type_id, project_id) metric_type_id, value, entry_date
  FROM approved ORDER BY metric_type_id, project_id, entry_date DESC),
latest AS (
  SELECT metric_type_id, SUM(value) AS v, MAX(entry_date) AS as_of FROM newest GROUP BY metric_type_id),
base AS (
  SELECT metric_type_id, SUM(value) AS v, MAX(as_of_date) AS as_of FROM result_baseline GROUP BY metric_type_id)
SELECT mt.headline_label, mt.unit,
       CASE mt.aggregation WHEN 'sum' THEN COALESCE(s.v, 0) + COALESCE(b.v, 0) ELSE COALESCE(l.v, b.v) END AS value,
       GREATEST(s.as_of, l.as_of, b.as_of) AS as_of_date
FROM metric_type mt
LEFT JOIN summed s USING (metric_type_id)
LEFT JOIN latest l USING (metric_type_id)
LEFT JOIN base b USING (metric_type_id)
WHERE mt.headline_sort IS NOT NULL
ORDER BY mt.headline_sort;

-- Q2. Results per pillar page (pillar is derived: project -> program -> focus_area).
SELECT fa.name AS pillar, mt.label, SUM(em.value) AS total, MAX(fe.entry_date) AS as_of_date
FROM entry_metric em
JOIN field_entry fe USING (entry_id)
JOIN project p USING (project_id)
JOIN program pr USING (program_id)
JOIN focus_area fa USING (focus_area_id)
JOIN metric_type mt USING (metric_type_id)
WHERE fe.review_status = 'approved' AND mt.aggregation = 'sum'
GROUP BY fa.name, mt.label, fa.sort_order
ORDER BY fa.sort_order, mt.label;

-- Q3. Impact map: public projects with a village-level point (raw entry GPS is never published).
SELECT p.project_id, p.name, p.is_business, p.latitude, p.longitude, fa.name AS pillar, pv.name AS province
FROM project p
JOIN program pr USING (program_id)
JOIN focus_area fa USING (focus_area_id)
JOIN province pv USING (province_id)
WHERE p.show_on_public_map AND p.latitude IS NOT NULL;

-- Q4. Photos that may be shown publicly: approved entry, fully uploaded, at least one consent, none withdrawn.
SELECT ph.photo_id, ph.storage_key, ph.alt_text, ph.caption, fe.project_id
FROM photo ph
JOIN field_entry fe USING (entry_id)
WHERE fe.review_status = 'approved' AND ph.upload_status = 'uploaded'
  AND EXISTS (SELECT 1 FROM photo_consent pc WHERE pc.photo_id = ph.photo_id)
  AND NOT EXISTS (SELECT 1 FROM photo_consent pc JOIN consent c USING (consent_id)
                  WHERE pc.photo_id = ph.photo_id AND c.withdrawn_at IS NOT NULL);

-- Q5. Newest published version of every public page, story and business profile.
SELECT ci.slug, ci.content_type, cv.title, cv.body, cv.published_at
FROM content_item ci
JOIN content_version cv ON cv.content_id = ci.content_id AND cv.status = 'published';

-- Q6. Inquiry form: one contact per email (repeat submitters match case-insensitively), then the inquiry.
INSERT INTO contact (account_id, full_name, email, phone, country_code, is_primary)
VALUES ($1, $2, $3, $4, $5, true)
ON CONFLICT (lower(email)) DO UPDATE SET phone = COALESCE(EXCLUDED.phone, contact.phone)
RETURNING contact_id;

-- Q7. Admin inquiry list with filters (type, status, pillar, owner); NULL parameter = no filter.
SELECT i.inquiry_id, i.submitted_at, c.full_name, a.name AS account, it.label AS type, cs.label AS status,
       u.display_name AS owner,
       (SELECT string_agg(fa.name, ', ' ORDER BY fa.name) FROM inquiry_focus_area ifa
          JOIN focus_area fa USING (focus_area_id) WHERE ifa.inquiry_id = i.inquiry_id) AS pillars
FROM inquiry i
JOIN contact c USING (contact_id)
JOIN crm_account a USING (account_id)
JOIN inquiry_type it USING (inquiry_type_id)
JOIN crm_status cs USING (crm_status_id)
LEFT JOIN app_user u ON u.user_id = a.owner_user_id
WHERE ($1::smallint IS NULL OR i.inquiry_type_id = $1)
  AND ($2::smallint IS NULL OR a.crm_status_id = $2)
  AND ($3::int IS NULL OR a.owner_user_id = $3)
  AND ($4::smallint IS NULL OR EXISTS (SELECT 1 FROM inquiry_focus_area x
                                        WHERE x.inquiry_id = i.inquiry_id AND x.focus_area_id = $4))
ORDER BY i.submitted_at DESC;

-- Q8. Inquiries with no staff reply after 5 business days (Mon-Fri), computed on read.
SELECT i.inquiry_id, c.full_name, i.submitted_at
FROM inquiry i
JOIN contact c USING (contact_id)
WHERE i.closed_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM email_message e
                  WHERE e.inquiry_id = i.inquiry_id AND e.kind = 'staff_reply' AND e.status = 'sent')
  AND (SELECT COUNT(*) FROM generate_series(i.submitted_at::date + 1, CURRENT_DATE, interval '1 day') d
       WHERE EXTRACT(isodow FROM d) < 6) >= 5;

-- Q9. Field app sync, newer wins. A retried upload (same client UUID, same recorded_at) changes nothing.
-- A later edit of the same entry replaces the stored version and goes back to 'pending' so a reviewer sees it.
-- The app also replaces that entry's entry_metric rows in the same transaction.
INSERT INTO field_entry (entry_id, project_id, entry_type_id, entry_date, recorded_by, device_id, latitude, longitude,
                         note, review_status, recorded_at, synced_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', $10, now())
ON CONFLICT (entry_id) DO UPDATE
SET project_id = EXCLUDED.project_id, entry_type_id = EXCLUDED.entry_type_id, entry_date = EXCLUDED.entry_date,
    device_id = EXCLUDED.device_id, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, note = EXCLUDED.note,
    recorded_at = EXCLUDED.recorded_at, synced_at = now(),
    review_status = 'pending', reviewed_by = NULL, reviewed_at = NULL, review_note = NULL
WHERE EXCLUDED.recorded_at > field_entry.recorded_at;

-- Q10. Review queue: pending entries (including entries edited after an earlier review), oldest first.
SELECT fe.entry_id, fe.entry_date, p.name AS project, et.label AS type, u.display_name AS recorded_by,
       fe.review_status, fe.recorded_at, fe.synced_at
FROM field_entry fe
JOIN project p USING (project_id)
JOIN entry_type et USING (entry_type_id)
JOIN app_user u ON u.user_id = fe.recorded_by
WHERE fe.review_status = 'pending'
ORDER BY fe.recorded_at;

-- Q11. Approve an entry (reviewer cannot be the recorder: enforced by a CHECK), and log it.
--      One statement: the audit row is written only from the rows the UPDATE actually changed,
--      so an entry that is missing or no longer pending logs nothing and returns no row.
--      The final SELECT reads from upd (not RETURNING on audit_log), so the app role needs
--      INSERT on audit_log but never SELECT: the app can write the audit trail but not read it.
WITH upd AS (
  UPDATE field_entry SET review_status = 'approved', reviewed_by = $2, reviewed_at = now()
  WHERE entry_id = $1 AND review_status = 'pending'
  RETURNING entry_id, reviewed_by),
logged AS (
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
  SELECT reviewed_by, 'approve', 'field_entry', entry_id::text, 'Approved entry' FROM upd)
SELECT entry_id FROM upd;

-- Q12. Withdraw consent: the photo drops out of Q4 immediately.
UPDATE consent SET withdrawn_at = now(), withdrawn_by = $2, withdrawal_note = $3
WHERE consent_id = $1 AND withdrawn_at IS NULL;

-- Q13. AI triage accuracy: staff overrides vs the AI prediction, on reviewed inquiries.
SELECT COUNT(*) AS reviewed,
       ROUND(100.0 * AVG((predicted_type_id = final_type_id)::int), 1) AS type_pct,
       ROUND(100.0 * AVG((predicted_focus_area_id = final_focus_area_id)::int), 1) AS pillar_pct,
       ROUND(100.0 * AVG((predicted_value_tier = final_value_tier)::int), 1) AS value_pct,
       ROUND(100.0 * AVG((predicted_is_spam = final_is_spam)::int), 1) AS spam_pct
FROM ai_triage WHERE final_type_id IS NOT NULL;

-- Q14. AI usage by month. Cost = tokens x the current price list (kept in the app, not in the database).
SELECT date_trunc('month', created_at) AS month, purpose, status, COUNT(*) AS runs,
       SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens
FROM ai_run GROUP BY 1, 2, 3 ORDER BY 1, 2;

-- Q15. Donor update: every figure with the entry it came from.
SELECT duf.donor_update_id, mt.label AS metric, em.value, fe.entry_date, p.name AS project, fe.entry_id AS source_entry
FROM donor_update_figure duf
JOIN entry_metric em USING (entry_id, metric_type_id)
JOIN field_entry fe USING (entry_id)
JOIN project p USING (project_id)
JOIN metric_type mt USING (metric_type_id)
ORDER BY duf.donor_update_id, fe.entry_date;

-- Q16. CRM export (admins only): the export itself is recorded in the audit log.
SELECT a.name, a.is_organization, cs.label AS status, u.display_name AS owner, c.full_name, c.email, c.country_code
FROM crm_account a
JOIN crm_status cs USING (crm_status_id)
JOIN contact c USING (account_id)
LEFT JOIN app_user u ON u.user_id = a.owner_user_id
ORDER BY a.name, c.full_name;
INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
VALUES ($1, 'export', 'crm_account', '*', $2);
