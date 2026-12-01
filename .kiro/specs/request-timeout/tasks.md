# Implementation Plan

All paths are under packages/engine unless stated. No network in tests. No new dependency.

- [x] 1. Amend the specs
  - [x] 1.1 Add a dated correction under spec health-scoring, Requirement 9, that points to this spec
    - _Requirements: 2.3, 2.4, 2.5_
  - [x] 1.2 Add a time budget for the whole scan to ROADMAP.md
    - _Requirements: 3.6_

- [x] 2. Time limit and read retries in src/http.ts
  - [x] 2.1 Add the answer limit, the silence limit, their options, the stream reader with the silence timer and the plain timeout errors to `createFetchTransport`
    - _Requirements: 2.1, 2.2, 3.4_
  - [x] 2.2 Add `readOnly`, `ReadRequest` and `isReadRequest`. Make `requestWithRetry` accept `ReadRequest` and retry a thrown error under the same counter and backoff
    - _Requirements: 2.3, 2.4, 2.5, 2.6, 3.2, 3.3_
  - [x] 2.3 Type the clients' requests as `ReadRequest` and mark both advisory queries `readOnly: true`
    - _Requirements: 2.6, 2.7_
  - [x] 2.4 Export the new names from src/index.ts
    - _Requirements: 2.2, 2.6_

- [x] 3. Writes in packages/api and packages/web
  - [x] 3.1 Narrow the executor's reads with `isReadRequest`. Build each write before sending it once, and answer `unknown` when the send throws
    - _Requirements: 2.8, 2.9, 3.5_
  - [x] 3.2 Carry `unknown` in the response body and show it in the web with its own text
    - _Requirements: 2.9_

- [x] 4. Tests
  - [x] 4.1 test/request-timeout.test.ts: an answer that never comes and a body that stalls midway each end at their limit, and a read makes four attempts with the backoff sleeps. A steady slow body is read in full. A connect error twice, then an answer. The type rule
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.6_
  - [x] 4.2 test/request-timeout.test.ts: a property over outcome sequences, numRuns 1000
    - _Requirements: 2.4, 2.5, 3.2, 3.3_
  - [x] 4.3 packages/api: a write that throws or times out is sent once and answers `unknown`. A property over the step that throws
    - _Requirements: 2.8, 2.9_
  - [x] 4.4 test/request-timeout.test.ts: a fixture scan where some signal requests throw once gives the clean report
    - _Requirements: 3.1_

- [x] 5. Checkpoint
  - Typecheck, lint with zero warnings, all unit tests and the self-scan pass.
  - _Requirements: 3.1, 3.7_
