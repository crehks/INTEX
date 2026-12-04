// Who may do what: the one place role rules live. Each entry names the lowest role allowed (viewer < editor < admin).
// Route guards, sidebar items and views all read from here, so the page, the menu and the dashboard can't disagree.
// Viewers are field staff: they record their own entries and see the dashboard, nothing with donors' personal details.
const ACCESS = Object.freeze({
  dashboard: 'viewer',          // sign in and see the dashboard
  fieldApp: 'viewer',           // record field entries; sync only ever touches your own
  reviewQueue: 'editor',        // view the queue, approve or return (never your own entry: DB CHECK field_entry_ck2)
  inquiries: 'editor',          // view inquiries (personal details), reply, AI triage
  crm: 'editor',                // view, add notes/contacts, assign owner, change status, edit
  inquiryDelete: 'admin',       // permanently delete an inquiry (hard to undo)
  crmDelete: 'admin',           // delete CRM records (hard to undo)
  crmExport: 'admin',           // CSV export [brief: admins only]
  content: 'editor',            // edit pages, results, business profiles, stories; publish drafts [brief: editor or admin]
  contentDelete: 'admin',       // permanently delete an ARCHIVED update or result (editors can archive and restore)
  homeStoryFeature: 'admin',     // choose and order homepage stories
  partnerManagement: 'admin',    // manage the public partner list
  photosConsent: 'editor',      // record consent, withdraw an item from the public site
  universityScoring: 'editor',  // score university project applications against the rubric
  aiDrafts: 'editor',           // review/approve AI reply and donor-update drafts before sending
  staffAccounts: 'admin',       // add staff, change roles, deactivate
  auditLog: 'admin',            // read the audit log
});

module.exports = { ACCESS };
