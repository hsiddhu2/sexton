# Sexton: Product Requirements

Version 1.2, 2 December 2026. Owner: Harpreet Singh Siddhu. This document is the single source of truth for what Sexton is and is not. Every spec, every design decision and every line of the write-up traces back to a numbered requirement here. If something is not in this document, it is not in scope. Changes to this document are versioned and dated.

## 1. Product statement

Sexton is an open-source engine that treats a repository's dependency graph as an attack surface. It scores every package on signals that predict compromise, enforces a policy file committed in the repo, opens remediation pull requests that carry their evidence, and produces an evidence pack for security and compliance reviewers. A scheduled agent re-scans and judges when a package's signals cross a policy line.

A sexton keeps the churchyard. He digs the graves, buries the dead, and tolls the bell when something changes. Sexton does that for your dependencies.

One sentence for the README: Sexton finds the dependencies that will hurt you, proves it, and opens the PR that fixes it.

## 2. Problem

Supply-chain compromises arrive through packages that looked fine in the lockfile. event-stream (maintainer handover, 2018), ua-parser-js (account takeover, 2021), colors (maintainer sabotage, 2022), xz (long-game maintainer infiltration, 2024). The signals that preceded each were visible in public registry data at the time. Sexton reads those signals for every direct dependency of a repository, keeps their history, enforces a policy on them, and opens the fix.

Other tools cover parts of this. [Socket's CLI](https://github.com/SocketDev/socket-cli) scans dependencies and gates installs, and its scans go through the Socket API with an account token. [npq](https://github.com/lirantal/npq) audits one package before you install it, with checks that include the publisher (`_npmUser`), a new maintainer, install scripts and provenance regression. [Renovate](https://docs.renovatebot.com) opens pull requests that update versions, and its replacement rules swap one package name for another. OSV-Scanner's fix command edits the manifest and lockfile locally and opens no PRs. Sexton adds the parts around the signals: dated snapshots of each package's maintainers and attestations, a policy committed in the repository and enforced in CI, remediation PRs that carry their evidence, including a code-level migration, and an evidence pack with a digest.

The npm packument lists, for each version, its maintainers, the account that published it (`_npmUser`) and its provenance attestations (`dist.attestations`). On every scan Sexton reads the current maintainer list and the publisher of the installed and the earlier version from the packument, each version's maintainer list for the timeline, and provenance from the registry's attestations endpoint. The packument shows the maintainer list as it stands today and as it stood at each publish, so a change between two releases leaves no trace in it. Sexton keeps its own dated snapshots to see those changes.

## 3. Users and personas

P1. Maintainer Maya. Owns three to ten JavaScript repos at a mid-size company. Gets Dependabot noise, ignores most of it. Wants to know which of her dependencies are actually dangerous and wants the fix done for her. Primary user of the UI and the PRs.

P2. Security Sam. Application security engineer at a regulated company. Has to answer "what is in our software" for auditors and third-party-risk reviewers. Wants a policy he can commit and enforce in CI, and an evidence pack he can hand over. Primary user of the policy file and the evidence pack.

P3. Reviewer Rita. Hackathon judge or open-source evaluator. Has three minutes. Wants to see it work end to end and understand why it matters. Primary user of the hosted demo.

P4. The agent. Sexton's own scheduled re-scan. Needs the same engine the humans use, plus a way to judge whether a change matters.

## 4. Scope

### 4.1 Release 0.1 (Kiroween 2026, ships by 4 Dec 2026)

In scope:
- npm ecosystem only. package.json and package-lock.json. pnpm and yarn lockfiles are out.
- Direct dependencies scored. Transitive reach computed but transitive packages not individually scored.
- Seven signals: abandonment, known advisories, install scripts, maintainer change, provenance presence and regression, publisher change, new dependency (publisher change and new dependency added in 0.8).
- Daily snapshotter for maintainers, install scripts and attestations per package.
- Policy file sexton.policy.yml with four rule types.
- Remediation PRs: version bump, removal, and one migration (node-sass to sass).
- Evidence pack as JSON and Markdown containing the SBOM in CycloneDX JSON, policy results, remediation log.
- Cemetery UI, hosted, public, no login required to scan a public repo.
- CLI with scan, check and evidence commands.
- GitHub Action wrapping the CLI.
- Kiro Crew app that re-scans on a cron and judges whether a change crosses a policy line: [Sexton Vigil](https://github.com/hsiddhu2/sexton-crew), in its own repository. The README roadmap says what it does.
- A read-only MCP server (`packages/mcp`) and a Kiro Power (`powers/sexton`) that let Kiro ask Sexton about a project's direct dependencies: four tools over the same scan the CLI runs. Spec sexton-power.

Out of scope for 0.1, on the public roadmap:
- Other ecosystems (PyPI, Maven, Go, Cargo).
- Typosquat, license drift, bus factor, download trend as signals.
- Migrations beyond node-sass to sass.
- SPDX output.
- Private repos (requires GitHub App installation flow).
- Multi-user accounts, teams, SaaS billing.
- Transitive package scoring.

### 4.2 Product roadmap

See ROADMAP.md. Nothing enters a spec until promoted into this document.

## 5. Functional requirements

Format: R-<area>-<n>. Each is testable. EARS phrasing where it fits.

### 5.1 Intake

R-IN-1. WHEN a user submits a public GitHub repository URL, THE SYSTEM SHALL fetch package.json and package-lock.json from the default branch and resolve the list of direct dependencies with their installed versions.
R-IN-2. IF package-lock.json is absent, THE SYSTEM SHALL resolve installed versions from package.json ranges using the npm registry's latest matching version and SHALL label the scan as "unlocked" in all outputs.
R-IN-3. IF the repository has no package.json, THE SYSTEM SHALL return a clear error naming the missing file and SHALL NOT produce a partial scan.
R-IN-4. THE SYSTEM SHALL cap a scan at 300 direct dependencies and SHALL tell the user when the cap is hit.

### 5.2 Signals

R-SG-1. FOR EACH direct dependency, THE SYSTEM SHALL read last publish date and per-version deprecated flag from the npm registry packument.
R-SG-2. FOR EACH direct dependency, THE SYSTEM SHALL read hasInstallScript for the installed version from the abbreviated packument and SHALL NOT download the tarball.
R-SG-3. FOR EACH direct dependency, THE SYSTEM SHALL query known advisories for the installed version from OSV using querybatch and SHALL record advisory ID, severity and summary.
R-SG-4. FOR EACH direct dependency, THE SYSTEM SHALL read the current maintainers list from the packument and SHALL compare it with the most recent snapshot. A maintainer added or removed since the last snapshot SHALL be recorded as a maintainer change event with both lists.
R-SG-5. FOR EACH direct dependency, THE SYSTEM SHALL query the npm attestations endpoint for the installed version and SHALL record whether a provenance attestation exists and its predicateType. WHEN a previous version had provenance and the installed version does not, THE SYSTEM SHALL record a provenance regression.
R-SG-6. FOR EACH direct dependency, THE SYSTEM SHALL read the resolved dependency graph from deps.dev and SHALL record transitive reach as the count of packages in the repository's graph that depend on it.
R-SG-7. THE SYSTEM SHALL cache every registry, deps.dev and OSV response for 24 hours keyed by package and version and SHALL NOT fetch the same key twice within that window.
R-SG-8. THE SYSTEM SHALL send a User-Agent identifying Sexton and a contact address on every outbound request.
R-SG-9. WHEN any upstream returns HTTP 429, THE SYSTEM SHALL back off with jitter, retry at most three times, and on final failure SHALL mark that signal as "unavailable" for that package rather than failing the scan.
R-SG-10. FOR EACH direct dependency, THE SYSTEM SHALL compare who published the installed version, and how (a trusted publisher through OIDC or a token by hand), with the greatest earlier semver version published before it, and SHALL record both publishers, both methods and both publish times.
R-SG-11. FOR EACH direct dependency, THE SYSTEM SHALL record each dependency the installed version added since that earlier version, at most five per package, with its range, the version that range resolved to when the installed version was published, that version's publish time and whether it has an install script, and SHALL record when the cap is hit.

### 5.3 Snapshotter

R-SN-1. THE SYSTEM SHALL run a scheduled job once per day that records, for every package seen in any scan in the last 90 days, the current maintainers list, hasInstallScript per published version, and attestation presence per published version.
R-SN-2. Snapshots SHALL be append-only. THE SYSTEM SHALL NOT overwrite or delete a prior snapshot.
R-SN-3. THE SYSTEM SHALL expose a package's snapshot history to the signals engine so that maintainer change and provenance regression are computed from history, not from a single read.

### 5.4 States

R-ST-1. THE SYSTEM SHALL assign exactly one state to each direct dependency from this set: Alive, Restless, Haunted, Dead, Possessed.
R-ST-2. State rules, evaluated in order, first match wins:
- Possessed: a maintainer change event in the last 90 days, OR a provenance regression, OR a new install script appeared in a version published in the last 90 days, OR a newly added dependency has an install script or was published at most 7 days before the installed version, OR the publisher changed from a trusted publisher to a token. The last two are checked after the first three.
- Dead: deprecated flag set on the installed version, OR (last publish more than 24 months ago AND one or more advisories of any severity on the installed version).
- Haunted: one or more advisories of severity High or Critical on the installed version.
- Restless: last publish more than 24 months ago, OR one or more advisories of severity Low or Moderate.
- Alive: none of the above.
- When the advisories signal is unavailable, the Dead rule for a stale package with an advisory does not match, so a package with a last publish more than 24 months ago and advisories unavailable is Restless.
- When last publish, deprecation and advisories are all unavailable and no Possessed rule matched, the state is Restless.
R-ST-3. The state function SHALL be deterministic: the same inputs always produce the same state.
R-ST-4. The state function SHALL be monotonic in age: holding all else equal, an older last-publish date never produces a healthier state.

### 5.5 Policy

R-PO-1. THE SYSTEM SHALL read sexton.policy.yml from the repository root. IF absent, THE SYSTEM SHALL apply the built-in default policy and SHALL say so in every output.
R-PO-2. The policy file SHALL be versioned (version: 1) and SHALL be validated against a published JSON Schema before use. An invalid policy SHALL fail the scan with the validation error.
R-PO-3. Release 0.1 rule types:
- forbid_state: fail when any direct dependency is in a listed state.
- forbid_install_scripts: fail when any direct dependency has an install script, with an allow list by package name.
- max_age_months: fail when any direct dependency's last publish is older than N months.
- require_provenance: fail when a listed package (or all, with "*") lacks a provenance attestation.
R-PO-4. Every rule SHALL support packageRules-style matchers: matchPackageNames, matchPackagePatterns, excludePackageNames.
R-PO-5. THE SYSTEM SHALL produce a policy result listing every rule, pass or fail, and the packages that caused each failure.
R-PO-6. The CLI check command SHALL exit non-zero when any rule fails, so CI can gate on it.

### 5.6 Remediation

R-RM-1. FOR EACH package in state Haunted, Dead or Possessed, THE SYSTEM SHALL propose exactly one remediation: bump, remove, or migrate.
R-RM-2. Bump: THE SYSTEM SHALL select the lowest version that satisfies the package's declared range, is not deprecated, and has no advisories of severity Moderate or above. IF no such version exists within the range, THE SYSTEM SHALL propose the lowest such version outside the range and SHALL label it as a major upgrade.
R-RM-3. Remove: proposed when the package has zero import sites in the repository.
R-RM-4. Migrate: proposed when a migration recipe exists for the package. Release 0.1 ships one recipe: node-sass to sass.
R-RM-5. WHEN a user requests a remediation PR, THE SYSTEM SHALL create a branch named sexton/<kind>-<package>, commit the change, and open a pull request. THE SYSTEM SHALL NOT push to the default branch and SHALL NOT merge.
R-RM-6. Every PR body SHALL contain: the package and installed version, its state and the signals that caused it with sources and timestamps, the proposed change, and for migrations the list of files changed and the list of sites left for human review.
R-RM-7. The node-sass to sass recipe SHALL: replace node-sass with sass in package.json at a compatible version, update sass-loader if present to a Dart Sass compatible version, and SHALL leave a review comment at every stylesheet containing /deep/ or a legacy render() call rather than editing it.
R-RM-8. THE SYSTEM SHALL record every PR it opens in the remediation log with repository, branch, PR URL, package, kind and timestamp.

### 5.7 Evidence pack

R-EV-1. THE SYSTEM SHALL produce an evidence pack on demand containing: scan metadata (repo, commit, time, Sexton version, policy version), a CycloneDX 1.5 JSON SBOM of direct dependencies, the per-package signal results with sources, the policy results, and the remediation log.
R-EV-2. The evidence pack SHALL be available as a single JSON file and as a Markdown report rendered from the same data.
R-EV-3. The evidence pack SHALL contain a SHA-256 hash of its JSON body so that a reviewer can verify it was not edited.

### 5.8 User interface

R-UI-1. THE SYSTEM SHALL render each direct dependency as a grave in a cemetery scene. Grave form encodes state: a rounded stone with a party hat and flowers for Alive, a tilted stone with a hand clawing out of the dirt for Restless, a cross for Haunted, a cracked tilted stone with a lounging skeleton for Dead, and an open grave with a dancing devil-costumed zombie for Possessed. Colour follows the same state. Graves sit in three depth tiers by state group, each at a fixed scale. A replay, which shows one package, draws its grave full size. No continuous encodings. A package whose installed version is not yet published on the chosen date shows an unmarked mound (the Not-published form), and a package with a logged pull request shows a pennant beside its grave. Neither changes the grave form of a State.
R-UI-2. A ghost above a grave SHALL mean one or more advisories, and nothing else.
R-UI-3. Graves SHALL be ordered by triage priority: Possessed first, then by state from least healthy to most healthy (Dead, Haunted, Restless, Alive), then by highest advisory severity, then by transitive reach descending, then by name.
R-UI-4. WHEN a grave is pointed at or selected, THE SYSTEM SHALL show its name, version, state, a plain sentence of the rule that produced it and three of its signals in a fixed panel beside or under the scene, never over a grave. WHEN a grave is opened, THE SYSTEM SHALL show the package in a drawer with three tabs: Evidence (its state, the rule that produced it, and every signal with its source and fetch time), The fix (the proposed remediation and its change, with a preview of the PR body) and History (its states over time). The drawer shows the scan date.
R-UI-5. The scene SHALL be readable without the legend by a first-time viewer. Verified by one person outside the project before submission.
R-UI-6. The scene SHALL render 300 graves without visible lag on a 2020 laptop.
R-UI-7. The UI SHALL meet WCAG 2.1 AA for text contrast and keyboard navigation. Every grave SHALL be reachable by keyboard.
R-UI-8. THE SYSTEM SHALL play no generated sound and SHALL place no tooltip or speech bubble over the cemetery. It MAY play one recorded music track with its credit, only after the user turns Music on. While no track is set, THE SYSTEM SHALL ship no audio file and SHALL show no Music button.
R-UI-9. THE SYSTEM SHALL show a product home page at / that says what Sexton is, where it runs and what comes next, with the cemetery at /cemetery, a live scan at /scan?repo=<owner/name> and older links forwarded.
R-UI-10. WHEN a live scan of the same repository finished in this browser less than 15 minutes ago, THE SYSTEM SHALL show it again with no new scan, say how old it is and offer Rescan. The saved scans SHALL stay in the browser.

### 5.9 CLI and Action

R-CL-1. sexton scan <repo-or-path> SHALL print a table of packages, states and signals and SHALL write scan.json.
R-CL-2. sexton check SHALL evaluate the policy and exit non-zero on failure.
R-CL-3. sexton evidence SHALL write the evidence pack.
R-CL-4. The GitHub Action SHALL run sexton check on pull requests and post a summary comment.

### 5.10 Agent (Kiro Crew app)

R-AG-1. The Crew app SHALL re-scan a configured list of repositories on a daily cron.
R-AG-2. WHEN a re-scan finds a package whose state changed, THE agent SHALL judge whether the change crosses a policy line and SHALL post a summary naming the package, the old and new state, the signal that changed, and the proposed remediation.
R-AG-3. The agent SHALL NOT open PRs on its own. It proposes. A human requests.

## 6. Non-functional requirements

N-1. Security. No secrets in the repository. GitHub credentials held in AWS Secrets Manager. Least-privilege IAM. Public endpoints behind WAF. Local working files are gitignored.
N-2. Privacy. Sexton reads only public repositories in release 0.1. It stores package metadata, never source code.
N-3. Performance. A scan of 50 direct dependencies completes in under 20 seconds with a warm cache and under 60 seconds cold.
N-4. Reliability. An upstream outage degrades one signal, never the whole scan.
N-5. Observability. Every outbound request is logged with target, status and latency. Every scan has a correlation ID.
N-6. Cost. The hosted demo runs within the AWS free tier plus under 20 USD per month at launch traffic.
N-7. Licensing. Apache-2.0. All runtime dependencies permissively licensed. Development-only tools may carry a weak copyleft licence such as MPL-2.0 when used unmodified and never shipped, each recorded in docs/adr. Sexton scans itself in CI and must pass its own default policy.
N-8. Quality. Property-based tests on the state function, the bump selector, the cache and the policy evaluator. Unit tests on every recipe. The product's own CI runs Sexton against the product's own repo.
N-9. Documentation. README leads with the one-sentence pitch and a one-command demo. docs/ holds ADRs, threat model, architecture, Well-Architected review.

## 7. Definitions

Direct dependency: a package listed in dependencies or devDependencies of the root package.json.
Installed version: the version recorded in package-lock.json, or resolved per R-IN-2.
Signal: a single observed fact about a package from a named source at a timestamp.
State: the single label assigned to a package by R-ST-2.
Remediation: a proposed change to the repository that moves a package out of Haunted, Dead or Possessed.
Evidence pack: the bundle defined in R-EV-1.
Snapshot: one dated record of a package's maintainers, install scripts and attestations.
Policy: the rules in sexton.policy.yml.

## 8. Assumptions and dependencies

- npm registry, deps.dev, OSV and the attestations endpoint remain free and unauthenticated. Verified 7 Nov 2026.
- GitHub MCP server provides create_branch, push_files, create_pull_request. Verified.
- Kiro IDE generates fast-check property tests from spec requirements. Verified.
- A CycloneDX 1.5 JSON document can be produced with a maintained JS library. To be verified before the evidence spec.

## 9. Risks

- Migration recipe scope creep. Mitigation: one recipe, done well, review comments for everything not mechanical.
- Snapshot history is empty at launch, so maintainer change cannot fire on day one. Mitigation: seed from the first scan and say so in the UI. Demo uses a seeded fixture that shows a change.
- Hosted demo abuse. Mitigation: 300-dependency cap, rate limit per IP at the edge, public repos only.
- Judges will not install Crew. Mitigation: Crew app is a bonus. The hosted UI and CLI are the main entry.

## 10. Traceability

Every Kiro spec names the requirements it implements. Every PR names the spec. The write-up quotes requirement IDs.

## Change log

0.1, 7 Nov 2026. First version. Policy file renamed from graveyard.policy.yml to sexton.policy.yml.
0.2, 20 Nov 2026. R-UI-3 triage order adds state rank after Possessed. N-7 limited to runtime dependencies, dev-only weak copyleft recorded in docs/adr.
0.3, 21 Nov 2026. R-ST-2: age alone gives Restless, Dead needs deprecation or age with an open advisory.
0.4, 23 Nov 2026. R-UI-1: Not-published form and pull request marker. R-UI-4: drawer shows the scan date. Time features: history scrubber, burial, replay.
0.5, 24 Nov 2026. R-UI-1: Alive and Restless get distinct forms. Characters and costumes act out each state.
0.6, 24 Nov 2026. R-UI-1: a replay draws its one grave full size. The cemetery footer stays in view at 960 px and wider only, because below that the wrapped controls would leave almost no cemetery on screen.
0.7, 25 Nov 2026. R-UI-8: sound off by default and speech bubbles. R-UI-1: a grave's art never covers another grave's name. The replay header labels its window end and the time shown. A replay's grave bursts open at its Possessed stop. A burial has a priest. The graves rise on first load.
0.8, 25 Nov 2026. R-SG-10 publisher change and R-SG-11 new dependency signals. R-ST-2: two Possessed conditions added after the existing three.
0.9, 25 November 2026. Section 2: the packument fields Sexton reads are named, and Socket, npq and Renovate are named as partial overlaps in place of the claim that no tool combines these parts. Release 0.1 lists seven signals.
1.0, 25 November 2026. R-RM-2: a bump is never proposed over a declared range that is not a registry semver range, and the node-sass migration never raises sass-loader over one. R-RM-3: no remove for @types/* or compiler helper runtimes. R-RM-6: a migration body says when its scan was incomplete. Spec remediation-safety.
1.1, 26 November 2026. Section 4.1: the MCP server and the Kiro Power. Spec sexton-power.
1.1, 26 November 2026. R-UI-4: a fixed panel shows the grave pointed at, and the drawer has the tabs Evidence, The fix and History. R-UI-8: no generated sound, tooltip or speech bubble. One recorded music track at most, off until the user turns it on. Spec clean-site.
1.1, 27 November 2026. R-UI-9: the home page and the new addresses. R-UI-10: the browser scan cache and Recent scans. Spec home-page.
1.2, 2 December 2026. R-ST-2 states the rule the engine applies when last publish, deprecation and advisories are all unavailable. Section 4.1 names Sexton Vigil as the Kiro Crew app and links it.
