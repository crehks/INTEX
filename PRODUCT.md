# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Confirmed by the team (2026-11-30): Node.js 22 + Express, server-rendered EJS views, plain CSS with design tokens defined once in `public/css/tokens.css`, small vanilla JS only where needed, no framework build step. The field app is an installable offline-first PWA (service worker, IndexedDB, Web App Manifest, geolocation, canvas photo resize). Data lives in PostgreSQL on AWS RDS, photos in S3, and the app runs on Elastic Beanstalk behind an ALB. Schema: `db/sr&c_schema.sql` in the INTEX working folder.

## Users

- **Field staff** (for example Ruth, a field coordinator in Auki, Malaita). They travel to villages with no signal and need to record program work (education, WASH, homes, jobs) on site, with photos and consent, and know the record arrived. Today they use paper forms that are retyped into Excel back at the office.
- **SRCA office staff and reviewers** (a small team in Honiara with no developers). They approve field entries, publish updates, answer inquiries, and manage contacts without developer help. Roles: admin, editor, viewer. A reviewer cannot approve their own entry.
- **Supporters** (for example Linda, a retired US donor). They want proof that the work reaches real people, concrete results, and something they can share. Partners and universities belong here too. All of them reach SRCA through the inquiry form.

## Product Purpose

Solomon Rise & Care Association (SRCA, also written SR&C) is a Solomon Islands nonprofit founded in 2025 with about 115 employees and no web presence. This product gives it a public site, an admin site (lite CRM, CMS with drafts and versions, consent tracking), and an offline field app.

Product goal: deliver proof of SRCA's work and a reliable way to answer people who want to support it, so a small team with no developers can get results to donors and partners.

Success (OKR key results):
- **KR1:** 10 of 10 entries recorded in airplane mode sync with no errors, data loss, or duplicates, and approved entries appear on the public site and impact map with an as-of date.
- **KR2:** A non-developer using only the admin guide publishes an update, approves a field entry, and exports the CRM. Across 30 labeled test inquiries, 100% get an owner and a 5-business-day follow-up flag, and every submitter gets an auto-reply from SRCA's domain that passes SPF, DKIM and DMARC.

## Positioning

Public proof comes straight from field records. Every public number and story traces to an entry that a local staff member recorded and a reviewer approved, with consent and an as-of date. It is not marketing copy written after the fact. Mission: "Uplift families in the Solomon Islands by bridging the gap between need and opportunity, with dignity, faith and self-reliance."

## Operating Context

- Three focus areas, each with programs: **Education** (school fees nursery–Form 7, Church P-13 funds, essentials, mentoring), **Clean water & shelter** (WASH stations, safe homes, food support for widows and single mothers), **Job creation** ("a job first, then a business"; SRCA-owned pilots such as a café/shave-ice shop, farming, and a possible HER Project with World Vision). The data model is focus area → program and drives inquiries, field entries, Our Work pages, results, and the map.
- Needs are identified by local Church leaders, Relief Society sisters, and ministering visits. SRCA serves members of The Church of Jesus Christ of Latter-day Saints and others when Church leaders direct.
- Connectivity: about 75% of people are rural, 17% are on the power grid, and about 29% use the internet. Field work happens where signal is absent.
- Funding comes mainly from Orchard Charities. Named partners: BYU Pathway, Orchard Charities, World Vision (possible).
- Clients: Corey Lindley and Devin Lindley. Built by BYU IS Junior Core Section 4 Team 2 as the Fall 2026 INTEX capstone. Due Thu 2026-12-03 11:59 PM MT, presented Fri 2026-12-04.

## Capabilities and Constraints

- **Low bandwidth applies to the field app only:** under 1 MB first load, usable on slow 3G. The public and admin sites can be normal desktop-quality pages.
- **Donations are out of scope:** no payment processing and no donate button. Every "get involved" path ends at the inquiry form (US tax-deductibility for an NGO is unresolved).
- Offline sync is newer-wins: a newer `recorded_at` replaces the record and resets it to pending review.
- Photos are published only with recorded consent. The public map uses village-level coordinates, never raw entry GPS. Religion and Church membership are not stored for anyone.
- Content is in English only. Inquiries are answered within 5 business days (Mon–Fri, no holiday calendar).
- Undecided or cut: the AI triage/draft assistant (Could), the impact map (planned, trim scope), the university project board (cut), video (cut).

## Brand Commitments

Sabrina Barlow owns the brand work. Chosen 2026-11-30: a shell logo mark (`public/img/logo-mark.png`; original in `INTEX/design/brand/`) and a four-color palette taken from it: deep #182020, teal #1f5c58, lagoon #7ed6d3, mist #f1f6f5. These are in `public/css/tokens.css`, which also holds a few derived tints and shades, each labelled as derived. Lagoon is never used as text on light backgrounds (1.6:1). Brand fonts are still open; headings use self-hosted Literata for now. Only a color PNG of the logo exists so far: the one-color, vector and full-lockup versions are still owed. Requirements from the brief: a full logo and a compact icon, each in color, one-color black, and one-color white; legible at favicon size and printable in one color on low-cost local printers; an accessible-contrast palette; free web fonts; photo-style guidance; SRCA owns all rights. Voice is respectful of the Solomon Islands and dignity-first, with no poverty-porn imagery.

## Evidence on Hand

- Client program data (slides, Nov 2026): 105 WASH stations (450+ people served), 977 children in school, 110 local employees, 65 widows and single mothers receiving food support, 600+ microloans (historical). Context: about 840K population; about 9,000 young people enter the job market each year against about 2,100 formal jobs.
- The client promised site copy and photos by EOD Mon 2026-11-30. Anything missing uses clearly marked placeholders.
- None yet: testimonials, named beneficiary stories, or real photos. Do not invent any of these.

## Product Principles

1. **Proof over claims.** Public results come only from approved, consented records and show an as-of date.
2. **Offline is the normal case in the field.** Saving never depends on signal, and staff get confirmation that their work arrived.
3. **No developer required.** Every routine task (publish, approve, reply, export) can be done by SRCA staff from the admin guide.
4. **Dignity first.** People are partners in their own progress, not objects of pity. Consent comes before any image or name.
5. **Build only what the brief requires.** It should be cheap to run, simple to hand off, and scoped to what a five-day team can ship well.

## Accessibility & Inclusion

WCAG 2.2 AA across all surfaces (alt text, contrast, keyboard navigation, form labels). Field users work in Pijin and English on low-end phones in poor conditions, even though the interface is English-only.
