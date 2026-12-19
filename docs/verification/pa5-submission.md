# PA5 submission handoff

Application release: `pa5` at `b3536a79895fd67342358876a8a6dc78a7279d6c`.
The ZIP contains the tagged application, real Git history and a documentation
revision based on the tag. The report updates in this package
document verification performed after tagging. The exact documentation
commit is the package's Git HEAD. Compare it with `pa5` using
`git diff --name-only pa5 HEAD`.

1. Use the dedicated identities in the submission's private `ACCESS.md` on
   the [public application](https://lethanhcong.click/ui/). Follow the
   [six-step walkthrough](pa5-walkthrough.md), show the tag in the version
   endpoint and record one continuous take of at most ten minutes.
2. Upload the recording with unlisted or grader-visible access. Add the
   verified URL to the root `PA5.md` in the submission documentation revision.
   Preserve the immutable Git tag and the deployed application.
3. At packaging, use the current self-assessment total in the filename
   `23120200-23120222-23120252_100.zip`. One team member submits the package
   through Classroom from a university account and keeps the receipt. Keep
   PA5 deployed through both examiner attempts. The marking window ends at
   22:00 ICT on 30 December 2026.

Verification of the review packet includes the ZIP CRC, `git fsck --full`,
the `pa5` commit and the documentation-only diff. `ACCESS.md` is ignored by
Git and belongs only in the private submission.
