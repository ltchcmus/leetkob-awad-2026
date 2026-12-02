# Bounded real-provider pilot

Source candidate: `b37d3aa` on `feat/pa4-c-checker`. This is one synthetic smoke
call, not an official evaluation or production fallback test. The manual profile
used Groq-only `openai/gpt-oss-120b`, concurrency 1, max attempts 1, application
max calls 1, output cap 1024, deadline 30 seconds and free-only USD 0.
Account eligibility was confirmed by the owner. No real submission or identity was sent.

```cpp
#include <string>
int main(){
  std::string message;
  message += 'x';
}
```

Statement: accumulate a short message. Constraint: release all allocated memory;
destructors count as cleanup. The [actual log](groq-synthetic.json) records HTTP 200,
pass, exact source evidence at lines 3 and 5, real request/response IDs, usage and
1242 ms latency. Both schema and evidence guards accepted the response.
Free estimate USD 0; billing unavailable. Quota headers show RPD 1000 and TPM 8000,
not RPM/TPD. Do not interpret application caps as verified account maximums.
No second live call or full evaluation was performed during this stage.
