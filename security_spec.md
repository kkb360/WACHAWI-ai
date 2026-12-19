# Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Admin & Developer Isolation**: Only verified primary Admin & Developer (`request.auth.token.email == 'thek3rsa@gmail.com' && request.auth.token.email_verified == true`) or verified `/admins/{uid}` records (`role` in `['admin_developer', 'admin', 'developer']`) can create, update, or delete `/contentItems/{itemId}` and `/streamConfig/{configId}`. Only verified Admins (`admin_developer` or `admin`) can manage `/admins/{adminUid}` records.
2. **Audience Read Scoping**: Non-staff Audience users can only `get` or `list` `/contentItems/{itemId}` where `resource.data.published == true`. Draft items (`published == false`) are strictly hidden from non-staff users.
3. **Private Meeting Notes Ownership**: `/users/{userId}/meetingNotes/{noteId}` can ONLY be read, listed, created, updated, or deleted when `request.auth.uid == userId` and `ownerUid == request.auth.uid`.
4. **User Multi-File Uploads Isolation**: `/userUploads/{uploadId}` only stores metadata pointing to `https://` Firebase Storage objects (no base64 blobs). Private uploads are readable only by their `ownerUid` or verified staff. `ownerUid`, `storagePath`, `downloadUrl`, `fileName`, `mimeType`, `sizeBytes`, and `createdAt` are immutable on update; only `visibility` and `updatedAt` may change.
5. **Real-Time Chat Integrity**: `/chatRooms/{roomId}/messages/{messageId}` requires verified sign-in to post, strictly enforces `senderUid == request.auth.uid`, `roomId == {roomId}`, `createdAt == request.time`, and requires either non-empty `text` or an `https://` attachment URL. Messages are immutable after send; only the sender or staff can delete.
6. **WebRTC Video Room Signaling Safety**: `/videoRooms/{roomId}` enforces host/guest ownership on updates with `affectedKeys().hasOnly(...)` action branches (`guestJoin`, `hostUpdateOffer`, `endCall`). Terminal state `ended` blocks further signaling updates (except staff). ICE candidate subcollections check the parent `/videoRooms/{roomId}` document via Master Gate `get()`.
7. **Temporal, Size & Schema Bounds**: Every string has an explicit `.size()` ceiling matching `firebase-blueprint.json` verbatim. Document IDs match `^[a-zA-Z0-9_\-]+$` with max length 128. Shadow/extra keys are rejected via `hasOnly()`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Non-Staff Content Upload**: Authenticated audience user tries to `create` `/contentItems/drop_1` -> DENIED.
2. **Unverified Admin Email Spoof**: User with `email: 'thek3rsa@gmail.com'` and `email_verified: false` tries to `create` `/contentItems/drop_2` -> DENIED.
3. **Draft Content Scraping**: Audience user tries to `list` `/contentItems` without `where('published', '==', true)` -> DENIED.
4. **Shadow Field Injection on Content**: Admin creates `/contentItems/drop_3` with extra ghost key `isOfficialVerified: true` -> DENIED.
5. **Private Upload Snooping**: User B attempts `get` on User A's `/userUploads/up_1` where `visibility: 'private'` -> DENIED.
6. **Upload URL Scheme Injection**: User attempts to create `/userUploads/up_2` with `downloadUrl: 'javascript:alert(1)'` -> DENIED (`https://` check).
7. **Oversized Upload Metadata**: User attempts to create `/userUploads/up_3` with `sizeBytes: 9999999999` (> 100 MB) -> DENIED.
8. **Chat Sender Spoofing**: User A sends a chat message with `senderUid: 'userB'` -> DENIED.
9. **Empty Ghost Chat Message**: User sends a message with `text: ''` and `attachmentUrl: ''` -> DENIED.
10. **Chat Message Tampering**: User A tries to `update` an already-sent message -> DENIED.
11. **Ended Video Room Hijack**: User tries to join or overwrite SDP on a `/videoRooms/room_1` with `status: 'ended'` -> DENIED.
12. **Unauthorized ICE Injection**: Outsider User C tries to write into `/videoRooms/room_1/offerCandidates/c_1` where they are neither `hostUid` nor `guestUid` -> DENIED.
