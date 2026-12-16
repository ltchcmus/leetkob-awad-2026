# PA5 public walkthrough for marking

Record one continuous video of at most 10 minutes on the deployed
[LeeTKOB application](https://lethanhcong.click/ui/), after the `pa5` tag exists.
Sign in to the five dedicated identities in separate browser profiles before
recording. Turn off “Dùng bearer console legacy” to use a username and password,
then open the signed-in role's workspace from the sidebar.
Keep browser credentials, the Operations token and other students' data outside
the recording.

1. Open the [runtime version](https://lethanhcong.click/version) and show that
   it matches the commit of `pa5`. Show the public URL and recording time.
2. As the assigned TA, create a lab with a deadline a minute or two away, an
   example test with empty input and output, a prohibition on `goto`, and a
   semantic constraint to compute the return value in a helper called from `main`. Set deductions
   of 3 and 2 marks. Enroll both synthetic students in the class.
3. Submit compliant code from student A and code using `goto` without a helper
   from student B. Both should return normally with empty output. Show the
   live queue and the final judge result. Verify that an early appeal is
   denied and that the foreign TA cannot access the lab review queue.
4. After the deadline, open the TA review gate. Show that unresolved reviews
   prevent Publish. Resolve each required review using evidence from the real
   submission and publish. Show the two students their own grades and explain
   the evidence on the confirmed deductions.
5. As student B, appeal the `goto` deduction. Reject the appeal as TA with a
   reason and show the resulting detail to student B. A conflicting decision
   on that appeal returns HTTP 409. Use a new appeal on the distinct helper
   deduction to show acceptance. The original mark is 5.0 and the effective
   mark becomes 7.0. Confirm that student A cannot appeal student B's grade and
   the foreign TA cannot decide the appeal.
6. Open the read-only Operations view and trace one synthetic submission by
   UUID. Show admission, judge stages, model outcome when it dispatched, and
   stored verdict. Show the SLO alert history, queue depth, and per-lab cap.

Use the FAQ for the publication and appeal rules. [Product FAQ](../FAQ.md)
