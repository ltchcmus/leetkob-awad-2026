# Official checker dataset

The dataset and scorer in `official-dev/` are byte-for-byte copies of
[fithcmus/awad-leetkob-eval](https://github.com/fithcmus/awad-leetkob-eval)
at commit `552c811db2d35a23d641bc4fdffc1ac120be1a28`. The class rubric asks
for the published dev set to remain unchanged. Our own cases are separate
under `test/eval-cases/`.

```powershell
node test/eval-cases/verify-official.ts datasets/official-dev
New-Item -ItemType Directory -Force output
$env:MODEL_OFF = '1'
node src/checker/cli.ts --data datasets/official-dev --predictions output/model-off.jsonl
node datasets/official-dev/eval.mjs --data datasets/official-dev --predictions output/model-off.jsonl
```

The scorer can exit 1 when its evaluation thresholds are unmet. Predictions
are generated without ground-truth labels. The Docker checker accepts the
same layout mounted from an external dataset directory.
