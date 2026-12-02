# Product API contract — G3

All endpoints are under `/v1`, return JSON, and use the existing RFC 9457
problem format. Bearer authentication remains supported; cookie-authenticated
mutations require same-origin plus `X-CSRF-Token`. Lists are scoped by the
authenticated account, return `404` for foreign resources where applicable,
and never expose credential material.

| Endpoint                                                 | Role and boundary                                     | Purpose                                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET/POST /classes`                                      | GET: scoped account; POST: admin                      | List visible classes; create a class.                                                                                                                                                                                                                            |
| `GET/PATCH /classes/{id}`                                | member; PATCH: admin                                  | Class detail and rename.                                                                                                                                                                                                                                         |
| `GET /classes/{id}/members`                              | admin or assigned TA                                  | Safe member list.                                                                                                                                                                                                                                                |
| `POST /classes/{id}/tas`                                 | admin                                                 | Assign an existing TA.                                                                                                                                                                                                                                           |
| `POST/DELETE /classes/{id}/students/{studentId}`         | admin or assigned TA                                  | Add/remove existing student membership.                                                                                                                                                                                                                          |
| `GET /accounts`, `GET/PATCH /accounts/{id}`              | admin                                                 | Safe account inventory and permitted role/display/status updates. Roles may only become TA or student; changing role or disabling revokes sessions through migration 011 triggers. Credential creation remains the authenticated registration/operator workflow. |
| `GET/POST /labs`                                         | scoped list; POST assigned TA                         | List visible labs or create one with the existing lab schema.                                                                                                                                                                                                    |
| `GET /labs/{id}`                                         | assigned TA                                           | Existing compact TA lab response, preserved for PA3 compatibility.                                                                                                                                                                                               |
| `GET /labs/{id}/workspace`                               | class member                                          | Statement, constraints, limits and deadline. Tests remain private.                                                                                                                                                                                               |
| `GET/POST /labs/{id}/submissions?limit=1..100&offset>=0` | GET class TA or owning student; POST enrolled student | Scoped submission list or existing submission admission.                                                                                                                                                                                                         |
| `GET /submissions/{id}/detail`                           | assigned TA                                           | Source, judge/checker state and test verdicts.                                                                                                                                                                                                                   |
| `GET /labs/{id}/reviews`, `POST /reviews/{id}/decision`  | assigned TA                                           | Mandatory active review queue and versioned decision action.                                                                                                                                                                                                     |
| `GET /labs/{id}/verdicts`                                | assigned TA                                           | Original frozen/current verdicts, evidence and unsure reasons.                                                                                                                                                                                                   |
| `GET /labs/{id}/human-gate`                              | assigned TA                                           | Authoritative population, review counts, freeze state and blocking reasons. No seed or fingerprint is returned.                                                                                                                                                  |
| `GET /labs/{id}/quota`                                   | assigned TA                                           | Per-provider configured caps, recorded usage and safe exhaustion state.                                                                                                                                                                                          |

`GET /labs/{id}/human-gate` derives all counts from persisted records. It
returns `originalVerdictCount`, verdict-category counts, frozen eligible and
sampled-pass counts, non-sampled passes, completed/pending review counts,
blocking reasons, and `publicationReady`; it never returns a seed or
fingerprint. It does not finalize, resample, review, or publish. Existing
`POST /labs/{id}/publish` continues to be the authoritative Human Gate publish
operation.

Demo authentication intentionally yields only the constrained demo TA identity;
there is no demo Admin API authority over real account or class records. Real
account provisioning is operator/bootstrap work plus the controlled student
registration route; the G4 Admin UI must not offer direct password provisioning.

## G4 route-to-screen mapping

| Screen                   | APIs                                                                    |
| ------------------------ | ----------------------------------------------------------------------- |
| Login                    | `/auth/login`, `/auth/me`, `/auth/logout`, `/auth/change-password`      |
| Admin workspace          | `/accounts`, `/classes`, class membership routes                        |
| TA workspace             | `/classes`, `/labs`, lab submissions and lab detail                     |
| Student workspace/editor | `/classes`, `/labs`, submission routes and published result route       |
| Review queue/detail      | `/labs/{id}/reviews`, `/labs/{id}/verdicts`, `/submissions/{id}/detail` |
| Publication readiness    | `/labs/{id}/human-gate`, existing publish route                         |

Unsupported: public enrollment, student access to source/verdict evidence,
client-selected samples, and direct credential provisioning are intentionally
not provided.

## Finalize the Human Gate sample

`POST /v1/labs/{id}/human-gate` with `{}` finalizes the server sample after
the deadline and completed judging/checking. The owning TA is required.
Students receive 403 and foreign TAs receive 404. Cookie callers require the
session CSRF header. No client seed or selected identifiers are accepted.
The response is the same safe summary as GET. Repeating POST keeps the
persisted sample. GET remains read-only. The Publish screen exposes this
action before loading the final review queue.
