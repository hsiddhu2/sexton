# request-timeout Bugfix Design

## Overview

The default transport in `packages/engine/src/http.ts` called `fetch` with no time limit. `requestWithRetry` retried only on 429 and 503. Requests had no time limit and failed connections were not retried.

The fix has three parts. The default transport has two limits. The answer must arrive within `DEFAULT_ANSWER_TIMEOUT_MS`, 15 seconds. The body may fall silent for at most `DEFAULT_SILENCE_TIMEOUT_MS`, 10 seconds, and that timer restarts on every piece of data. `requestWithRetry` accepts only read requests and retries a thrown error or a timeout, in the answer or in the body, under the budget it already uses for 429 and 503. The remediation executor keeps sending its writes once, and answers `unknown` when a write gets no answer.

This release limits each request. A scan as a whole has no time limit of its own. A body that arrives very slowly but steadily is not cut off, and the time budget for the whole scan on the roadmap is what will bound it.

Measured on 30 Nov 2026 over three self-scans and three scans of `hsiddhu2/sexton-demo` with the limits off, the longest wait for an answer was 2.9 seconds and the longest silence in a body was 1.1 seconds, while one 11 MB body took 16.8 seconds in all. Runs with the limits on saw an answer wait of 3.3 seconds at most, so the answer limit is 15 seconds and the silence limit is 10 seconds, each at least three times the largest value seen and never below 10 seconds. The hosted functions keep their function time limit as the last stop, and the roadmap holds a time budget for the whole scan.

## Glossary

- **Bug_Condition (C)**: A request through the default transport does not finish, or a read request throws before any status arrives
- **Property (P)**: The request ends within the limit, a read is tried again within the retry budget, a write is sent once, and the caller sees the same kind of failure as before
- **Preservation**: On a healthy network every request, header, order and result is unchanged, and the 429 and 503 rule is unchanged
- **Read request**: A GET, or a POST marked `readOnly: true`. Type `ReadRequest`
- **Write request**: Any other request. In this repository, the five write shapes of the remediation executor
- **Attempt**: One call to the transport. The first attempt and up to three retries make at most four
- **Answer limit**: `DEFAULT_ANSWER_TIMEOUT_MS`, 15000 ms, or the `answerTimeoutMs` option. It covers the connection and the wait for the status and headers
- **Silence limit**: `DEFAULT_SILENCE_TIMEOUT_MS`, 10000 ms, or the `silenceTimeoutMs` option. It covers the body and restarts on every piece of data
- **Body failure**: an error the default transport raises while it reads a body, from the connection or the silence limit. A body that is not JSON is not one

## Bug Details

### Bug Condition

```
FUNCTION isBugCondition(X)
  INPUT: X of type (request, outcomes), where outcomes is the sequence of what each attempt gets:
         an answer with a status, a thrown error, or no answer
  OUTPUT: boolean

  RETURN X.outcomes contains "no answer"
         OR (isRead(X.request) AND X.outcomes[0] = "thrown error")
END FUNCTION
```

### Examples

- Field evidence with the published CLI 0.1.0: three scans of one small repository, minutes apart. In two of them six registry and advisory connections failed together after about 10 seconds with a connect timeout. Those signals came back unavailable and one package got a different State. On other runs a scan did not finish within 300 seconds.
- A registry GET throws `fetch failed` once and then answers 200. Expected: the signal is available. Actual: the signal is unavailable.
- A registry GET answers and its body stops halfway. Expected: the read ends after 10 seconds of silence and is tried again. Actual: the scan waits with no limit.
- A full registry document of 11 MB arrives steadily over 17 seconds. Expected and actual: it is read in full, with no limit passed.
- The executor's create-pull POST gets no answer. Expected: one attempt and the outcome `unknown`, since the pull request may exist. Actual: no limit. Before this fix, a thrown write answered failed.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- The User-Agent header and `redirect: "manual"` (health-scoring Requirement 8, hosted-plans 2.10)
- The 429 and 503 rule: three retries, 500 ms base delay doubled per retry, full jitter, `UpstreamError` with the last status (health-scoring Requirement 9)
- Every other status is returned at once
- Every outcome of the executor for a write that answers with a status, and failed for a write that cannot be built
- Every infra value, including the 60 second limits of the scan and remediate functions

**Scope:**
On a healthy network every answer arrives well inside 15 seconds, no body is silent for 10 seconds and no request throws, so no path changes. The six runs with the limits on gave the same States as the runs with the limits off.

## Hypothesized Root Cause

1. **No abort signal**: `createFetchTransport` passed no `signal` to `fetch`, so nothing ended a stalled connection or body.
2. **Retry on status only**: `requestWithRetry` awaited the transport outside any `try`, so a thrown error left at the first attempt.
3. **No read or write mark**: the request type carried only the method. The advisory query is a POST, so the method alone could not tell a read from a write.

## Correctness Properties

Property 1: Bug Condition - a stalled request ends at the limit

_For any_ request through the default transport whose answer never comes, the request SHALL reject with a plain `Error` once the answer limit has passed. _For any_ body that stops, reading it SHALL reject once the silence limit has passed, and a body that keeps arriving SHALL never be cut off. For a read, `requestWithRetry` SHALL make exactly four attempts in either case, with the sleeps the backoff gives.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5**

Property 2: Bug Condition - a read is retried after a thrown error

_For any_ sequence of outcomes drawn from {answer, 429, 503, thrown error, timeout}, `requestWithRetry` SHALL make at most four attempts, SHALL return a final answer as it is, SHALL throw `UpstreamError` when the last of four attempts is 429 or 503, and SHALL rethrow the last error when the last of four attempts throws.

**Validates: Requirements 2.3, 2.4, 2.5, 3.2, 3.3**

Property 3: Bug Condition - a write is sent once

_For any_ executor run in which one write throws or times out, that write SHALL be sent exactly once, no later write SHALL be sent, and the outcome SHALL be `unknown` at that step.

**Validates: Requirements 2.8, 2.9**

Property 4: Preservation - a healthy network

_For any_ scan in which some signal requests throw once and then answer, the report SHALL equal the report of the same scan over a clean transport.

**Validates: Requirements 3.1, 3.7**

## Fix Implementation

### Changes Required

**File**: `packages/engine/src/http.ts`

1. `DEFAULT_ANSWER_TIMEOUT_MS = 15_000` and `DEFAULT_SILENCE_TIMEOUT_MS = 10_000`, exported.
2. `TransportRequest` gains `readOnly?: true`. `ReadRequest` is `TransportRequest & ({ method: "GET" } | { method: "POST"; readOnly: true })`. `isReadRequest` is its type guard.
3. `createFetchTransport(fetchImpl, { answerTimeoutMs, silenceTimeoutMs })`. One `AbortController` per request. A timer aborts the request when no answer arrives in time, and is cleared when the answer comes or the request fails. `json` and `text` read the body as a stream. Each read of a piece of data races a silence timer, which aborts the request and cancels the stream when it fires. Timers are unreferenced, so none keeps a process alive. A timeout becomes a plain `Error`, "no answer within N ms" or "no data for N ms". Errors raised while a body is read are remembered as body failures, so a JSON parse error is never taken for one.
4. `requestWithRetry(transport, url, request: ReadRequest, options)`. Each attempt is wrapped in `try`. A thrown error is retried while attempts remain, under the same counter and delays as 429 and 503. When the attempts run out, a 429 or 503 throws `UpstreamError` and a thrown error is rethrown. The response it returns reads its body through the same budget: a body failure sends the request again and reads the new body when the status is the same. A request that fails `isReadRequest` at run time is not retried after a thrown error, so a call from plain JavaScript cannot repeat a write.

**File**: `packages/engine/src/clients/*.ts`

5. `cachedJson` and the GitHub, raw and policy clients take `ReadRequest`. Both advisory queries are marked `readOnly: true`.

**File**: `packages/api/src/remediate/executor.ts`, `response.ts`, `packages/web/src/load/remediate-client.ts`

6. The executor's `read` narrows the built request with `isReadRequest` before `requestWithRetry`. Its `write` builds the request first and sends it to the transport once. A build error answers failed as today. A send that throws, which includes a timeout, answers `unknown` with the step name. So does a pull request that GitHub answered with 201 when its body cannot be read, because the pull request exists and the reason "GitHub did not answer, the change may have been made, check the repository". A thrown write during review sites stays inside its own `catch`, so those comments count as dropped and the pull request outcome stands.
7. The response carries `unknown` with `step` and `reason`, like failed. The web shows "It is not known whether the pull request was opened." followed by the reason.

### What the executor does when a write times out

Before this fix, a thrown write answered failed, and the web said the pull request could not be opened. A timed out write may have been applied, so that sentence could be false. The executor now answers `unknown`. It never retries the write and never deletes anything. The guard of spec remediate stays as it was: no branch is created with less than 20 seconds left. The writes after it can take longer than 20 seconds at their limits, so a function that runs out of time there still leaves a branch, as before. A later request finds the branch through the branch check of spec remediate, Requirement 3.4. It answers existing when a pull request is open and refused when only the branch is there.

## Error Handling

No new exception type reaches a caller. A timeout is a plain `Error`, as a failed connection is a `TypeError` today. A body failure on the last attempt reaches the caller from `json` or `text`, where every caller below already catches. Every caller of `requestWithRetry` already turns a thrown value into an unavailable signal or a failure reason:

| Caller | On a thrown error |
|---|---|
| `clients/context.ts` `cachedJson` (npm, OSV) | rethrows, and `describeFailure` gives the message |
| `clients/attestations.ts` | unavailable, "no status received: ..." |
| `clients/deps-dev.ts` | failed graph, "no status received: ..." |
| `clients/github-api.ts` | failure `network` |
| `clients/github-raw.ts` | failure `network` |
| `clients/github-policy.ts` | policy text `failed` |
| `clients/github-file-source.ts` | the file counts as not read |
| `osv.ts` `runBatch` | rethrows to its caller, which marks advisories unavailable |
| `api/remediate/executor.ts` `read` | failed at the step |

## Hosted Time Budgets

The scan and remediate functions have 60 seconds and the snapshotter 600 seconds. They use the default limits. One read that never gets an answer is at most four attempts of 15 seconds and up to 3.5 seconds of backoff, so 63.5 seconds. A scan is a chain of such waits, so no per-request limit keeps a scan within 60 seconds when every request stalls. The function time limit stays the last stop, as before. The remediation executor still refuses to create a branch with less than 20 seconds left.

## Testing Strategy

All tests use the injectable transport, a fake fetch and fake timers. None touches the network.

- An answer that never comes: the transport rejects at 15 seconds, and a read makes four attempts with the backoff sleeps.
- A body that stalls midway: reading it rejects at 10 seconds of silence, and a read makes four attempts with the backoff sleeps.
- A body that sends a piece every 9 seconds: it is read in full.
- A healthy request leaves no timer, and a body that is not JSON is not sent again.
- A transport that throws a connect error twice and then answers: a read succeeds on the third attempt.
- The same for an executor write: one attempt, outcome `unknown`.
- A property over sequences of outcomes, numRuns 1000: attempts never exceed four, a final answer is returned as it is, and a write is never sent twice.
- A scan where some signal requests throw once: the report equals the clean report.
- The type rule: a `@ts-expect-error` line proves a PUT and an unmarked POST do not compile.

## Decisions made during implementation

1. **Two limits, not one total.** The last-publish signal reads the full registry document, up to 11 MB for some packages, and on this network one such body took 16.8 seconds while it arrived steadily. A limit on the total time would cut off healthy reads, so the body has a limit on silence instead.
2. **A plain `Error` for a timeout.** A new class would reach callers that test `instanceof`, so the message carries the reason.
3. **Reads only through `requestWithRetry`.** The type rejects a write, so no address list is needed.
4. **`unknown` for a write with no answer.** It is the only outcome the code can say truthfully.
