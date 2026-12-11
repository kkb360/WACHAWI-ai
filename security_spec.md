# Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Admin Isolation**: Only verified admins (`request.auth.token.email == 'thek3rsa@gmail.com' && request.auth.token.email_verified == true` OR an existing `/admins/{uid}` record with verified email) can create, update, or delete `/contentItems/{itemId}` or manage `/admins/{adminUid}`.
2. **Audience Read Scoping**: Non-admin Audience users (signed in or browsing) can only `get` or `list` `/contentItems/{itemId}` where `resource.data.published == true`. Draft items (`published == false`) are strictly hidden from non-admins.
3. **Private Meeting Notes Ownership**: `/users/{userId}/meetingNotes/{noteId}` can ONLY be read, listed, created, updated, or deleted when `request.auth.uid == userId` and `ownerUid == request.auth.uid`. No cross-user access or PII leakage is permitted.
4. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on create and update. `ownerUid`, `authorUid`, and `eventId` are immutable after creation.
5. **Strict Schema & Size Bounds**: Every string has an explicit `.size()` ceiling matching `firebase-blueprint.json` verbatim. Document IDs match `^[a-zA-Z0-9_\-]+$` with max length 128. Shadow/extra keys are rejected via `hasOnly()`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Non-Admin Content Upload**: Authenticated non-admin tries to `create` `/contentItems/drop_1` -> DENIED.
2. **Unverified Admin Email Spoof**: User with `email: 'thek3rsa@gmail.com'` and `email_verified: false` tries to `create` `/contentItems/drop_2` -> DENIED.
3. **Draft Content Scraping**: Audience user tries to `list` `/contentItems` without `where('published', '==', true)` -> DENIED.
4. **Shadow Field Injection on Content**: Admin creates `/contentItems/drop_3` with extra ghost key `isOfficialVerified: true` -> DENIED (`hasOnly` check).
5. **Oversized Title Poisoning**: Admin creates `/contentItems/drop_4` with `title` length 500 (> 140) -> DENIED.
6. **Invalid Content Type Enum**: Admin creates `/contentItems/drop_5` with `type: 'podcast'` -> DENIED.
7. **Forged Client Timestamp**: Admin creates `/contentItems/drop_6` with backdated client `createdAt` instead of `request.time` -> DENIED.
8. **Cross-User Meeting Note Read**: User B attempts `get` on `/users/userA/meetingNotes/ev_123` -> DENIED.
9. **Owner Spoofing on Note Create**: User A creates `/users/userA/meetingNotes/ev_124` with `ownerUid: 'userB'` -> DENIED.
10. **Immutable EventId Tampering**: User A updates `/users/userA/meetingNotes/ev_123` changing `eventId` or `createdAt` -> DENIED.
11. **ID Poisoning**: User A attempts to create `/users/userA/meetingNotes/bad$id with spaces` -> DENIED (`isValidId`).
12. **Self-Assigned Admin Escalation**: Regular user attempts to create `/admins/{theirUid}` -> DENIED.
