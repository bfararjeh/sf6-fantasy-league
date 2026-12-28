# SF6 Fantasy League - Remaining Pre-Launch Notes

App cleanup, player portrait conversion, legacy `system_state` removal, mobile Web Audio SFX, meta tags, and Supabase Auth URL / Resend SMTP setup are done. For local setup and verification commands, see **[README.md](README.md)**.

---

## 1. Remaining Before `main` Merge

- [ ] **README review/revision**: Do a detailed pass over **[README.md](README.md)** (and add screenshots if desired).
- [ ] **Make Emails Look Nice**: Customize the Supabase Auth email templates (signup confirmation and password reset) in **Supabase Dashboard -> Authentication -> Email Templates** with cleaner branding and copy.
- [ ] **Test Password Reset Flow Live**: After pushing `web-app` to Railway, request a password reset email on `https://fantasy-sf6.com` and confirm the link opens `/reset-password` and updates the password cleanly.
- [ ] **Merge `web-app` into `main`**: Once reviewed and ready, merge `web-app` into `main` (and verify the `update-global-stats` GitHub Actions cron runs on the default branch).
