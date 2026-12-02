# Authentication API - version 1

Persistent account authentication is additive to the existing opaque Bearer
adapter. Legacy Bearer credentials remain authorized exactly as before and do
not require browser CSRF headers.

## Routes

- `POST /v1/auth/login` accepts `{ "username", "password" }` from the same
  origin. On success it sets an HttpOnly, `SameSite=Strict`, path-rooted opaque
  session cookie and returns safe account metadata plus a CSRF token. Production
  cookies additionally use `Secure`.
- `GET /v1/auth/me` reads an active session and returns only ID, username,
  display name, role, demo scope and authorized class IDs.
- `POST /v1/auth/logout` requires the current cookie, trusted Origin and CSRF
  header; it revokes the session and clears the cookie. It is safe to retry.
- `POST /v1/auth/change-password` requires `{ "currentPassword",
"newPassword" }`, a current session, trusted Origin and CSRF token. It
  revokes all prior sessions and issues a rotated session.
- `POST /v1/auth/register` is disabled unless
  `STUDENT_REGISTRATION_ENABLED=true`. It accepts only username, password and
  display name, and always creates an unenrolled `student` account.

Passwords are never persisted or returned. Password hashes use Node scrypt
with a random 16-byte salt and fixed bounded parameters (`N=16384`, `r=8`,
`p=1`, 64 MiB maximum memory). Sessions and CSRF tokens are random opaque
values; only SHA-256 token hashes are persisted. Sessions expire after 30
minutes of inactivity or eight hours absolute lifetime, and are revoked on
logout, password change, account disablement and role change.

Cookie-authenticated state changes require a same-origin `Origin` plus a
session-bound `X-CSRF-Token`. Supplying a Bearer credential with a cookie is
accepted only when both resolve to the same identity; all other combinations
fail with 401. The public demo Bearer accounts remain separate synthetic
authority and cannot create, manage or read persistent real-account
credentials or operator settings.
