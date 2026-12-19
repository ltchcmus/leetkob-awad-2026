# PA5 public walkthrough for marking

Record one continuous video of at most 10 minutes on the deployed
[LeeTKOB application](https://lethanhcong.click/ui/), after the `pa5` tag exists.
Sign in to the five dedicated identities in separate browser profiles before
recording. Turn off “Dùng bearer console legacy” to use a username and password,
then open the signed-in role's workspace from the sidebar.
Keep browser credentials, the Operations token and other students' data outside
the recording.

Before step 1, show the public URL, recording time and the
[runtime version](https://lethanhcong.click/version), which must match `pa5`.

Budget 30 seconds for the version check, then 90, 90, 90, 60, 150 and
45 seconds for steps 1–6. This leaves 45 seconds before the ten-minute
limit. Have four role windows and the separate Operations view ready.
Choose a lab deadline about 90 seconds after creation so that the
deadline passes during the submission and early-appeal demonstration.

1. As the assigned TA, create a lab with a deadline a minute or two away, an
   example test with empty input and output, a prohibition on `goto`, and a
   semantic constraint to compute the return value in a helper called from `main`. Set deductions
   of 3 and 2 marks. Enroll both synthetic students in the class.
2. Submit compliant code from student A and code using `goto` without a helper
   from student B. Both should return normally with empty output. Show the
   queued and final judge status on both student pages without reloading.
   An early appeal receives HTTP 404 `not-found`.
3. After the deadline, open the TA review gate. Show that unresolved reviews
   prevent Publish. Resolve each required review using evidence from the real
   submission and publish. An unresolved review returns HTTP 409
   `reviews-pending`. The foreign TA cannot access the lab review queue.
4. Open each student's published result. Show their own mark, the deductions
   and the displayed evidence and reason for each confirmed deduction.
5. As student B, appeal the `goto` deduction. Reject the appeal as TA with a
   reason and show the resulting detail to student B. Try to reopen the
   rejected appeal with a changed request and show HTTP 409
   `workflow-conflict` under FAQ-14. An identical replay returns the
   existing decision.
   Use a new appeal on the distinct helper
   deduction to show acceptance. The original mark is 5.0 and the effective
   mark becomes 7.0. Reload and confirm that the effective mark and
   both appeal decisions persist, with actor, timestamp and reason.
6. Try to appeal student B's submission as student A. Show HTTP 404
   `not-found`. The foreign TA also receives 404 when deciding the appeal.

For operations evidence, open the read-only Operations view separately. Trace
admission, judge stages, model outcome when dispatched, and the stored verdict.
Show the SLO alert history, queue depth and per-lab cap.
[Product FAQ](../FAQ.md)

Use the recording procedure alongside the [submission handoff](pa5-submission.md).
Show the version before the six assessed steps and keep credentials outside the
captured frame. Supply the uploaded video URL in the submission copy of
`PA5.md` and keep the application tag fixed.
