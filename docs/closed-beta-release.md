# E.L.IO. — Closed beta release gates

## Product requirements
- All invited users have the same features. No individual daily quotas, paid tiers, visible beta badge or feedback widget in production.
- Preserve the shared operational safeguard; verify provider quotas before release.
- No new paid services without owner approval.

## Release gates
- [ ] Verify server-side password policy, email confirmation and recovery.
- [ ] Verify two-account isolation for conversations, messages, memories, notes and tasks.
- [ ] Test account deletion, session revocation and local data cleanup with disposable accounts only.
- [ ] Confirm controller identity, contact, provider processing terms and retention before publishing privacy notice.
- [ ] Apply reviewed tasks and quota SQL to production before deploying dependent code.
- [ ] Verify production backup and rollback procedure.
- [ ] Test chat, web, attachments, export, voice, Czech/English and iPhone PWA.
- [ ] Confirm CI, deployment and production smoke tests.

Do not treat this checklist as evidence that tests passed. Do not deploy before gates are satisfied.
