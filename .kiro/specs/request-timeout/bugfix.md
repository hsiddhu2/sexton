# Bugfix Requirements Document

## Introduction

`packages/engine/src/http.ts` holds the Engine's only outbound transport and its retry rule (spec health-scoring, Requirements 8, 9 and 10.3). Requests had no time limit, and failed connections were not retried. A connection that fails is thrown at once and the signal becomes unavailable. A connection that opens and then stalls holds the scan until something outside the Engine ends it.

The fix gives every request through the default transport two limits. The answer, meaning the connection and the status and headers, must arrive within 15 seconds. The body may then fall silent for at most 10 seconds, and the timer restarts each time data arrives. A body that arrives very slowly but steadily is not cut off, and the time budget for the whole scan on the roadmap is what will bound it. A read request is retried after a thrown error or a timeout, under the same budget and backoff as a 429 or a 503. A write request is never retried. This release limits each request. A scan as a whole has no time limit of its own.

The bug condition is: a request through the default transport does not finish, or a read request throws before any status arrives.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a request through the default transport opens a connection and no answer or no complete body arrives THEN the system waits with no limit
1.2 WHEN a read request throws before any status arrives, such as a failed connection, THEN the system throws at once and the signal becomes unavailable without a second attempt
1.3 WHEN a request is passed to `requestWithRetry` THEN the type does not say whether the request reads or writes

### Expected Behavior (Correct)

2.1 WHEN a request through the default transport has no answer within `DEFAULT_ANSWER_TIMEOUT_MS` (15000 ms), or its body brings no data for `DEFAULT_SILENCE_TIMEOUT_MS` (10000 ms), THEN the system SHALL abort it and SHALL throw a plain `Error` that says which limit passed. The silence timer SHALL restart on every piece of body data, for the JSON path and the limited text path, and a healthy request SHALL leave no timer behind
2.2 WHEN the default transport is created THEN the system SHALL accept the options `answerTimeoutMs` and `silenceTimeoutMs`, and SHALL use the two defaults when they are absent
2.3 WHEN a read request throws or times out, including a body that fails or falls silent while it is read, and retries remain THEN the system SHALL back off with exponential delay and full jitter and SHALL send it again
2.4 WHEN a read request answers 429 or 503, throws or times out THEN the system SHALL count the attempt against the same maximum of three retries, for at most four requests including the first
2.5 WHEN the retries run out on a thrown error or a timeout THEN the system SHALL rethrow the last error, so the caller marks the signal unavailable with a plain reason as it does today for a failed connection
2.6 WHEN a caller passes a request to `requestWithRetry` THEN the system SHALL accept only a read request: a GET, or a POST marked `readOnly: true`, and any other request SHALL fail to compile
2.7 WHEN the advisory query is sent THEN the system SHALL mark it as a POST with `readOnly: true`, because it only reads
2.8 WHEN the remediation executor sends a write THEN the system SHALL send it to the transport once, with no retry after a status, a thrown error or a timeout
2.9 WHEN a write of the remediation executor throws or times out after it was built THEN the executor SHALL answer the outcome `unknown` with the step name and a fixed reason, because GitHub may have applied the write. A write that answers with a status keeps today's outcome.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN every request answers within the limit THEN the system SHALL CONTINUE TO send the same requests, in the same order, with the same headers, and SHALL return the same results
3.2 WHEN an upstream answers 429 or 503 THEN the system SHALL CONTINUE TO retry at most three times with a base delay of 500 ms, doubled for each retry, and full jitter, and SHALL CONTINUE TO throw `UpstreamError` with the last status when the retries run out
3.3 WHEN an upstream answers any other status THEN the system SHALL CONTINUE TO return it without a retry
3.4 WHEN the default transport sends a request THEN the system SHALL CONTINUE TO stamp the User-Agent of Requirement 8 and SHALL CONTINUE TO honour `redirect: "manual"`
3.5 WHEN a remediation write answers with a status THEN the executor SHALL CONTINUE TO answer as spec remediate says, and a write that cannot be built SHALL CONTINUE TO answer failed
3.6 WHEN the hosted functions run THEN their function time limits SHALL CONTINUE TO be the last stop for a scan, and no infra value SHALL change
3.7 WHEN tests run THEN the system SHALL CONTINUE TO make no network call, and no new dependency SHALL be added
