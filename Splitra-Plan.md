# Splitra | Trip expense app

**Implementation plan v0.2 · 27 December 2026**

Splitra helps a small group answer three questions on a trip. Who paid? Who shares the cost? How much should each person send or receive now?

## 1. Decisions to review first

| Area | Proposed first release |
| --- | --- |
| Create a trip | Ask only for **trip name** and **date**. Default to today. The creator joins automatically. |
| Access | Google sign-in for invited users. Guests can participate by name without signing in. |
| Group | Start with 5–10 friends. Any active signed-in member can add guests and invite someone to their trip. |
| Money | Sri Lankan rupees only. Record cash and bank payments already made outside the app. |
| Common fund | One shared cash balance per trip, one designated keeper and multiple collection rounds. |
| Offline | Install from Safari on iPhone. Save to the phone first, then synchronize whenever possible. |
| Hosting | Target Rs. 0 monthly. Proposed Neon Free in Singapore with PostgreSQL and Managed Better Auth. |
| Privacy | No public trip directory, contact uploads, SMS, bank credentials or receipt photos. |

**Review choices.** Should any member be able to invite someone, or should the owner approve each request? Should the owner be the default fund keeper? Should a recipient confirm a settlement before it changes balances? The design below assumes open invitations within the group, the owner as keeper and recipient confirmation.

## 2. The food bill that drives the design

**One meal, two payers, five diners.** The number of diners is an example. The app uses the people selected for that particular meal.

1. Tap **Add expense** and enter Food.
2. Under **Paid by**, enter Rs. 1,000 for A and Rs. 3,000 for B. The app adds them to get Rs. 4,000. No need to type the total again.
3. Under **Split between**, leave all five diners selected and choose **Equally**.
4. Preview the result and save the whole bill once.

| Person | Paid (Rs.) | Own share (Rs.) | Result |
| --- | ---: | ---: | --- |
| A | 1,000 | 800 | Receives 200 |
| B | 3,000 | 800 | Receives 2,200 |
| C | 0 | 800 | Owes 800 |
| D | 0 | 800 | Owes 800 |
| E | 0 | 800 | Owes 800 |
| **Total** | **4,000** | **4,000** | **Rs. 2,400 owed and receivable** |

One way to settle is C → A Rs. 200, C → B Rs. 600, D → B Rs. 800 and E → B Rs. 800. If only four people ate, each owes Rs. 1,000 for the meal. A breaks even and B receives Rs. 2,000. A person can pay for others without eating.

**Key rule.** Store the actual payers separately from the people sharing the cost. Changing one list must never silently change the other.

## 3. Everyday use

| Screen | Main actions |
| --- | --- |
| My trips | Create or join, open an existing trip, switch between active and archived trips. Show the last successful sync. |
| Trip | Show total spent, fund cash remaining, my net balance and recent activity. Keep Add expense easy to reach. |
| Members | Add a guest, share a private invitation, link a guest, change the keeper or deactivate a member. |
| Expenses | Add, view, correct or void a bill. Show payers and shares on the same screen. |
| Fund | Request contributions, record partial receipts, pay bills, reimburse people and return unused money. |
| Settle | Show each balance with a breakdown, suggest transfers and record full or partial payments. |
| Sync status | Show saved locally, pending, synced, needs review or failed. Provide retry and export. |

### People and permissions

- Bootstrap the first owner by allowing one verified Google identity. An invitation grants access to one trip only. An admitted user can create a separate private trip.
- Generate a single-use link online, share it through the iPhone share sheet and expire it after 48 hours. The issuer can revoke it. A guest can be created offline.
- To claim a guest, require a targeted invite and owner confirmation. Keep the guest's member ID and earlier transactions. Never merge by display name.
- All active signed-in members see the trip ledger and can record a bill for several payers. The author or owner can correct it with a reason. Show who recorded each change.
- The keeper confirms actual cash movements. The owner manages access, resolves disputes, transfers ownership and closes or reopens the trip. For a guest, the owner can record confirmation on their behalf with a visible note.
- A member who leaves keeps their historical shares and outstanding balance. Exclude them from future default splits. A new member never changes old bills. Revoke online access immediately and remove cached trip data at the next verified sync. A disconnected phone cannot receive revocation immediately.

### Split options

| Choice | How to calculate |
| --- | --- |
| Equal | Divide among everyone selected, including any selected payers. |
| Exact amounts | Enter each person's food cost. The sum must match the bill. |
| Percentages | Require a total of 100.00%. Store percentages as integer basis points. |
| Weighted shares | For weights 2, 1, 1 on Rs. 4,000, assign Rs. 2,000, 1,000 and 1,000. |
| Only some members | Uncheck anyone who did not participate. A single person is also valid. |
| Mixed payment | Combine personal payments and common cash on one bill. Apply any split above independently. |

For individual food orders, use exact amounts. For different groups sharing different dishes, enter separate bills for those groups. Item-by-item entry and automatic allocation of service charges can follow later.

Use integer cents throughout. Reject negative inputs, more than two decimals, a zero bill, empty selections and mismatched totals. For proportional splits, round each exact share down, then distribute leftover cents by largest fractional remainder, breaking ties by stable member ID. Rs. 100 shared by three becomes Rs. 33.34, 33.33 and 33.33. Store the final shares so every phone displays the same result.

## 4. Collections, refunds and settlements

A collection is a request for money. Only cash actually received changes the fund. Only purchases change total spending.

**Example with a common fund**

| Event | Fund balance | Trip spending |
| --- | ---: | ---: |
| Ask five people for Rs. 1,000 each | 0 | 0 |
| Four members pay. E has yet to pay | 4,000 | 0 |
| Buy a meal for all five using Rs. 2,500 from the fund and Rs. 1,500 from B | 1,500 | 4,000 |
| Return Rs. 1,500 to B to reimburse the personal payment | 0 | 4,000 |

After reimbursement each of the four contributors has paid Rs. 1,000 against a share of Rs. 800. E owes Rs. 800 and each contributor receives Rs. 200. Close the unused Rs. 1,000 request before final settlement. Collecting it as well would require recalculating the refunds.

- Each collection supports equal or custom targets for selected members. Track unpaid, partial, paid and overpaid by comparing confirmed receipts with targets. Allow multiple rounds.
- Separate the keeper's own money from cash held for the group. Record a handover with both keepers' confirmation and the cash amount. A handover has no effect on anyone's personal balance.
- Only the keeper posts fund withdrawals. Block withdrawals exceeding confirmed available cash on the server. Mark offline withdrawals provisional until accepted.
- For a merchant refund, record a linked credit against the original bill. Specify who received the refund and whose shares are reduced. Cap cumulative credits by original amounts and remaining individual shares. A refund to the fund increases available cash.
- For mistakes, void and replace a posted transaction in one operation. Preserve its history. If credits exist, correct them first. Keep transfer suggestions separate from actual payments.

### Balance calculation

For each member, use only active, confirmed entries for the final statement. Include pending entries only in a clearly labelled local preview.

~~~text
net = personal payments to merchants − merchant refunds received
    + confirmed contributions − cash returned from the fund
    − allocated expense shares + allocated refund shares
    + settlements sent − settlements received

fund cash = contributions + merchant refunds to fund
          − fund payments to merchants − returns and reimbursements

trip spending = purchases − merchant refunds
~~~

Positive net means the member should receive money. Negative net means they owe money. **Sum of member nets must equal remaining fund cash.** The keeper does not get personal credit for spending group cash.

1. Reconcile the physical cash and close outstanding collection requests. Suggest returning remaining cash to positive balances first.
2. With the fund empty, match the largest debtor and creditor for the smaller absolute balance. Repeat until clear. Use stable IDs for ties. This produces a simple payment list without guaranteeing the fewest transfers.
3. A sender marks an amount paid. Show it as pending confirmation and avoid prompting a second payment. The recipient confirms or disputes it. Apply each confirmed transfer once and recalculate.
4. Before closing, ask everyone to sync. Require zero fund cash, zero member balances, no unresolved server disputes and no pending confirmations. Close online against the latest trip revision. A phone with previously unseen changes must keep them for review if it reconnects after closing.

## 5. System design and cost

~~~text
Installed iPhone PWA (React + TypeScript + Vite)
  → IndexedDB through Dexie
  → Persistent outgoing queue
  ↔ Authenticated HTTPS sync API
  ↔ Neon PostgreSQL, Singapore
Google → server-verified OpenID Connect → verified session at API
~~~

Use a service worker to cache the interface, JavaScript, CSS, database worker and SQLite WebAssembly files. Test a cold launch in airplane mode before relying on the app. Prototype persistent SQLite storage on the group's actual iPhones first. If unreliable, use IndexedDB through Dexie for the same local records and queue. Cloud data remains relational.

Start with Postgres and Better Auth enabled. Configure Google OAuth credentials for the deployed app. Use a small server-side API on the same free personal hosting deployment as the PWA, subject to its limits. Keep database credentials exclusively on the server. Check trip access on every read and write. A successful Google login alone grants no trip access.

**Budget guardrails.** Use free plans only. Skip SMS, AI, paid domains, always-on workers and file uploads. Use the host's free subdomain. Verify quotas before deployment and stop if payment is required. If the server is unavailable, keep local edits pending and show the cause. Free services cannot guarantee permanent availability.

## 6. Relational database schema

Logical design for review. SQL migrations come after approval. The app generates UUIDs offline. Use PostgreSQL UUID, BIGINT for cents, DATE for trip day and TIMESTAMPTZ for event times. Use integer cents in SQLite and serialize large amounts safely across the API. Require non-null fields unless marked with a question mark. PK means primary key and FK means foreign key.

### Identity and trips

| Table | Columns | Keys and rules |
| --- | --- | --- |
| users | id, auth_subject, display_name | id PK, auth_subject unique. Link to the provider's stable account ID. Keep credentials in Better Auth. |
| trips | id, name, trip_date, currency, state, revision, created_by, created_at | id PK, created_by FK users. LKR default and only allowed currency in v1. State open or closed. |
| members | trip_id, id, user_id?, display_name, role, active, is_keeper, version | PK (trip_id, id). user_id FK users, null for guests. One registered membership per user per trip. Role owner or member. |
| invitations | id, trip_id, guest_id?, token_digest, issued_by, expires_at, used_at?, revoked_at? | id PK, unique digest. Optional guest FK members. Store no raw token. Consume atomically. |
| collections | trip_id, id, label, state, created_by, version | PK (trip_id, id). State open, closed or void. |
| collection_targets | trip_id, collection_id, member_id, target_minor | PK (trip_id, collection_id, member_id). Positive amount. |

Only name and date are entered on the creation screen. The app sets the remaining trip fields. Create the owner membership and default keeper in the same transaction.

### Bills and transfers

| Table | Columns | Keys and rules |
| --- | --- | --- |
| bills | trip_id, id, label, kind, original_id?, total_minor, split_method, occurred_at, created_by, version, voided_at? | PK (trip_id, id). Purchase or merchant refund. Positive total. A refund references a purchase in the same trip. |
| bill_payments | trip_id, bill_id, line_no, member_id?, amount_minor | PK (trip_id, bill_id, line_no). Null member means common fund. For a refund this identifies the recipient. |
| bill_shares | trip_id, bill_id, member_id, amount_minor, weight? | PK (trip_id, bill_id, member_id). Store final cents and optional original weight or basis points. |
| transfers | trip_id, id, kind, from_member?, to_member?, collection_id?, amount_minor, state, occurred_at, created_by, confirmed_by?, version | PK (trip_id, id). Positive amount. State pending, confirmed, disputed or void. See direction rules below. |
| changes | trip_id, revision, operation_id, request_digest, actor_id, entity_type, entity_id, action, reason?, previous_values?, recorded_at | PK (trip_id, revision). Unique operation_id prevents replay. actor_id FK users. Keep compact prior values for corrections. |

All trip_id columns reference trips.id. Every member, collection and bill reference uses a composite FK including trip_id. In trip-scoped tables created_by, issued_by and confirmed_by reference a member in that trip. Protect history from cascading deletes.

| Transfer kind | From | To | Collection |
| --- | --- | --- | --- |
| Contribution | Member | Fund (null) | Required |
| Return or reimbursement | Fund (null) | Member | Empty |
| Settlement | Member | Different member | Empty |

The common fund is implicit, with one per trip. No extra balance table is needed. Record keeper handovers in changes with both identities, confirmation and the reconciled amount. Keep a pending handover request in the owner's local drafts until both are online for confirmation.

### Database enforcement and indexes

- Use a single transaction per operation. Lock the trip row, verify membership and role, deduplicate the operation, check the entity version and validate all affected rows before committing. Increment the trip revision and append one change record. Restrict direct table writes.
- Require exactly one active registered owner and keeper. Use partial unique indexes to enforce at most one of each and validate the minimum on transfer of roles. Index active memberships by user_id and trip_id.
- Enforce positive payments, nonnegative shares and equal totals for bill, payment lines and shares. Group repeated payments from the same source into one line. Validate sums across rows inside the write transaction.
- Index bills by (trip_id, occurred_at), transfers by (trip_id, state), and contributions by (trip_id, collection_id, from_member). Avoid indexing every amount or label.
- Record the request digest with each operation ID in changes. A duplicate with a different actor or payload is rejected. A valid retry receives the original revision. Never rely on phone clocks to order changes.

## 7. Offline data and synchronization

Keep each signed-in account in a separate local database. Mirror authorized trips, members, collections, targets, bills, payment lines, shares and transfers. Keep invitation secrets and provider credentials out of these tables. Fetch older history on demand.

| Local table | Fields | Purpose |
| --- | --- | --- |
| sync_state | trip_id PK, confirmed_revision, last_success_at | Last complete server snapshot applied |
| outbox | operation_id PK, trip_id, local_sequence, entity_id, base_version, command, payload, depends_on?, attempts, next_retry_at?, status | Durable queue in local order |
| conflicts | operation_id PK, server_version?, server_values?, reason | Preserve disputed edits with the queued local version |
| drafts | id PK, trip_id, kind, payload | Unsubmitted forms and keeper handovers |

### Sync protocol

1. **Prepare online.** Sign in, accept the invite, download the trip and cache the app. Show “Ready offline” only after verifying local storage and required assets. First login, invite acceptance and changes to permissions need a connection.
2. **Save locally.** In one transaction queue a complete command and update the local view. A bill includes all payers and shares. Generate IDs once. If saving fails, keep the form open and show an error.
3. **Reconnect.** Try on launch, resume, network recovery, after a save and on manual retry. Use one sync worker per account. Verify the session and current membership. If verification expires, preserve the queue for the same user to sign in again.
4. **Push.** Send commands in dependency order. A new trip precedes guests, then bills. The server returns an accepted revision, an earlier receipt for a retry, a conflict or an actionable error. Retry network failures with increasing delays and jitter. Stop dependent edits when a parent fails.
5. **Pull.** Request revisions for authorized trips. For each changed trip fetch a consistent snapshot including its revision. Replace confirmed data atomically and replay pending local edits for display. Remove acknowledged commands only once their revision is included. Never replace a newer snapshot with an older one.
6. **Review.** Separate new bills merge by ID. Concurrent edits to the same bill, edits to voided bills and excess fund withdrawals require review. Show both versions. Resolve by accepting the server version or submitting a corrected command against the latest version. Flag likely duplicate bills entered by different friends, but keep both until reviewed.
7. **Recover.** If the app closes mid-upload, replay the same operation ID. If access was revoked, isolate pending changes from sync and explain the rejection. Never upload them under another identity.

Proposed API surface uses GET /trips for authorized IDs and revisions, GET /trips/{id}/snapshot for a full trip, POST /operations for transactional commands and POST /invites/redeem for online membership. Authenticate each request and derive the actor on the server. Keep invitations and their tokens out of logs.

**iPhone limits.** Background sync while closed is not guaranteed. Ask members to reopen the installed app when connected. Until then, friends can have different totals. Request persistent browser storage, handle quota errors and warn before logout or clearing data with unsent entries. Device loss or app removal can destroy unsynced records.

## 8. Storage, backups and maintenance

- Keep descriptions short. Skip cover images, receipt scans, location history and analytics logs. Compute totals from transactions. Keep one current version of each bill plus compact correction history.
- Keep open trips available offline. Allow older trips to be cached or removed locally after successful sync. Never purge pending work. An archived trip remains in the cloud.
- Measure a test set of 100 trips × 100 bills × 10 shares, including payers, indexes and change records. Compare actual Postgres table and index sizes with the free quota. For illustration, 10,000 bills at 5 KB each would use about 50 MB before any uncounted overhead. This is a planning estimate.
- Provide private JSON exports with schema version, member IDs, payments, shares, transfers and revision. Export pending operations separately for recovery. Exclude authentication secrets. Save a backup after trips and verify a restore into a temporary database before relying on it. Export simple CSV summaries for sharing.
- Keep versioned cloud and local migrations. Test app upgrades with pending operations. Never reset local storage to fix a migration error. Add a currency per trip later only after defining rounding and conversion rules.

## 9. Build sequence and acceptance tests

| Milestone | What must work before moving on |
| --- | --- |
| 1. Validate the platform | Install on a real iPhone, launch offline after a restart, save a sample bill, reconnect and recover it. Verify free plan settings and Google redirect from the installed app. |
| 2. Build the calculation engine | Test all split modes, rounding, refunds, collections, fund balance and suggested transfers with integer arithmetic. |
| 3. Build the private trip flow | Apply reviewed migrations, sign in, create with two inputs, invite friends, add offline guests, claim a guest and reject cross-trip reads and writes. |
| 4. Connect the ledger | Save bills, contributions, reimbursements and settlements through the same offline queue. Reconcile two phones against PostgreSQL. |
| 5. Test and release privately | Run the checklist below, check database usage, restore an export, deploy over HTTPS and pilot with two friends before sharing more widely. |

### Release checklist

- [ ] Reproduce the five-person and four-person meal results from section 2.
- [ ] Exclude a payer from dining, add a late guest and verify past shares stay unchanged.
- [ ] Split Rs. 100 among three people on two devices and assign the extra cent identically.
- [ ] Reproduce the common fund example. Confirm contributions never inflate spending.
- [ ] Record a partial settlement, confirm twice and verify it counts once.
- [ ] Apply a partial merchant refund, check the original limits and recheck the fund invariant.
- [ ] On two offline phones, add different expenses, reconnect in reverse order and obtain identical balances.
- [ ] Interrupt an upload after server commit. Retry without duplicating a bill.
- [ ] Edit the same amount on two phones. Verify neither version disappears silently.
- [ ] Reject an expired invitation, a second guest claim, a forged trip ID and an unauthorized withdrawal.
- [ ] Test full storage, expired login, an app update and an offline edit arriving after trip closure.
- [ ] Verify the project remains on free plans and no paid service is required.

**Deferred unless requested** — SMS login, multiple currencies, receipt uploads, AI scanning, itemized menus, multiple fund keepers, push notifications and native App Store distribution.

## 10. Technical references for implementation

- [Neon plans and quotas](https://neon.com/docs/introduction/plans)
- [Neon Google OAuth setup](https://neon.com/docs/auth/guides/setup-oauth)
- [Neon project regions](https://neon.com/docs/introduction/regions)
- [Apple Home Screen web apps](https://support.apple.com/en-gb/guide/iphone/iphea86e5236/ios)
- [WebKit storage persistence and eviction](https://webkit.org/blog/14403/updates-to-storage-policy/)
- [Browser background synchronization support](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API)

## 11. Implementation decisions (supersede earlier proposals)

Start with the IndexedDB fallback for reload-safe local queues and direct Google identity verification on the server. Use a per-trip append-only operation log for replay, audit, and conflict detection. Store membership and invitations relationally. Rebuild derived balances from accepted commands. The logical tables in section 6 describe the eventual reporting model. Keep the original command as a deliberate denormalized JSON document, never a mutable balance. Use safe integer limits with BigInt intermediates.

| Technique | Decision and verification |
| --- | --- |
| 1NF, 2NF, 3NF and BCNF | Separate identity, trip, membership and invitation facts. Each membership depends on the whole trip/member key. Keep provider identity independent of trip roles. Check determinants against candidate keys when adding columns. |
| 4NF and 5NF | Keep independent sets of payers and diners separate. Joining them directly multiplies amounts. Aggregate each before joining. Decompose further only with a demonstrated lossless join dependency. |
| Cost, rules, heuristics, semantics and algebra | Let PostgreSQL estimate costs from statistics. Apply rewrite rules by hand where useful. Push trip and access filters down, project only required columns, use EXISTS for membership and exploit unique keys. Compare estimated and actual rows with EXPLAIN ANALYZE and BUFFERS. |
| Indexes | Use PostgreSQL B-tree (B+ style leaf scans), composite revision keys and partial membership indexes. These are non-clustered. CLUSTER is a one-time physical reorder. Avoid its lock cost. Benchmark hash only for equality workloads. Let the planner combine indexes via bitmap scans instead of maintaining bitmap indexes. |
| Distribution | Separate wide event data vertically from the hot trip row. Consider horizontal partitions by trip hash after measured growth. Shard by trip only after one host saturates. Use replication for stale-tolerant reporting if affordable. Keep authoritative reads on primary. |
| Performance | Pool connections, cache confirmed reads by revision locally, eagerly load active ledger data and lazy-load details. PostgreSQL TOAST can compress large payloads. Consider materialized views for historical reports once replay latency warrants refresh costs. |
| Joins | Expect nested loops with indexed inner lookups for small member sets, hash joins for larger equality sets and sort-merge joins for ordered bulk exports. Inspect plans on representative data before changing indexes. |
| Transactions | MVCC for consistent reads, optimistic revision checks for stale phones and pessimistic trip row locks held through commit (strict two-phase locking for writes). Serialize cash updates and invitation consumption. Retry identical operation IDs safely. |

These are workload choices. Do not force competing algorithms or provision extra servers for a five-person trip.
