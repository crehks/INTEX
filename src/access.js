// Who may do what: the ONE place role rules live (INTEX/ROLE_ACCESS.md, decided with
// Cameron 2026-12-01). Each entry names the LOWEST role allowed; higher roles include
// lower ones (viewer < editor < admin, middleware/auth.js).
//
// Every route guard (requireRole(ACCESS.x)), every sidebar item (adminNav.js) and every
// role check in a view reads from here, so a rule changes in one line and the page,
// the menu and the dashboard can never disagree.
//
// Viewers are field staff: they record field entries (their own only) and see the
// dashboard, nothing that holds donors' or partners' personal details.
const ACCESS = Object.freeze({
  dashboard: 'viewer',          // sign in and see the dashboard
  fieldApp: 'viewer',           // record field entries; sync only ever touches your own
  reviewQueue: 'editor',        // view the queue, approve or return (never your own entry: DB CHECK field_entry_ck2)
  inquiries: 'editor',          // view inquiries (personal details), reply, AI triage
  crm: 'editor',                // view, add notes/contacts, assign owner, change status, edit
  crmDelete: 'admin',           // delete CRM records (hard to undo)
  crmExport: 'admin',           // CSV export [brief: admins only]
  content: 'editor',            // edit pages, results, business profiles, stories; publish drafts [brief: editor or admin]
  photosConsent: 'editor',      // record consent, withdraw an item from the public site
  universityScoring: 'editor',  // score university project applications against the rubric
  aiDrafts: 'editor',           // review/approve AI reply and donor-update drafts before sending
  staffAccounts: 'admin',       // add staff, change roles, deactivate
  auditLog: 'admin',            // read the audit log
});

module.exports = { ACCESS };
