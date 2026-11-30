# ZedPath — work log

## Current state (update at end of every session)
- **Date:** 2026-10-11 (Gate 3 final submission day)
- **Cloudflare:** pinned to **Stacklineops@gmail.com's Account** (`e6474e41...`). LIVE at
  Live (workers.dev + nowwhat.lk + www.nowwhat.lk) = version **a4418348** (new logo; website only, no install; optional accounts; Google sign-in built, off); before that **26d405e7** (search pages EN/SI/TA), **cf9d5d41** (course pages), **fe146f6d** (SEO quick wins), **8bffade1** (NowWhat; Haiku-only Ask with $3/day cap; Journey, Groups, accounts hidden). D1 at migration 0015. Rollback target 26d405e7 (code only).
  ZedPath's resources on that account (other projects must NEVER reuse these names or touch them):
  Worker `zedpath` · D1 `zedpath` (59e854ed...) · Vectorize `zedpath-ask` · AI Gateway `zedpath` · Rate-limit
  namespaces 1001/1002 · secrets GEMINI_API_KEY, PEPPER · workers.dev subdomain (shared by the account).
  Free-plan limits are per ACCOUNT, shared with any other project there (100k Worker requests/day, Workers AI 10k
  neurons/day, D1 5M reads/day...).
- **GitHub:** https://github.com/PraveenBanneka/team-kestrel-zedpath (renamed from `zedpath` 2026-10-06; PUBLIC, branch `main`). Leak scanner on every push.
- **Live features:** onboarding + beyond grades; results Safe/Likely/Reach; course pages with cut-off chart, syllabus
  (12 programmes) and "Explain this course"; hidden courses; 52 other paths; student accounts; Ask ZedPath (EN/SI/TA,
  cited, personal facts, model fallback); My list (order warnings, fix-the-order, copy Uni-Codes); Compare (3);
  PWA + Android APK 1.0.1 (TWA, native notification test). Tests 79/79.
- **Docs:** 00-04 approved v1.0; 05 Data Design v0.9 (revised for CR-001). Not yet: 06, 07, 08; SRS v1.1 (new stories:
  beyond grades, other paths, accounts, Ask, list, compare, syllabi, BR-044, NFR-030 wording).
- **Next (when ZedPath resumes):** deadlines/journey + calendar (.ics) reminders; Sinhala/Tamil UI text; weekly Gazette
  job-exam updates; application-steps guide (FR-307); Engineering syllabus (008G) + more programmes within the research
  safety protocol; Capacitor native app (option B) if wanted; docs 06-08 + SRS v1.1; Gate 3 demo video (Praveen).
- **Open with Praveen:** report the unsafe source host to Sri Lanka CERT|CC (his call); optional history rewrite to
  drop old addresses from commit e3dc863 (force push = GO).
- **Deadlines:** Gate 3 final submission 11 Oct (demo video <= 4 min).

---

## 2026-10-05: Day one setup
- Read the concept artifact (33 screens) and the Gate 1 deck (16 pages) to understand the product.
- Ran Cloudflare's official agent setup (developers.cloudflare.com/agent-setup/prompt.md), Claude Code path:
  - `claude plugin marketplace add cloudflare/skills --scope project`
  - `claude plugin install cloudflare@cloudflare --scope project`
  - Chose **project scope** (not the default user scope) so the plugin only loads in ZedPath, never in
    the salon folder. Declared in `.claude/settings.json`.
  - Skipped the optional `cf` CLI: it wants a global CLAUDE.md edit and its own account login.
- `npx wrangler whoami` → **salon account** `c5cbb437...` (expected: Praveen hasn't
  switched yet). Did NOT deploy or create anything. Rule 3 respected.
- Created `CLAUDE.md` (rules 1–7, environment map, deploy runbook), this `WORKLOG.md`, `.gitignore`.
- Built `.claude/hooks/zedpath-guard.js` + `test-guard.sh`: 23/23 tests pass. Proven live: it blocked
  one of Claude's own test commands because the command text contained the salon folder path.
- Did not copy the salon "framework pack" (SDLC.md etc.): rule 1 forbids opening that folder.
  Wrote the guard fresh instead.

## 2026-10-05: Public GitHub repo (rules 8 + 9)
- Praveen: use GitHub `PraveenBanneka`, ONE new PUBLIC repo for this project only; never touch other
  repos; never copy from the salon folder. Also: build the whole product, not just the Gate 2 minimum.
- Leak check before going public: the first commit contained the full salon account ID (guard,
  CLAUDE.md, WORKLOG). Replaced it with a SHA-256 fingerprint in the guard; docs keep only the
  `c5cbb437...` prefix. Rewrote the single unpushed local commit so history never had it.
- Commit identity for this repo set to GitHub's no-reply address (the real email is private on GitHub).
- Gate 1 PDF kept out of the public repo (gitignored), pending Praveen's call.
- Guard extended for rule 8 (gh repo create/edit/delete, gh api writes, remotes, pushes, force-push):
  36/36 tests pass. Real salon ID still blocked via fingerprint (checked separately, outside the repo).
- Added `.githooks/pre-push` leak scanner (keys, tokens, .env/.dev.vars, salon ID) for every push.
- Added README.md (problem, features, architecture diagram, stack, roadmap, trust rules, status).

## 2026-10-05: ZedPath Cloudflare account connected + pinned (rule 2)
- Praveen ran `npx wrangler login` himself, in a separate Chrome profile; consent page showed
  stacklineops@gmail.com / "Stacklineops@gmail.com's Account" (screenshot checked before Authorize).
- `npx wrangler whoami` → Stacklineops@gmail.com's Account, `e6474e41044c5722ad57c3372ab7492e`. Not salon.
- Created `wrangler.jsonc` with that `account_id` pinned. Guard tightened from "not the salon account"
  to "exactly this account": 40/40 tests (new: 3rd-account pin + GO → blocked).
- Verified: live deploy attempt blocked for missing GO only; `wrangler d1 list` (read-only) ran against
  the pinned account without error (no databases yet).

## 2026-10-05: Documentation-first, company grade (Praveen's direction)
- Praveen: document first in the standard SE order (user stories → ... → EER/schemas), every doc as .docx and
  .pdf, highest professional standard; commit step by step; TypeScript everywhere; Material Design UI via
  ui-ux-pro-max; use the CF free plan fully within limits ("surprise the AWS guys").
- Researched CF free-plan limits from developers.cloudflare.com (subagent, 44 sources). Key: 10 ms CPU per
  request (SSR typically 10–20 ms → Next.js risks Error 1102), 100k req/day, static assets free, no outbound
  email on Free, Queues free since 2026-02-04. Recommendation: Vite + React SPA + Hono in one Worker (ADR in ZP-DOC-06).
- Built docs toolchain `docs/_build/build.ts` (TypeScript on Node 25): Markdown → DOCX (docx-js) → PDF (Word);
  PlantUML diagrams (Chen EER, UML, C4) with no Graphviz. Company layout: cover, document control, revision
  history, approval table, numbered sections/appendices, captions + lists of figures/tables.
- Written + committed (each its own commit): ZP-DOC-02 User Stories (50 stories, 176 pts, 74 ACs; totals
  verified by script), ZP-DOC-00 Documentation Standard, ZP-DOC-01 Vision and Scope, ZP-DOC-04 Use Case Model
  (18 UCs; coverage of all 78 FRs verified by script). ZP-DOC-03 SRS drafted (78 FR, 32 NFR); business-rules
  section waits for the handbook analysis.
- Praveen added the official UGC handbook 2025/26 (210 pp) and cut-off table 2025/26 (10 pp) at project root;
  gitignored (not redistributed). Cut-off table parsed: 260 offerings × 25 districts = 6,500 cells, verified by
  two extraction methods (0 mismatches) + 14 visual spot checks. No uni-codes in the COP (come from handbook).

## 2026-10-05: Walking skeleton working locally on real data; ready for first deploy (awaiting GO)
- Docs 00-04 approved v1.0 (tagged); 05 Data Design v0.9 committed. Schema validated on five years of official data.
- Course rules: two independent encodings compared over 40.4M student cases: 116/121 identical, 5 resolved against
  the handbook (data/rules/RECONCILIATION.md); new policy BR-044 (inclusive reading + confirm on the UGC form).
- App (React + Hono on Workers): About you -> Your paths -> courses by band -> Degree details -> why hidden; deck-style
  UI, fewer boxes, plain-language Needs. 32 unit tests. Client 74.6 KB gzip; Worker 129 KB gzip; zero DB reads/request.
- Safety incident (no harm): package.json "type": "module" silently broke the CommonJS guard for ~1 h (exit 1 is
  non-blocking). Fixed: .cjs + fail-closed hook (`|| exit 2`); 40/40 guard tests; a simulated crash now blocks.
- Pre-deploy check: whoami = Stacklineops@gmail.com's Account e6474e41... (not salon); generated deploy config keeps the pin.
- Reversal plan for the first deploy: there is no previous version. If anything is wrong, the Worker is removed with
  the (GO-gated) delete command, or a fixed version is deployed over it. No data or DNS is touched (workers.dev only).

## 2026-10-05: First deploy, app shell, design v2
- Deployed after GO: version c7113216 on workers.dev.
- App shell (77237b5): welcome + intro + one-question-per-screen onboarding, beyond grades (achievements ->
  special-intake hint, handbook p.166), 7 other-path groups from 52 official-source routes, PWA + logo.
- Praveen: "make it more stylish, students have 4G". Design v2: Outfit + Inter, aurora hero with Safe/Likely/Reach
  ring, bento tiles with icons and live "open" pills, list rows with band strips, cut-off line chart on each
  course, floating bottom nav, motion (respects reduced-motion). Checked at 390 px: no overflow, no errors.
- Size receipt: client JS 401.9 KB raw / 127.2 KB gzip, CSS 5.4 KB gzip -> NFR-006 (200 KB) still met; no CR needed.
- Guard note: a shell command that pushes AND contains any other URL (e.g. the live-site URL inside a worklog
  edit) is blocked by rule 8 (fail closed, by design). Keep the push as its own command; write files with the editor.
- Praveen asked for student registration (separate profiles for deadline reminders + personal paths). Needs a
  data design on paper + sign-in decision before any code (fundamentals rule); proposal sent, awaiting answer.
- Sent docs 00-05 PDFs to Praveen's phone.

## 2026-10-05: Deploy 2 - design v2 live
- Praveen: "GO". whoami = Stacklineops@gmail.com's Account e6474e41... (not salon); pin matches; tree clean; 32/32 tests.
- `npm run deploy` -> version **8250b923-e56a-4193-b1c2-55b3ad31ee64** (upload 1131.6 KiB / 141.2 KiB gzip, startup 3 ms).
- Verified LIVE at 390 px with a fresh browser session: full onboarding -> Paths (53 within reach: 38/6/9) ->
  courses -> degree details with cut-off chart -> job exams -> Me. No overflow, no error boundary, /api/health ok,
  live bundle = locally tested bundle (index-dsRHV32u.js).
- Rollback if needed: `wrangler rollback c7113216` (GO-gated).

## 2026-10-05: Student accounts (CR-001) built while Praveen napped
- Praveen: "oo accounts" (approved the on-paper design: username + password now, Google sign-in later).
- Data first: migration 0002 (reference data generated from the rulebook: 6 streams, 25 districts, 59 subjects) and
  0003 (STUDENT role via account rebuild; password_login, session, recovery_code, student_profile, student_subject,
  student_achievement, student_interest; cascades, CHECK enums, 4 indexes, 3 role triggers).
- API (worker/account.ts): salt / signup / login / recover / logout / logout-all, GET-PUT-DELETE /me. Password never
  reaches the server (PBKDF2-SHA256 600k on the phone; server stores SHA-256 of the key: ~microseconds of CPU).
  Sessions hashed; HttpOnly+Secure+SameSite=Lax cookie; cross-site writes refused; Workers Rate Limiting.
  Safe default: no DB/PEPPER -> 503 and the app behaves as before (pinned by a test).
- App: Create account / Log in / Reset with recovery code / Save your recovery code; Account card on Me; log-in link
  on Welcome. Sync with a pending-sync guard (wipe-bug check: an offline save is pushed, never overwritten).
  Me's privacy text now changes with account state (it would otherwise claim "only on this phone" falsely).
- Tests: 21 new (54/54 total). 4 planted security bugs each caught. Local Workers runtime + local D1: API smoke test
  and a two-browser E2E (sign-up 1.5 s incl. PBKDF2; log-in on an empty browser restored results + achievements).
- Found while testing: recovery codes contain O/I/B; typed 0/1/8 now read as those letters (+ test).
- Debugging drill applied: a "dead" 503 was an orphaned old dev server on :5173 (environment, not code).
- Docs: ZP-DOC-05 Section 2.5 + mapping + BCNF + security + evidence + Appendix B; generator now draws 1:1 correctly.
- Not done (needs Praveen): the GO batch above. Also open: SRS v1.1 change record.

## 2026-10-05: Accounts LIVE (Praveen's GO)
- whoami = Stacklineops@gmail.com's Account e6474e41... Live before: 16feb5ec (Praveen's GEMINI_API_KEY secret
  change on top of 8250b923), which became the rollback target.
- `d1 create zedpath` -> 59e854ed-cf1b-4e32-8682-386b53a1e8ae (APAC). Wrangler offered to edit the config with a
  different binding name; declined (non-interactive) and the id was added by hand; account pin unchanged.
- `d1 migrations apply zedpath --remote`: 0001-0003 applied. Live check: 35 tables, 6/25/59 reference rows, 3 triggers.
- Deploy: exit 0, 54/54 tests, version **411b3b72-bdcc-46d6-98a2-a6ef5fd2451e**. Before the key existed the live
  safe default held: account routes 503, results unchanged (38/6/9).
- PEPPER generated with node crypto and piped into `secret put` (value never shown or stored elsewhere).
- Live E2E at 390 px, two browsers: sign-up 1.65 s (incl. PBKDF2), log-in on an empty browser 1.59 s with results and
  achievements restored, recovery issued a new code, no overflow. The scripted delete step did not run as intended
  (script steps, not the app); delete then done and screenshotted by hand on live: back to Welcome, phone cleared,
  /api/me 401, and all 8 account tables = 0 rows (net-zero).
- Found while re-running the script locally: salt + sign-up limited per IP alone (10/min) would block a school lab
  or home Wi-Fi. Fixed in 9770558 (per IP+username 10/min, per IP 100/min; classroom test; mutation-checked).
  Not live yet: ships with the next GO.

## 2026-10-05: Android APK 1.0.0 -> 1.0.1, deploy bd7a6d89 (Praveen's GO)
- Praveen asked for an APK. Built a Trusted Web Activity with Bubblewrap (JDK 17 + Android SDK 36 in
  %USERPROFILE%\.bubblewrap, outside the repo). Signing key in %USERPROFILE%\.zedpath-signing (DPAPI-encrypted
  password); fingerprint B6:3E:...:98:A8. Fixes on the way: Bubblewrap expects bin/ at the SDK root (junctions added);
  this session sets NoDefaultCurrentDirectoryInExePath=1, cleared for the build process only.
- 1.0.0 opened with a Chrome bar (Praveen's screenshot) because assetlinks.json was not yet deployed.
- Praveen asked "how do I know it is safe / what if it bricks my phone": showed permissions (none), components, the
  only URL, signer and SHA-256; uninstall removes it; Play Protect / VirusTotal / rebuild-from-repo as checks.
- GO (2nd message; "here my GO" was refused by the guard because GO must come first). Live before: da60b5ff.
  Deploy exit 0, 56/56 tests -> version **bd7a6d89-c2c8-4390-abf3-4e4889b694e5**: assetlinks.json (200,
  application/json, no redirect; Google's Digital Asset Links API returns the statement), monochrome icon, test
  notification button (exactly one notification, fixed tag), SW v2 with notificationclick, rate-limit fix (9770558).
- APK 1.0.1 (versionCode 2, notifications on, same key; new permission POST_NOTIFICATIONS only), sha256 1199a954...
  Sent to Praveen's phone. Vectorize binding held back until the Ask index exists.

## 2026-10-05: Ask ZedPath LIVE (Praveen's GO)
- Praveen: "GO GO GO, don't ask for more goes, make all the AI features". (The guard later blocked once because an
  automatic "user hasn't heard from you" note counted as the latest message; a fresh "GO" cleared it. Fail-safe kept.)
- Corpus: 520 handbook passages (193 pages, printed page numbers) + 52 verified routes. Embedded with Workers AI bge-m3
  via a localhost-only dev route; Vectorize index `zedpath-ask` (1024, cosine) created and loaded (572 vectors).
- Retrieval calibrated on evidence (tools/ask/calibrate.ts): right page rank 1 for English and Tamil, rank 5 for
  Sinhala (0.551); off-topic max 0.474 -> MIN_SCORE 0.50.
- /api/ask: engine facts from the SAME assessOffering as /results (refactor pinned by a byte-exact test); model via AI
  Gateway `zedpath` (logs OFF to keep the "results not kept" promise; cache ON); never named; 30/day per device, 300
  per network, stored as daily-salted hashes (migration 0004, applied live).
- Live test found: gemini-flash-latest 503 "high demand", gemini-2.5-flash retired (404). Fixed with model fallback
  (flash-latest -> 2.5-flash -> flash-lite-latest -> 2.5-flash-lite on 404/429/5xx) + upstream error logging.
  After fix 6/6 live questions answered: English, personal (Computer Science chances match the results screen),
  Sinhala and Tamil answered in those languages citing p.50, off-topic -> honest "not found".
- Versions: f0d5b4e8 -> 9b93fa91 (logging) -> 5f096264 (fallback) -> 76c2856a (all places listed) -> next (tidy names).
  Screenshots + test run sent to Praveen's phone.

## 2026-10-05: My list, Compare, degree syllabi LIVE (Praveen's GO) + an unsafe source host
- Live before: bd923072. Deploy exit 0, 79/79 tests -> version **c221ddfc-e98d-4c4f-89b5-513b4868789a**.
- My list (US-301..303: order warnings BR-041/042, fix-the-order with confirm, copy Uni-Codes, drag handle on the
  right per Praveen, keyboard reorder on the handle), Compare (up to 3 courses), syllabi for 12 programmes from
  official university sources (0 Firecrawl credits; Law spot-check 30/32 verbatim, 2 paraphrases fixed).
  Live check: 026G 41 modules (uom.lk), 001A 55 (med.cmb.ac.lk); ETag now carries a syllabus-data fingerprint.
- One source host (see BLOCKED_HOSTS in worker/syllabi.ts) returned unsafe content during research. Never served
  or linked (tested); its page addresses removed from the public data file (89c841c, + test). Details given to
  Praveen privately; reporting to Sri Lanka CERT|CC is his decision. No copies were saved on disk.
  Praveen: "Do not visit it again" -> rule added to CLAUDE.md.

## 2026-10-05 (night): native Android app (Capacitor) built and sent
- Praveen: "make the proper native android apk" (option B). native/ = Capacitor 8.5 project, package
  com.teamkestrel.zedpath 1.1.0 (versionCode 3), API 36, plugins LocalNotifications/App/SplashScreen/StatusBar,
  loads the live site (web deploys update it), offline page in the APK, icons/splash generated from the logo.
- Built with JDK 21 (downloaded to %USERPROFILE%\.bubblewrap\jdk21) + Gradle 8.14.3: APK 3.4 MB, AAB 3.2 MB,
  apksigner verifies (v2), cert b63eec...98a8 (same key as the TWA). Permissions: INTERNET, POST_NOTIFICATIONS,
  RECEIVE_BOOT_COMPLETED, WAKE_LOCK, SCHEDULE_EXACT_ALARM (from the notifications plugin). Sent to Praveen (b38b9c9).
- src/notify.ts now posts a real native notification inside the app (7d041dc). NOT LIVE: Praveen's message
  "here u have the GO" did not start with GO, so the guard blocked deploys; the in-app test button appears after the
  next deploy (needs a message starting with GO). Praveen uninstalled the TWA + PWA and installs 1.1.0 fresh.
- Play Store notes for later: $25 account (Praveen), privacy policy + data safety, 12 testers x 14 days for new
  personal accounts before public release; internal testing link is possible immediately.
- GO (Praveen): deploy exit 0, 83/83 tests -> version **8e90be0e-c9e4-49d3-871d-3c6051b31532** (live before c221ddfc).
  Native notification code live: bundle index-CmKGXida.js contains it, served at /?source=android-app. Right after
  the deploy plain "/" briefly came from Cloudflare's edge cache (CF-Cache-Status HIT, old bundle); a cache-busted
  request showed the new one and both URLs served it within a minute.

## 2026-10-05 (late): exact-alarm fix, deploy 99da5707, app 1.1.1
- Praveen's test on 1.1.0: native notification worked, but Android showed ZedPath under "Alarms and reminders".
  Cause (plugin source): LocalNotifications defaults isExactNotification=true and opens
  ACTION_REQUEST_SCHEDULE_EXACT_ALARM when exact alarms are not granted.
- Fix (d798b6f): web passes isExactNotification:false (+ test); app 1.1.1 (versionCode 4) removes
  SCHEDULE_EXACT_ALARM / USE_EXACT_ALARM (also avoids Google Play's restricted-permission review).
- GO: deploy exit 0, 83/83 -> version **99da5707-8d9f-43cc-bd30-3358bc641d68** (live before 8e90be0e). Live bundle
  index-ByBJtb-u.js contains isExactNotification:!1 at the app's start URL. THEN 1.1.1 sent (apksigner verifies,
  cert b63eec...98a8; permissions INTERNET, POST_NOTIFICATIONS, WAKE_LOCK, RECEIVE_BOOT_COMPLETED).
- Praveen: "That's my first native app. Yey!"

## 2026-10-11: pipeline test deploy e2501c73 (Praveen's GO)
- Change: welcome-screen heading "ZedPath" -> "ZedPath." (src/screens/Onboarding.tsx), a visible marker to prove the
  build -> deploy -> live path still works after six days.
- Runbook: 83/83 tests, build green, marker found in the bundle; whoami = Stacklineops@gmail.com's Account
  (e6474e41...); GO; deployed version e2501c73-d7d6-450e-aa0e-76674175840a (previous 99da5707).
- Verified LIVE with a cache-busted fetch: the live page serves bundle index-CtopB9aI.js containing "ZedPath.";
  /api/health and /api/meta return 200.
- Rollback (needs GO): npx wrangler rollback 99da5707-8d9f-43cc-bd30-3358bc641d68
- Open: guard update for the repo rename is half-done and uncommitted (the permission system blocked my edits on
  2026-10-06). Pushes work; test-guard.sh still expects the old repo name.

## 2026-10-11: CR-002 live — Journey, Alerts, Groups, My list tab, Ask layout (Praveen's GO "all in one go")
- Asked for in Praveen's screen recording (Gate 1 mock-ups 4 to 9). Plan approved with: all five today, no SMS/email
  (no domain yet: Android reminders + calendar file), senior badge by invite codes, test dot removed.
- Design first: ZP-DOC-05 revised (CR-002 section + migration 0006 appendix). Data placed where each kind already
  lives: steps/notices in a bundled read model (quotes verified verbatim at build; mutation-checked); personal items on
  the phone; groups/invites/reports/blocks in D1 (0006, FKs + CHECKs + partial unique indexes + redemption trigger);
  messages in one GroupRoom Durable Object per group. Seniors reuse the existing SENIOR role. 0005 loads 121 courses
  and 20 institutions for the foreign keys.
- Tests: 126 (was 83). Local end-to-end on wrangler dev: two-user live chat, senior badge, invite reuse refused,
  moderation refused a harmful message, rate limit. Two real bugs found and fixed there: posts handled concurrently
  (second post skipped the rate limit and could overtake the first) -> posts now processed in order; non-ASCII
  header for the badge -> URI-encoded.
- LESSON: `wrangler dev` runs the BUILT copy (dist/zedpath) with the Vite plugin. Run `npm run build` before every
  local test, or you test old code (cost ~20 minutes today). Port 8787 was taken by other projects' dev servers: used 8899.
- Deploy runbook: whoami = ZedPath account; D1 backup first (C:/Users/prave/zedpath-backups/zedpath-before-0005-20261011.sql,
  97 rows); migrations 0005+0006 --remote; deploy version 3784f9c3-6b39-4451-af00-d2601900ec49.
- Verified LIVE: /api/journey (5 steps, 5 notices), /api/groups 401 without login, throwaway account joined group 012,
  posted over wss, message received; account deleted -> its message purged from the room (wipe path proven in prod).
  Live page serves the new bundle (index-BacDiSRm.js).
- Not done: Gemini not called (Praveen's instruction; Ask layout checked with a fixed sample answer). No senior invite
  created in production: Praveen chooses the senior (node tools/groups/make-invite.ts <Uni-Code> <year>, then the
  printed --remote command with GO). UGC site timed out twice, so no UGC dates: steps show the official rule instead.

## 2026-10-11 (later): search, Sinhala/Tamil, compulsory accounts (CR-003), Ask answer card (CR-004) live as e5e2d55b
- Search: subjects (About you) and courses (all bands), one tested matcher with short forms and Uni-Codes.
- Sinhala and Tamil: ~480 interface strings, dictionaries forced complete by TypeScript; test checks placeholders,
  bold tags and script. Translated by two parallel AI agents; marked in-app as AI translation pending native review.
  Official names and quotes stay in English as published.
- CR-003 (Praveen's decision): account required at start with full name, email, Sri Lankan mobile, birthday and
  consent; student_contact (0007) in its own table, not unique, not verified yet. README, business case, app privacy
  text, ZP-DOC-05 updated. Existing accounts complete their details on next open. Offline is never treated as no account.
- CR-004: Ask answer card (verdict, show more, source chips, ZedPath-built actions, follow-ups, feedback to
  answer_feedback 0008 with nothing identifying the student, app language sent with the question).
- Business case exported as ZedPath_Business_Case.docx (project folder, not committed; Downloads).
- Deploy: whoami ZedPath; D1 backup zedpath-before-0007-20261011.sql (241 rows); migrations 0007+0008 --remote;
  version e5e2d55b-2f5b-4e97-a073-adc29eea8111. Verified LIVE: sign-up without contact 400 (fullName), with contact 201,
  /me returns normalised contact, feedback validation 400, throwaway deleted 204, live bundle index-DHoca4ZP.js has
  Sinhala, Tamil and the Ask card. 152 tests.
- Open: guard repo-rename edit still uncommitted (needs Praveen's permission); Ask not exercised live (no Gemini calls,
  as asked); translations need a native-speaker check.

## 2026-10-11 (afternoon): video-2 fixes, CR-005 group rules — built and tested locally, NOT yet live
Praveen's walkthrough video (08:50) plus three messages ("remove the resit A/L option", "groups should have rules",
"WhatsApp-style groups"). Commits, each with tests:
- 239d548 "Name" label; "Sit the A/L again" tile removed; numbers on every cut-off chart point; Ask box pinned to the
  bottom; a new account goes straight to About you.
- 89e5166 Compare: every Compare button opens it; columns swipe (scroll-snap); "+" column on the right opens a picker
  (search your Safe/Likely/Reach courses, or My list).
- 9cb2337 Ask: route citations show the route's name (the index stored research notes such as "sources/ifsl_faq.html",
  which looked like broken links); links are https-only and space-escaped (safeUrl); handbook citations link the UGC
  handbook; "See it in ZedPath" opens the route page. Achievements/interests are sent with the question (validated by
  parseExtras, never stored); ZedPath's own special-intake rule (now shared/account.ts) becomes an engine fact, and the
  special-intake passage is retrieved too. Five demo suggestion chips. Both official PDFs checked to load via WebFetch.
- 894c631 Groups (CR-005): rules accepted before joining, server-enforced (join 400 without the current version; live
  room 403 for a member whose group_member.rules_version is not current; migration 0009 adds that column + CHECK);
  phone numbers and emails refused in messages; popular groups (001 008 012 016 018 025); labelled sample conversations
  (shared/group-samples.ts, read-model, not stored, cannot be reported); WhatsApp-style list, room, bubbles, composer.
- 79beb09 Journey: checklist of the student's own next steps (results, list, compare, aptitude tests, deadlines, apply
  to the UGC with its handbook quote) replaces the UGC step list. Notification settings in Me (7-day / 1-day reminders,
  8 am / 6 pm, bell count), on this phone; defaults = previous behaviour (pinned by tests).
- Docs: ZP-DOC-05 CR-005 section + appendix (migration 0009), docx/pdf rebuilt. README tests 164.
- Verified: tsc clean, 164/164 tests; local build clicked through at 390x844 (groups, rules, room, journey, me, compare,
  course chart, ask). Ask was NOT called against Gemini (quota rule).
- To go live (needs Praveen's GO): D1 backup, then migration 0009 on the live database (it only ADDS a nullable column),
  then the new version. Reversal: roll back to e5e2d55b (the old code ignores the new column).

## 2026-10-11 (afternoon): 52b0e1af LIVE (Praveen's GO)
- whoami: Stacklineops@gmail.com's Account (e6474e41...). D1 backup C:/Users/prave/zedpath-backups/zedpath-before-0009-20261011.sql
  (257 rows) -> migration 0009 applied remotely -> deploy, version **52b0e1af-cd75-4944-9139-55b54001f1ee**.
- Live checks (throwaway account, deleted after): sign-up 201; popular groups listed; join without rules 400, with rules
  200 + rulesAccepted; bundle has the rules sheet, Compare "+", Journey checklist, notification settings.
- Gate 3 documents committed (df714c2): business case v2 (9 pages), AI Usage Report (2 pages), demo script.

## 2026-10-11 (midday): 6cbd4cbe LIVE (Praveen's GO) + Gate 3 documents
- whoami ZedPath account; no migrations pending; 164/164 tests; deploy -> version **6cbd4cbe-7a69-4183-8e81-cff9599e4274**.
- Live check (throwaway account, deleted): Physical Science group (013) history = 5 labelled sample messages incl. the hostel Q&A.
- Gate 3 files committed: Kestrel_Business_Case_Document (final, Praveen's edits + layout fixes), ZedPath_Presentation.pdf,
  Kestrel_AI_Usage_Report.pdf, Kestrel_Declaration (sign before upload), ZedPath_Demo_Script.md (Kurunegala PhysSci student).

## 2026-10-11: 8daa557b LIVE (Praveen's GO): test-notification button removed from Me; live bundle checked (button code gone).

## 2026-10-11: d6323d59 LIVE (Praveen's GO): Courses press-and-hold multi-select -> Add to my list (addManyToList, tested); 165/165; live bundle checked.

## 2026-10-11 (afternoon): f589f1a8 LIVE (Praveen's GO): CR-006 + Ask fixes + avatars
- whoami = ZedPath account (e6474e41...). Backup: C:/Users/prave/zedpath-backups/zedpath-before-0010-20261011.sql (56 KB).
- Remote D1: migration 0010 applied (255 offerings, group_rules_acceptance with 1 carried-over row, journey_course/notice/step).
  Expand-then-contract: group_member.rules_version kept but unused, so rolling back code to d6323d59 stays safe; a later migration drops it.
- Live check (throwaway account, deleted after): signup 201; journey empty; follow 136L + R043 204; tick RESULTS 204; tick UGC_APPLY 409
  (not open yet); avatar a05 200, bad avatar 400; DELETE /me 204 and journey rows cascaded to 0. Avatars a01/a12 served as SVG; /api/me/journey 401 without session.
- Tests 179/179, tsc -b clean. Docs 01-04 at 2.0 (draft) awaiting approval; ZP-DOC-05 updated for 0010.

## 2026-10-11 (evening): 40628ac5 LIVE (Praveen's GO): Back from Create account returns to Welcome (onboarded set only after sign-up/log-in); Welcome team line "Team Kestrel · Undergraduate bracket · IntelliCon '26" (en/si/ta). 179/179. Live check in a fresh browser: team line shown; English > Skip > signup > Back lands on Welcome.

## 2026-10-11 (evening): ef419fb6 LIVE (Praveen's GO): Back on Create account / Log in while logged out clears the onboarded flag and opens Welcome. 40628ac5 missed phones that still had the old flag (my live check used a fresh browser; lesson: test the user's actual state). Live check with the old flag set: signup > Back lands on Welcome.

## 2026-10-11 (evening): demo account + 53572556 LIVE (Praveen's GO)
- Demo account kasun_demo (sample student Kasun Perera, placeholder contact) created on live with tools/demo-account.ts (same sign-up API and PBKDF2 as the app); login checked (200, profile and extras back).
- Ask suggestions built from the student's own details (src/ask-suggest.ts): chances, best achievement vs the Reach course in the list, interests, aptitude test, student loan; en/si/ta; 183/183.
- Live check: logged in as kasun_demo with Physical Science Colombo in the list; Ask shows the five questions exactly.
- Praveen: delete the demo account, he creates it himself. kasun_demo deleted via DELETE /me (204; login now 401). Username free.

## 2026-10-11 (night): 413c11d5 LIVE (Praveen's GO): demo mode + solid top bar
- ?demo=kasun prefills sign-up and About you with the sample student (src/demo.ts; off by default, tab-only, consent never pre-ticked). 185/185.
- Live check: with ?demo=kasun the sign-up fields are filled; without it they are empty.

## 2026-10-11 (night): f48393ad then 7ab12039 LIVE (GO): demo mode kept on the phone (localStorage) and saved on first open of ?demo=kasun, so the installed app is prefilled. Live check: demo link, then plain start link -> form filled.

## 2026-10-14: 2c1ee555 LIVE (Praveen's GO): intro guide rebuilt (7 slides, animated app scenes, hub drawing on slide 1, Example tags, swipe/Back, 24 px dots, fits 320 px in en/si/ta); expired session -> Log in (SESSION_LOST event) instead of "Please log in" in screens; e2e test files kept out of tsc projects.
- Context: 20-agent test campaign (1,053 executed cases) + ZP-DOC-06/07/08 + Test Summary Report pushed on 12 Oct. kasun_demo deleted at Praveen's request, which left his phone's session stale (the "Please log in" report).
- Live check: intro shows 7 dots and the hub scene.

## 2026-10-14: 57b54596 LIVE (Praveen's GO): avatars are now plain silhouettes in 12 colours (own artwork; Multiavatar tried and dropped before deploy, DiceBear removed). Same codes a01..a12, no data change. Live check: all 12 SVGs match the new files (edge took a moment to update).

## 2026-10-14: f974eb8a LIVE (Praveen's GO): intro slide 5 example switched to sports (national athletics medal; special intake within 0.2 of the cut-off, extra Sports Science places, handbook p.166). Live bundle contains the new text.

## 2026-10-14: 926c9217 LIVE (Praveen's GO): demo student now has a national sports achievement (All Island School Games: Athletics 400 m, 2nd, 2024; a real Ministry of Education event, sample student) and interests Sport, Making and engineering, Maths; demo data in shared/demo-data.ts with a server-acceptance test. R027 ITUM link now https://itum.mrt.ac.lk (verified as ITUM's site); test-campaign D-08 http item closed. Live: bundle has the new demo data, /api/routes and /api/journey serve the https link; R027 open until 19 Oct.

## 2026-10-14: 00c551a7 LIVE (Praveen's GO), from his review video
- Bug of mine fixed: the intro's scene CSS reused .list-card/.chat/.bubble and had narrowed every list (Courses, Groups) and leaked into Ask since 2c1ee555; all scene rules now scoped under .scene.
- Courses keeps one screen across its tabs, so a selection spans Very likely / Possible / Unlikely; select bars show the count as a badge (buttons no longer wrap).
- Bands renamed Very likely / Possible / Unlikely (Praveen's choice from 4 options) in every sentence, en/si/ta, with a one-line meaning under the tabs (BR-032 wording). Internal codes SAFE/LIKELY/REACH unchanged.
- Tabs and the See why row wrap in Sinhala/Tamil. Open: Tamil Paths still ~14 px too wide at 320 px.
- Live: bundle has the new labels; scoped CSS served, old global rule gone.

## 2026-10-14 (evening): Gate 3 final video re-recorded and submitted by Praveen (deadline extended). Live = 00c551a7. Open items: Tamil Paths ~14 px too wide at 320 px; test-campaign findings D-01..D-07, D-09..D-13 (Summary Report); docs 01-04 await approval; signed declaration and old business-case drafts deliberately not in the public repo.

## 2026-10-15: 59ad7760 LIVE (Praveen's GO): CR-007 Try the demo
- Backup C:/Users/prave/zedpath-backups/zedpath-before-0011-20261015.sql (99 KB); remote D1 migration 0011 applied (account.demo_expires_at + partial index).
- Live check: demo tap 201 (demo_..., demo=true, PHYS/KUR/1.4200, athletics achievement); /me 200; report 403 (demo read-only); Origin null 403 (D-03 fixed); DELETE /me 204, then 401. Two test demo accounts created and deleted. Welcome button present in the live bundle.
- Also today: ZP-DOC-01..04 v2.0 approved and tagged; leak-scan fixed (--no-textconv, new refs scan only unpushed commits); tag pushes need http.version=HTTP/1.1 on this network; Cloudflare security-audit skill vendored locally (gitignored) and a deep audit running; UGC University Statistics 2024 reviewed (hostels Ch.7 and admissions Ch.2 proposed).
- Local dev: wrangler state moved out of OneDrive (--persist-to scratch) because OneDrive locks froze it; the local rate-limiter binding then fails (login/demo 500 locally only).

## 2026-10-15 (after 59ad7760): built, committed, NOT yet deployed (awaiting GO)
- University facts (UGC Sri Lanka University Statistics 2024, Ch 2/3/4/7) on course pages; 4 extraction agents, double-checked, hand spot-checked (Colombo hostels 5152/38.5%, admitted 3728; Sabaragamuwa 9736). D-05 weak-ETag 304 fixed.
- Aptitude tests for the 24 offerings (22 official notices, dates re-read by me on the official pages; Sabaragamuwa -> joint test). R042 gains the TVEC NVQ 5/6 -> 7 quote and UoVT's 17 programmes.
- Security audit run-1 (Cloudflare security-audit skill, 37 agents, report outside the repo): 0 confirmed (no sandbox on this laptop), 17 needs-validation, 1 rejected. Fixed: leads 1/5 (demo password removed, never prefilled, demo flag cleared with the phone), 2 (sockets closed on logout/logout-all/recovery/leave), 15 (#/ask links only fill the box), Ask null-Origin 403. Open: 3, 4, 6-14, 16, 17, email-regex gap.
- Research safety: one Sabaragamuwa practical-test page blocked by SHA-256 fingerprint (Praveen: block that page only; www.sab.ac.lk syllabi stay); check-url tool; CLAUDE.md rule 1; DAT-054.
- Tracer studies researched (UGC 2018 study of 2014/15 graduates; Ministry Progress Report 2024 Table 4.5; Kelaniya 2020; LFS 2025): data/ugc/tracer, not yet in the app (needs Praveen's decision on presentation).
- On GO: check remote D1 for a kasun_demo account and delete it (its password was public), then deploy and verify live.
- Tests 515 + 6 expected-fail + 21 opt-in; build green.


## 2026-10-15 (later): all audit hardening done (committed, not deployed)
- Leads 2,3,4,6,7,8,10,11,12,13,14,15,16,17 fixed with tests (session-kick, hardening, groups, owner); lead 9 kept per username on purpose (school labs share an IP), Turnstile planned. D-12 fixed. 532 tests pass, 0 expected-fail.
- Migration 0012 group_room_seen (designed in ZP-DOC-05) must be applied remotely BEFORE the deploy.
- On GO: whoami, backup, check+delete kasun_demo (public password), migrations apply --remote (0012), deploy, live checks.
- Decision (Praveen, 2026-10-15): job rates by field (tracer studies) NOT shown in the app yet: data too weak (UGC study 9 years old, 25% response; Ministry 2023 figures combine differing surveys). Extract kept in data/ugc/tracer/ for a newer national UGC study.

## 2026-10-15: 75e06963 LIVE (Praveen's GO)
- Backup C:/Users/prave/zedpath-backups/zedpath-before-0012-20261015.sql (101 KB). Deleted kasun_demo and kasun_demo2 (public password) through DELETE /me so their room messages were purged too. Remote migration 0012 applied.
- Live checks: course 136L serves 5 university facts (admitted 2655, students 9736, hostel 3104, welfare 3075, graduates 1255); 023G aptitude notice (Moratuwa, 2025/26, past); weak ETag -> 304 (D-05); null Origin on Ask feedback -> 403; demo tap 201 then deleted 204; bundle has the facts card and no demo password.

## 2026-10-15: 97eab403 LIVE (Praveen's GO): University facts without the Mahapola/Bursary line (4 facts); ETag includes the fact count. ZP-DOC-01..04 v2.1 approved and tagged. Live: course facts are ADMITTED/STUDENTS/HOSTEL/GRADUATES only.

## 2026-10-18: 2a917c59 then 2b11af0d LIVE (Praveen's GO): Compare and multi-select fixes from Praveen's phone review
- Compare "+" looked dead: the picker opened below a tall table, off-screen. Now it opens above the table and scrolls into view; a new column scrolls to sit beside the sticky labels; the table has end room so no column is half-hidden under them.
- Multi-select tip is now a tinted box with an icon and steps (en/si/ta). Compare takes up to 3: with more ticked the button is off and a line above the bar says so (it used to drop the rest silently). Selecting to add to My list stays unlimited.
- Wrangler was found logged in to the salon account before the deploy: stopped; Praveen switched it back by hand; whoami showed e6474e41 before both deploys.
- Live checks (demo login, 390x844): tip box shown; 4 ticked -> Compare disabled + message, buttons on one row; 2 ticked -> Compare -> "+" opens the picker -> Design added, column fully visible. 532 tests pass.

## 2026-10-21: dd209eea LIVE (Praveen's GO): desktop layout
- From 1024 px wide: the bottom bar becomes a side navigation rail; content 880 px (Paths, course page and Compare 1160 px); Paths and the course page split into a sticky summary column and a detail column. Below 1024 px nothing changes (split wrappers are display:contents; phone screenshots compared pixel by pixel).
- Wrangler was found on the salon account again before the deploy: stopped; Praveen logged out and in by hand (first attempt failed the OAuth state check because of an old login tab); whoami showed e6474e41 before the deploy.
- Local demo login still fails (local rate limiter); the desktop look was checked by injecting the new CSS on live, then verified on live after the deploy (1440x900 Paths and course 081E; 390x844 Paths unchanged). 532 tests pass.
- Also today: Kestrel #1 of the 15 Shark Tank finalists (buildathon 4.50); Shark Tank deck drafted (claude.ai artifact); judges' feedback summarised. Goal: top 3, grant not equity.

## 2026-10-21: 709586ee LIVE (Praveen's GO): desktop polish
- Full-width top bar: the ZedPath logo sits in the corner above the rail. Wider content (1040 px; Paths, course and Compare 1440 px); other-path tiles 2 across and larger so the Paths columns end level (Praveen: "looks emptier than it should be" on a 1870 px screen).
- whoami e6474e41 before the deploy; verified live at 1871x900 (Paths) and 390x844 (phone unchanged).

## 2026-10-21: 209a0c04 LIVE (Praveen's GO): Paths dashboard on desktop
- Praveen chose option A of three (dashboard): results banner across the top with the ring on the right, a row of cards (special intake, hidden courses, My list), other paths 3 across. Install button says "this device" (en/si/ta). Verified live at 1871x900; phone 390x844 unchanged.
- Then (committed f3fe978, not deployed): collapsible side menu with a glass menu button, remembered per device (zedpath.nav.v1), TC-139 (536 tests pass). Not yet seen in a browser: check live right after the deploy; rollback target 209a0c04.
- Docs (9a46b08): ZP-DOC-07 desktop layout section and VR3 row; ZP-DOC-08 TC-139 and results of 21 October; Test Summary Report; README counts. Rebuilt.

## 2026-10-21: 4eb47d89 LIVE (Praveen's GO): collapsible desktop side menu
- whoami e6474e41 before the deploy (a mid-turn GO was correctly blocked by the guard; deployed on the next GO).
- Verified live at 1440x900: open by default (icon and name), the glass menu button collapses it to icons only (aria-expanded false, label "Expand menu", saved as collapsed), still collapsed after a reload; phone 390x844 unchanged.
- Pitch numbers (Shark Tank deck): .lk domain is LKR 8,000 a year (Praveen), so the year-one running cost is LKR 82,500 (was 78,100 with a 3,600 domain): break-even 169 Plus students (1.7%), about LKR 6,900 a month, margin about 58%; ask buffer 17,500.

## 2026-10-23: a07ba610 LIVE (Praveen's GO): VR4 from his screen recording
- My list: + Add a course box below the last course opens the course picker; green added confirmation with a tick (Courses, course page, My list). TC-140; 539 tests.
- Verified live 390x844 (demo): 2 ticked on Courses then Add: "Added 2 courses to My list."; My list + box opened the picker; picking Design: "Added 1 course to My list.", badge 2, Design gone from the picker.
- New Shark Tank deck (YC order, 18 slides, one screen per feature) as a separate artifact; Marketing Playbook answers PDF in Downloads.

## 2026-10-23: 6fcb35a9 LIVE (Praveen's GO): CR-011 preference-list guidance
- Praveen found (ThuSh LK videos) that our "Fix the order" advice was wrong; the UGC handbook 2025/26 p.112 confirms the order must follow the student's own preference. Removed Fix the order / proposeOrder (FR-305 withdrawn); Safe-above note is now information; no-Safe note advises listing as many eligible courses as possible; "What you need to know" card with six UGC rules and handbook pages (FR-312). TC-141; 543 tests.
- Verified live 390x844: a Safe-Likely-Reach list shows the blue note (no Fix button) and the six rules with p.112, p.112-113, p.112, p.114, p.116, Section 2.2.
- Docs: ZP-DOC-01..04 2.2 (draft, awaiting approval), 07, 08 rebuilt. New deck slide 8 reworded and its screenshot retaken.
- Next: CR-012 UGC application co-pilot (on-phone only).

## 2026-10-23: 4450bed1 then 0391423d LIVE (Praveen's GO): CR-012 UGC application co-pilot
- Apply to the UGC, step by step (from My list, #/apply): personal checklist, every UGC form field ready to copy (pre-filled from account and results), print-and-post tracker; every item cites the UGC handbook 2025/26 Section 5; answers only on the phone (zedpath.apply.v1). TC-142; 547 tests. 0391423d = singular wording fix ("1 course needs").
- Verified live 390x844 (demo): checklist personalised (O/L copy for 1 course, principal, aptitude for Landscape Architecture); PERERA K / KASUN PERERA; typed address saved in localStorage and in zero network requests; the My list button opens #/apply when not under the tab bar (an earlier scripted tap hit the Journey tab over it).

## 2026-10-23: 87a8eb99 LIVE (Praveen's GO): guide instead of inputs; "Free"; checked date from data
- CR-012 revised: the UGC form fields ZedPath does not know are guides (no input boxes), button and screen "Guide to applying to the UGC" (en/si/ta); only two answers + ticks on the phone, older typed details deleted on load. Other paths: zero cost shows "Free", never "Rs 0"; the "Checked against official sources on ..." date is the latest retrieved date in the group. 551 tests.
- Verified live 390x844 (demo): heading and guides shown; planted legacy apply data reduced to the two answers; DIPLOMA routes show "Free"; checked date 5 Oct 2026 (data not yet refreshed).

## 2026-10-23: 62c9f84f LIVE (Praveen's GO): other-paths refresh to 23 Oct 2026
- Four research agents re-checked all 52 routes on official sources (rules 1-8); every change spot-checked by the main session. New files data/routes/routes-2026-10-23.json (51 routes) and data/alerts/notices-2026-10-23.json (adds the OUSL BSE alert). Changes: R002 register 34 institutes / 308 programmes; R023 OUSL BSE closes 7 Nov 2026 (was 15 Nov), awareness sessions; R027 ITUM closed 19.10.2026, Gazette No. 2507; R040/R041/R043 deadlines passed; R047 ICCR IELTS 6.0 / TOEFL B2 from 2027/28; SLIATE links moved to apply.sliate.ac.lk; R026 BIT linked to UCSC, unverifiable facts withdrawn; R029 CMA withdrawn. Details: data/routes/ROUTES_REPORT.md.
- Four hosts returned unsafe content (hidden spam, script banner, server error output, casino spam) and joined BLOCKED_HOSTS (now exported; Ask's safeUrl refuses them too, ASK-047). Praveen told privately.
- Ask corpus rebuilt and re-embedded (data/ask, gitignored). Route vectors for the live index: data/ask/vectors-routes.ndjson (51); route-R029 must be deleted from zedpath-ask. Both GO-gated.
- Tests 553 passed; ZP-DOC-08 rebuilt (TC-143 routes-free added; TC-106, TC-127 extended).
- Expansion research (Praveen: more private degrees and professional bodies) running/landed: Section 25A institutes 18-34 and ACCA/CA BSc/SLIM/IBSL/CIMA Cert BA reported; 1-17 pending. Not in the data yet.
- Deployed 62c9f84f (whoami e6474e41). Ask index zedpath-ask: 51 route vectors upserted (changeset 37e40344), route-R029 deleted (c06d1da5); Ask itself not exercised (Gemini quota rule).
- Verified live: /api/health rulebook generated 23 Oct; /api/routes 51 routes, no R029, R018 -> apply.sliate.ac.lk, R023 closes 7 November 2026, R026 -> UCSC, R047 India (ICCR), no blocked host anywhere in the payload; /api/journey alerts include R023 2026-11-07. Demo at 390x844: Diplomas list "Checked against official sources on 23 Oct 2026.", OUSL BSE first with "Open", SLIATE "Free".
- Expansion research all landed (Section 25A institutes 1-34: register solid, fees published for only 4 institutes; professional bodies ACCA/FIA, CA BSc, SLIM, IBSL, CIMA Cert BA). Waiting on Praveen's two decisions before adding to the data.

## 2026-10-23: 86bac10c LIVE (Praveen's GO): "Free" fix, CMA/BIT kept, other paths expanded to 102
- Praveen: "why are all prof bodies free" (Number(null) is 0: 19 routes showed Free) -> Free only for a published 0; "Up to Rs ..." for a maximum or free places. "U have reduced the stuff we had" -> CMA and BIT facts back as checked 5 Oct, sites not linked (sourceUrl null, DAT-030 pinned). "put all" -> R053-R102: all 31 Section 25A institutes with programmes (titles read from the register by the main session), 11 foreign degrees (labelled), KDU fee-paying, ACCA/FIA, SLIM PGDip/PCM, IBSL DBF/CBF, CIMA Cert BA. Every field spot-checked on its official page. Commits 7fa71f3, 28f1bee; 560 tests.
- Deployed 86bac10c (whoami e6474e41); Ask index: 102 route vectors upserted. Verified live: /api/routes 102 (PRIVATE_DEGREE 60, PROFESSIONAL 11), Free only R018-R022 + R037-R039, R029 present, no blocked host in the payload. Local demo at 390x844: SLIIT page (Programmes (35), "Not published on a page ZedPath could check"), KDU page.
- Praveen next: "With real costs for each" -> fee research running (25A institutes; foreign degrees and professional bodies).
- Praveen: "Block" (23 Oct): two more hosts in BLOCKED_HOSTS (unsafe content, not linked); R007 keeps its handbook source, no site link. 560 tests. Deployed bcf3a1f8 (Praveen's GO, whoami e6474e41); live: 102 routes, R007 officialUrl null, blocked host absent from the payload.

## 2026-10-23: 91fedbf0 LIVE (Praveen's GO): real costs with what they cover
- Praveen: "With real costs for each". Two fee agents + main-session spot-checks of every number on the official page. 51 of 102 routes show a cost (was 42). New `cost_basis` (TOTAL, PER_SEMESTER, PER_YEAR, PER_SUBJECT, TO_REGISTER) shown with every amount (page, list, Ask corpus; en/si/ta). ICBT placeholder prices rejected; CIMA GBP tier unconfirmed so linked, not shown. TC-145; 564 tests. Commit f50c5aa.
- Deployed 91fedbf0 (whoami e6474e41); Ask index 102 route vectors upserted. Verified live: /api/routes SLIIT "Rs 345,000 to Rs 460,000" PER_SEMESTER, CA "Rs 6,100" TO_REGISTER, AAT TO_REGISTER, SLIIT-LJMU per semester; demo list at 390x844 shows "... a semester". Note: /api/routes has max-age=300, so phones may show the old list for up to 5 minutes after a deploy (by design).

## 2026-10-23: 32b72884 LIVE (Praveen's GO): search inside other paths + CR-013 career-first mode
- Search (Praveen: "searchable", "Inside each path", "search icon left to profile icon"): top-bar icon on group lists; name, institute and its initials (SLIIT, NSBM, OUSL), group words, programme titles; matched programmes shown. TC-146. Commits 5441d59, f38840a.
- CR-013 (Praveen: "outcome driven mode ... who he wants to become ... below mylist pill"; chose curated careers, core version tonight): 12 careers (en/si/ta) -> banded UGC courses, courses closed by subjects, other paths, licence steps only with a checked source (SLMC: doctor, dentist). Law College site had injected spam: blocked, Praveen told privately; no lawyer licence step. TC-147; US-509, FR-317 to FR-319 (2.2 draft). Commit adcb0d8.
- DEPLOY LESSON: the first deploy after GO (14efe16d) shipped the PREVIOUS bundle: `npm run build` failed at tsc (a shared test imported a Worker file; vitest does not type-check, so 577 tests passed) and `wrangler deploy` ran anyway as a separate command. Live content was unchanged (= 91fedbf0). Fixed by moving the test to worker/ (af484e1, 312d783); redeployed as 32b72884 with the deploy chained after a green build and a bundle grep. Always: `npm run build && <bundle check> && npx wrangler deploy` (or `npm run deploy`), never separate commands.
- Verified live (demo, 390x844): Paths home "My list | Who do you want to become?"; #/goal/engineer lists the demo student's engineering courses with bands; Private degrees search "law" -> "6 of 60 match".

## 2026-10-23: 18ab1527 LIVE (Praveen's GO): CR-014 groups for other paths (migration 0013)
- From Praveen's 6 pm screen recording: career card hidden for now; five standing path groups (accounting; marketing and banking; OUSL; Customs; MSO) with labelled sample chats; demo shown only joinable groups (no more "The demo can join groups that already exist"); rules in a small centred window (Cancel / Agree and join) that joins and opens the group. Commit 89bc001; TC-148, MIG-030; 582 tests.
- Migration 0013 rebuilds course_group with kind PATH (referencing tables copied out, dropped first, recreated, refilled; ids kept) and contracts group_member.rules_version (local DB had never had it: early 0009). Local apply OK before remote.
- Sequence (GO): whoami e6474e41 -> remote backup (wrangler d1 export, 112 KB, 713 rows; kept in the session scratchpad, NOT in the repo: personal data) -> migrations apply --remote 0013 OK; counts unchanged (9 groups, 8 members, 0 reports, 8 seen) -> build-gated deploy 18ab1527 -> live demo: home shows only My list; Groups shows "Groups for other paths", no error; tapping Customs opens the rules window; Agree and join opens #/group/13 with its sample chat. D1 after: 5 path groups + 12 others (9 old + 3 popular created), 9 members, 9 seen.

## 2026-10-23: b8c8ae8c LIVE (Praveen's GO): VR5 welcome screen and logo
- From Praveen's 18:37 desktop recording: Try the demo first (gold, pulsing unless reduced motion) above the languages; language tiles only select (demo or the new "Create an account" opens in that language); full-screen two-column welcome on desktop; top-bar logo links home. Commit fa4d6c7; 582 tests.
- A mid-turn GO was refused by the guard (only a GO that is the latest message counts); deployed after the next GO, build-gated. Verified live at 1440x900: welcome is a two-column grid with the demo button; choosing Tamil keeps the page and switches it; Try the demo opened #/paths in Tamil; logo from My list returns to #/paths.
- Deck (Shark Tank, artifact v26): problem slide rebuilt (281,810 / 176,527 / 42,937 + three points), insight moved before the solution and made definitive (age of AI), solution slide with a large QR, insight 2 removed, six screenshots enlarged to 960 px without cropping.

## 2026-10-23: 2249404d LIVE (Praveen's GO): CR-015 scholarships and loans
- Praveen: "in our app we dont have scholarships. Why?" Answer: only the 6 foreign government scholarships existed (R046-R051); Mahapola/Bursary hidden on 15 Oct; loan scheme and scholarships deferred to R2 in ZP-DOC-01.
- Built with two background agents (Praveen: "use separate agents"): code agent (commits 1261b8f, d458b14: SCHOLARSHIP_LOAN group, for_routes + Ways to pay computed in the build, no cost or Free on a scheme, si/ta search fix) and research agent (scratchpad only, rules 1-8 restated).
- Main session spot-checked every fact word for word (UGC handbook p.8, IFSLS handbook 1.1-1.7 and 3.3, Ministry notice, mahapola.lk, sliit.lk, iit.ac.lk). Appended R103-R107 (SCHOLARSHIP_LOAN) and R108 (moved to SCHOLARSHIP_ABROAD); dropped the 17-institute name list from R105 notes (contains a blocked host name). No D1 change.
- Tests: tsc clean, 604 passed / 21 skipped; build green. TC-149..154 added to ZP-DOC-08.
- Local click-through blocked: POST /api/auth/demo 500 on wrangler dev (rate-limit binding runs remotely), so verified on live instead.
- Deploy: whoami = Stacklineops (e6474e41...); build + bundle grep ("Scholarships and loans", Mahapola) + deploy chained. Version 2249404d-a57d-4776-aa23-7525b35f154f. Rollback target b8c8ae8c-0dc1-4e43-a840-00b7d890c070. No D1 change.
- Live checks: /api/routes 108 routes, SCHOLARSHIP_LOAN = R103-R107; R054 waysToPay [R105, R106]; no cost or Free on R103. Headless demo: home shows the 7th tile (12 = 5 own + 7 abroad), the group lists the 5 schemes then "Study abroad scholarships".
- Not done: Vectorize re-embedding of the 6 new route passages (Ask cannot cite them yet; remote step).
- Deck (artifact FRG3sFD9LjUqruwqavpkBT) v31-37: new Other paths slide, Journey with My steps + notifications line, AAT group chat, Compare slide (099L vs 136L, from the live demo), market slide as TAM/SAM/SOM (Gate 1 numbers), link under the QR, ask = LKR 200,000 for 5%.

## 2026-10-24: 5df3fc04 LIVE (Praveen's GO): Ask on Claude Haiku 5.5; waiting steps
- Shark Tank pitch done (deck v76, cue cards). Sharks asked to meet after.
- Ask now calls claude-haiku-5-5 first through AI Gateway (secret ANTHROPIC_API_KEY set by Praveen), Gemini chain as fallback. Deploys: 774b6d73 (Haiku added) -> 5b9b76d4 (no temperature: Haiku 5.5 rejects it, 400) -> 7a7dda16 (targeted placement near api.anthropic.com: LK requests ran in HKG, where Anthropic 403s and Google says "User location is not supported") -> 179ba155 (token/unusable-reply logging; malformed VERDICT falls back, ASK-052) -> 5df3fc04 (thinking disabled: it used the whole 1024-token budget; waiting steps in en/si/ta, TC-155).
- Live check on 5df3fc04: 12/12 answered by Haiku, stop=end_turn, in 1,156-4,302 tokens, out 65-389, 3.5-6 s. Cost ~$0.00044 (~LKR 0.13) per answer; whole test ~$0.005.
- Gemini fallback is weak: gemini-2.5-flash retired for new users (use a 3.x model), flash-latest overloaded/quota. To fix later.
- Rollback target 179ba155. 612 tests.

## 2026-10-24: 7a94ddd7 LIVE (Praveen's GO): Ask replies in the question's language; friendly about itself
- "Reply language" set from the question script (ASK-053); rule 8 for greetings/meta questions (ASK-054); those skip the no-model not-found shortcut (ASK-055). 615 tests.
- Live check: Sinhala/Tamil questions answered in Sinhala/Tamil by Haiku; "Who are you?" answered warmly; CS chances correct. All Haiku, 2-4 s.
- Open: Ask still says Safe/Likely/Reach while the app says Very likely/Possible/Unlikely (engineFacts labels + rule 4). Fix offered.
- Open: business monetisation research (3 agents, sources: official sites, filings, established news; Praveen approved) -> investor PDF to Downloads.

## 2026-10-24: RESULT: 2nd Runner-Up, IntelliCon '26 Shark Tank (LKR 10,000)
- Team Kestrel (Praveen, solo) placed 2nd Runner-Up; certificate from AIESEC in SLIIT. Goal (top 3) met.
- Sharks asked to meet after the pitch. Investor brief: Downloads/ZedPath_Monetisation_Brief.pdf (sourced: Sri Lanka official data, Info Edge/IDP/UCAS filings, Studyportals contract notice).

## 2026-10-27: 8bebe87a LIVE (Praveen's GO): rebrand ZedPath -> FindMyWay
- Praveen: an easier name for Sri Lankans; findmyway domain cheap and available (not yet connected).
- Visible name, Ask identity, sample chats, notifications, title, manifest, data notes renamed (commit 3e5ff9f); new logo (stepping-stone trail to a gold goal) and all PWA icons re-rendered. Internal names unchanged: repo, Worker zedpath, D1, storage keys zedpath.*, identifiers, Android appId com.teamkestrel.zedpath.
- The Cloudflare CLI session had expired; Praveen signed in again himself (whoami: Stacklineops, e6474e41...).
- Live check: title FindMyWay, manifest name FindMyWay, new icon.svg, Ask answers "I'm Ask FindMyWay...". Rollback target 7a94ddd7.
- Still to do: deck rename; Android rebuild (name + launcher icons); point the findmyway domain (DNS, GO-gated).

## 2026-11-28: Pre-launch: Journey + Groups hidden, Ask time limits (built + committed, NOT deployed)
- Praveen: buying a domain and going public; first hide Journey and Groups, and revive the Haiku bot.
- Live check: /api/ask hangs (no reply in 60 s, even "hi"); validation and other endpoints answer in 0.5 s, so the stall
  is in embedding, Vectorize or the model call. Logs not read: the Cloudflare CLI on this laptop showed the salon
  account (rule 3: stopped, told Praveen, no Cloudflare commands run).
- 4ce5983 shared/features.ts switch (journey/groups both off): Worker 404s their APIs (TC-156..158), app drops tabs,
  screens, slides, follow buttons, reminder settings. Code and saved rows untouched; flip + redeploy to restore.
- d918eea Ask time limits (ASK-056..060): embed 8 s, search 5 s, Claude 20 s, Gemini 10 s each, writing 40 s in all;
  phone gives up at 65 s. Each expiry is logged by step name.
- Tests 623 passed. Next: Praveen switches the CLI to the ZedPath account -> whoami -> GO -> deploy -> read the step
  logs to find the stalled service -> fix it. Rollback target 8bebe87a.

## 2026-11-28: 98f32e22 LIVE (Praveen's GO): NowWhat, Haiku-only Ask, $3/day cap, Journey + Groups hidden
- CLI switched by Praveen to Stacklineops (whoami: e6474e41...); new Anthropic key set by Praveen (secret change = version a0e89a15).
- Remote D1 migration 0014 (ask_quota scope SPEND) applied first, then deploy: version 98f32e22.
- Live checks: title NowWhat; /api/journey, /api/groups, /api/me/journey, /api/blocks -> 404; /api/meta 200;
  Ask in English: cited Haiku answer in 5.3 s. Sinhala and Tamil: replies in the right script in 3-4 s, but both said
  "not found" for Mahapola (English found it): cross-language retrieval is weak; next Ask task.
- Rollback target a0e89a15 (old code + new key). Domain nowwhat.lk registered (active at register.lk, renews
  2027-11-28), not yet delegated; next: add zone to Cloudflare, nameservers at register.lk, custom domain, Email Routing.

## 2026-11-28: nowwhat.lk + www.nowwhat.lk attached as custom domains (Praveen's GO); 2-minute outage, fixed
- Praveen added the nowwhat.lk zone to the ZedPath Cloudflare account and set its nameservers at register.lk (registry
  delegation still pending at time of writing; the custom domains switch on by themselves once it lands).
- Deploy 835407b8 added "routes" (custom domains). INCIDENT: Wrangler then turned the workers.dev address OFF by default,
  so the live site answered 404 for about 2 minutes. Fixed by "workers_dev": true (+ "preview_urls": false) and redeploy
  7fc422c9; checked: workers.dev page 200, /api/health 200, /api/journey 404, title NowWhat.
- Lesson: any change to routes/custom domains must keep "workers_dev": true; check the deploy output lists the
  workers.dev URL. Rollback target a0e89a15.

## 2026-11-29: aa19e687 LIVE (Praveen's GO): accounts off (simple site), nav tabs spread evenly
- shared/features.ts accounts: false (commit 9072147): /auth/* and /me, /me/* -> 404; Welcome -> intro -> "Enter my
  results" (phone only); "Try the demo" local; Account section and empty Notifications heading gone from Me.
  Existing account rows untouched (deleting them would be irreversible: needs Praveen's explicit GO).
- Nav: one equal column per tab (b86cf05).
- Live checks: page 200, /api/health + /api/meta 200, POST /api/auth/demo + /api/auth/signup 404, /api/me 404,
  Ask with results 200 in 4.8 s; phone-size flow on the live site: welcome shows "Enter my results", demo -> #/paths,
  no account card on Me, #/signup -> #/. Rollback target 7fc422c9. nowwhat.lk still waiting for .lk delegation.

## 2026-11-30: 8bffade1 LIVE + search index rebuilt (Praveen's GO): Mahapola now found in EN/SI/TA
- Deploy 8bffade1: demo removed, "Enter my results" main button, ?demo=kasun off, Team Kestrel / IntelliCon line removed,
  Sinhala/Tamil English search rewrite, send_email binding ALERT_EMAIL. Email Sending enabled on nowwhat.lk (records added
  by Cloudflare). ALERT_TO secret set by Praveen (version 2505b28e = rollback target).
- Root cause of Sinhala/Tamil "not found" (found from the logs after the rewrite alone did not fix it): the live Vectorize
  index was last uploaded 23 Oct 15:35 (622 passages, up to R102); the scholarships R103-R108 (CR-015) were never embedded.
  Corpus rebuilt (628 passages, NowWhat naming), embedded, upserted (changeset b425d4fd); old vectors backed up locally.
- Live: "How much is the Mahapola scholarship?" cites R103 in English; Sinhala and Tamil answer in their language citing R103.
- Lesson: any change to data/routes or the handbook corpus needs build-corpus -> embed-corpus -> vectorize upsert.
- Open: test alert email needs Praveen's Gmail address once (verified destination); nowwhat.lk live on Cloudflare.

## 2026-11-30: fe146f6d LIVE (Praveen's GO): SEO quick wins; alerts email tested; SEO skills installed
- Deploy fe146f6d: canonical (to the domain), preview card + og.png, JSON-LD WebSite/WebApplication, fallback text in #root,
  robots.txt, sitemap.xml, llms.txt. Live check via workers.dev: all 200 with the right content types; canonical present.
- Alerts: destination address added and verified by Praveen; test email sent from alerts@ the domain (queued OK).
  Praveen may switch the address later: re-verify + `wrangler secret put ALERT_TO` (both must match).
- 8 SEO skills from AgriciDaniel/claude-seo installed in project scope only (instructions, pinned 5d7d85e; no hook,
  no global install, no scripts). See .claude/skills/SEO_SKILLS_SOURCE.md.
- Found: this laptop's network (FortiGate firewall) intercepts TLS for the new domain and serves a Fortinet block page;
  public DNS (DoH) points correctly to Cloudflare. Praveen to check on mobile data and request FortiGuard category Education.
- Next: programmatic SEO pages (sample first), Google Search Console (DNS TXT, GO-gated). Rollback target 8bffade1.

## 2026-11-30: cf9d5d41 LIVE (Praveen's GO): search pages for every university course
- Commit 59b891b. tools/seo/pages.ts builds /courses/ + 255 static course pages (district x year cut-offs, requirements with
  handbook quote + page, intake, sources, links to the same course elsewhere) from the bundled rulebook; npm run build runs it.
  Sitemap now 257 URLs. Fixed "Rajarata University of" short names (shared/names.ts). 645 tests pass.
- Verified live on workers.dev: /courses/, two course pages, sitemap.xml, /, /api/health all 200; Medicine Colombo shows 2.2721.
- Next: Search Console (Praveen signs in with stacklineops, sends TXT value; DNS record needs GO), then submit sitemap.
  Later: paths pages (routes), Sinhala/Tamil page text.
- Search Console: Praveen verified nowwhat.lk (Domain property, account stacklineops) via Google's Cloudflare one-click;
  the google-site-verification TXT record is on the apex (checked via public DNS). Next: submit sitemap.xml.

## 2026-11-30: 26d405e7 LIVE (Praveen's GO): 1,170 search pages in English, Sinhala, Tamil
- Commit c2951f4. Adds 25 district pages, /paths/ + 108 path pages, /si and /ta versions (hreflang), app links on
  Welcome + Paths, and the service-worker fix (only "/" is cached as the offline shell; cache v3).
- Verified live on workers.dev: /cutoffs/gampaha/, /si/courses/medicine-colombo-001a/, /ta/paths/, /paths/, /, /api/health 200;
  sitemap 1,171 URLs. 652 tests pass.
- Next: new logo (file from Praveen), accounts back on without the demo + Google sign-in (planning).

## 2026-11-30: a4418348 LIVE (Praveen's GO): new logo, website only, optional accounts, Google sign-in (off)
- Commit e2e2792. Remote D1 migration 0015 (google_login, empty) applied BEFORE the deploy; checked: COUNT = 0.
- Verified live on workers.dev: /, /api/health, /courses/, /si/paths/, /logo-mark.png 200; no manifest link; sw.js
  self-removes; POST /api/auth/google 404 (off until GOOGLE_CLIENT_ID is set); POST /api/auth/demo 404; GET /api/me 401.
- Note: the guard read the compaction summary as Praveen's latest message and blocked the first GO (fix offered).
- Bundle lives in dist/client (not dist/) for bundle checks.
- Rollback: npx wrangler rollback 26d405e7 (table is additive, can stay).
- Next: Google OAuth client ID (Praveen), privacy page, guard fix for compaction summaries.
