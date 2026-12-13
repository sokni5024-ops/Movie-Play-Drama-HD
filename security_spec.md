# Security Specification — KhemaraBox Studio

## 1. Data Invariants
1. **Mandatory Verified Google Auth**: Every read and write requires `request.auth != null` and `request.auth.token.email_verified == true` for writes.
2. **No Self-Assigned Roles or VIP**: On `/users/{userId}` creation, `role` MUST equal `'user'`, `isVip` MUST equal `false`, `vipExpiresAt` MUST equal `''`, and `isBanned` MUST equal `false`. Users can only update `displayName`, `photoURL`, `lastSeenNotifMs`, and `updatedAt` on their own profile.
3. **PII Isolation**: `/users/{userId}` and `/paymentRequests/{requestId}` contain emails/receipts and are strictly readable only by the owning user or an Admin Manager (`isAdmin()`).
4. **Admin-Only Content Publishing**: Only `isAdmin()` can create, edit, or delete `/playlists`, `/videos`, `/appSettings`, and `/admins`. Regular viewers cannot upload videos or tamper with Ads/QR settings.
5. **Comment Master Gate & Ban Check**: Comments under `/videos/{videoId}/comments/{commentId}` require the parent `/videos/{videoId}` document to exist and the commenting user's `/users/{uid}` doc to have `isBanned == false`.
6. **Payment Request State Locking**: Users can only create `/paymentRequests` with `status == 'pending'` and `reviewedBy == ''`. Only `isAdmin()` can transition `status` to `'approved'` or `'rejected'`.
7. **Server Timestamps & Bounded Sizes**: All `createdAt`/`updatedAt` timestamps must equal `request.time`. Every string and array enforces explicit `.size()` boundaries matching `firebase-blueprint.json`.

## 2. Dirty Dozen Attack Payloads
1. **Self-Admin Escalation**: Creating `/users/{uid}` with `role: "admin"` -> Rejected (`role == 'user'`).
2. **Self-VIP Bypass**: Updating `/users/{uid}` with `isVip: true` -> Rejected (`affectedKeys().hasOnly(['displayName', 'photoURL', 'lastSeenNotifMs', 'updatedAt'])`).
3. **Shadow Field Injection**: Updating `/users/{uid}` with `extraFlag: true` -> Rejected (`isValidUserProfile` `hasOnly`).
4. **Cross-User PII Scrape**: Listing `/users` as a regular user -> Rejected (`allow list: if isAdmin()`).
5. **Viewer Video Upload**: Creating `/videos/{id}` as a non-admin user -> Rejected (`allow create: if isAdmin()`).
6. **Ad Config Hijack**: Updating `/appSettings/config` as a non-admin -> Rejected (`allow write: if isAdmin()`).
7. **Pre-Approved Payment Fraud**: Creating `/paymentRequests/{id}` with `status: "approved"` -> Rejected (`incoming().status == 'pending'`).
8. **Cross-User Receipt Read**: Reading another user's `/paymentRequests/{id}` -> Rejected.
9. **Broadcast Notification Spoof**: Non-admin creating `/notifications/{id}` with `targetScope: "all"` -> Rejected.
10. **Comment Identity Spoof**: Creating `/videos/{v}/comments/{c}` with `authorUid: "other_uid"` -> Rejected.
11. **Oversized ID Poisoning**: Creating doc with 500-char ID -> Rejected (`isValidId` <= 128).
12. **Client Timestamp Tampering**: Creating doc with backdated `createdAt` != `request.time` -> Rejected.
