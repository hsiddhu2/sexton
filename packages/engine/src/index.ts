// Sexton engine. Public surface is defined by the specs under .kiro/specs.

export type {
  Advisory,
  AvailableSignal,
  HealthReport,
  PackageHealth,
  PackageRef,
  PackageSignals,
  Severity,
  Signal,
  SignalName,
  State,
  UnavailableSignal,
} from "./types.js";
export { RULE_TYPES, SEVERITIES, SIGNAL_NAMES, STATE_ORDER } from "./types.js";

export { available, unavailable, cleanReason, fromIso, toIso, isAvailable, MAX_REASON_LENGTH } from "./signal.js";
export { evaluateState, stateFromSignals, healthRank, monthsBefore, STALE_AFTER_MONTHS } from "./state.js";
export type { StateInputs, StateResult } from "./state.js";
export { normaliseSeverity, severityFromScore, severityFromOsv, isSeverity } from "./severity.js";
export type { OsvSeverityFields } from "./severity.js";

export { CachedFetcher, MemoryCacheStore, cacheKey, DEFAULT_CACHE_TTL_MS } from "./cache.js";
export type { CacheEntry, CacheStore, CachedFetcherOptions, Clock } from "./cache.js";
export { createFetchTransport, requestWithRetry, backoffDelay, isReadRequest, UpstreamError, RETRY_STATUSES, DEFAULT_MAX_RETRIES, DEFAULT_BASE_DELAY_MS, DEFAULT_ANSWER_TIMEOUT_MS, DEFAULT_SILENCE_TIMEOUT_MS } from "./http.js";
export type { Transport, TransportRequest, ReadRequest, TransportResponse, RetryOptions, FetchTransportOptions, Sleep, Random } from "./http.js";
export { ENGINE_VERSION, USER_AGENT, REPO_URL } from "./version.js";

export { scorePackages, scoreOne, buildHealth } from "./score.js";
export { mapWithConcurrency, PACKAGE_CONCURRENCY } from "./util/concurrency.js";
export type { ScoringDependencies } from "./score.js";

// cemetery-time
export { timelineFacts } from "./timeline/facts.js";
export type { TimelineFactsInput } from "./timeline/facts.js";
export { stateAsOf, stateInputsAsOf, seenTimes, currentForm, NOT_PUBLISHED_FORM, NOT_PUBLISHED_REASON } from "./timeline/as-of.js";
export { buildTimeline, MAX_REASON_LENGTH as TIMELINE_MAX_REASON_LENGTH } from "./timeline/build.js";
export {
  TIMELINE_MAX_VERSIONS,
  TIMELINE_MAX_ADVISORIES,
  TIMELINE_MAX_MAINTAINERS,
  TIMELINE_MAX_SEGMENTS,
} from "./timeline/types.js";
export type {
  Form,
  PackageTimeline,
  StateAsOf,
  TimelineAdvisory,
  TimelineFacts,
  TimelineSegment,
  TimelineVersion,
} from "./timeline/types.js";
export { fetchAdvisoryPublished } from "./clients/osv.js";
export type { TimelineSink, TimelineSinkInput } from "./score.js";
export type { ClientContext } from "./clients/context.js";
export { fetchPackumentSignals, fetchInstallScriptSignal, extractLastPublish, extractDeprecated, packumentUrl, encodePackageName, NPM_REGISTRY, ABBREVIATED_ACCEPT } from "./clients/npm.js";
export { fetchAdvisoriesSignal, fetchAdvisory, queryVulnIds, OSV_API, OSV_MAX_PAGES } from "./clients/osv.js";

// history-signals
export type {
  MaintainerChangeEvent,
  MaintainerChangeValue,
  NewInstallScriptEvent,
  NewSignals,
  OriginalSignals,
  ProvenanceRegressionValue,
  ProvenanceValue,
  TransitiveReachValue,
} from "./types.js";
export { NEW_SIGNAL_NAMES, ORIGINAL_SIGNAL_NAMES } from "./types.js";

export { InMemorySnapshotStore, InvalidCaptureTimeError, MAX_SNAPSHOT_VERSIONS, RECENT_WINDOW_MS } from "./snapshot.js";
export type { Snapshot, SnapshotStore, SnapshotVersion } from "./snapshot.js";

export { unionGraph, transitiveReach } from "./reach.js";
export type { NameEdge, ResolvedGraph, UnionGraph } from "./reach.js";

export {
  compareVersionOrder,
  earlierVersion,
  evaluateProvenanceRegression,
  isRecent,
  maintainerChangeValue,
  maintainerDiff,
  newInstallScriptEvents,
  publishedVersions,
} from "./history.js";
export type { MaintainerDiff, ProvenanceRegressionInput, ProvenanceRegressionOutcome, PublishedVersion } from "./history.js";

// Spec new-signals.
export { publishRecord, publisherChangeValue } from "./publisher.js";
export {
  dependenciesOf,
  dependencyDiff,
  detailNames,
  FRESH_WINDOW_MS,
  isFresh,
  isResolvable,
  NEW_DEPENDENCY_CAP,
  newDependencyValue,
  possessingDependency,
  resolveDependency,
} from "./new-dependency.js";
export type { AddedDependency, DependencyDiff, DocRead } from "./new-dependency.js";
export { fetchNewDependencySignal } from "./clients/new-dependency.js";
export type {
  NewDependencyEntry,
  NewDependencyValue,
  PublisherChangeValue,
  PublishMethod,
  PublishRecord,
} from "./types.js";

export { runSnapshotter } from "./snapshotter.js";
export type { SnapshotterFailure, SnapshotterResult } from "./snapshotter.js";

export { fetchProvenanceSignal } from "./clients/attestations.js";
export { fetchDependencyGraph } from "./clients/deps-dev.js";
export type { GraphFetch } from "./clients/deps-dev.js";
export { extractMaintainers, fetchMaintainersSignal } from "./clients/maintainers.js";

export { collectReach, buildHistorySignals } from "./score.js";
export type { HistorySignalInput, ReachPhase, ScoreOneOptions } from "./score.js";

// policy
export { parsePolicy } from "./policy/parse.js";
export { formatPolicy } from "./policy/format.js";
export { evaluatePolicy } from "./policy/evaluate.js";
export { DEFAULT_POLICY } from "./policy/default.js";
export { inScope } from "./policy/match.js";
export { POLICY_SCHEMA } from "./policy/schema.js";
export type {
  ErrorCode,
  Failure,
  ForbidInstallScriptsRule,
  ForbidStateRule,
  MaxAgeMonthsRule,
  ParseResult,
  Policy,
  PolicyResult,
  PolicySource,
  RequireProvenanceRule,
  Rule,
  RuleResult,
  RuleType,
  Unevaluated,
  ValidationError,
} from "./types.js";

// repo-intake
export { parseRepoUrl, formatRepoUrl, isValidOwner, isValidRepo } from "./intake/url.js";
export { isValidPackageName, MAX_PACKAGE_NAME_LENGTH } from "./intake/names.js";
export { parsePackageJson, applyLockfile, parseManifests } from "./intake/manifest.js";
export { resolveUnlocked, isResolvableRange, UNRESOLVED_VERSION, MAX_RANGE_LENGTH } from "./intake/resolve.js";
export { applyCap, MAX_DIRECT_DEPENDENCIES } from "./intake/cap.js";
export { intakeRepo } from "./intake/intake.js";
export { scanMetadata, attachScan } from "./intake/scan.js";
export {
  fetchManifest,
  fetchRepoManifests,
  manifestUrl,
  GITHUB_RAW_SOURCE,
  GITHUB_RAW_HOST,
  MAX_MANIFEST_BYTES,
} from "./clients/github-raw.js";
export type { ManifestFile, ManifestOutcome, LockfileOutcome, ManifestFailure } from "./clients/github-raw.js";
export type { CapResult } from "./intake/cap.js";
export type {
  RepoRef,
  ParseRepoUrlResult,
  DependencyOrigin,
  Resolution,
  IntakePackage,
  SkippedCounts,
  LockfileVersion,
  ParsedDependency,
  PackageJsonOk,
  PackageJsonParse,
  ManifestsOk,
  ManifestsParse,
  ManifestParseError,
  IntakeErrorCode,
  IntakeError,
  IntakeSuccess,
  IntakeResult,
  ScanMetadata,
} from "./types.js";
export { INTAKE_ERROR_CODES } from "./types.js";
export type { TextBody } from "./http.js";

// remediation
export { planRemediation, REASON_INSTALLED_INVALID, REASON_NOT_GATHERED } from "./remediation/plan.js";
export type { PlanOptions } from "./remediation/plan.js";
export { selectBump, isPassing } from "./remediation/select-bump.js";
export type { SelectBumpInput, SelectBumpResult } from "./remediation/select-bump.js";
export { orderCandidates, hasPrereleaseComparator, MAX_CANDIDATES } from "./remediation/candidates.js";
export type { Candidate } from "./remediation/candidates.js";
export { rangeStyle, styledRange } from "./remediation/range-style.js";
export type { RangeStyle } from "./remediation/range-style.js";
export { isPublishedVersion, MAX_VERSION_LENGTH } from "./remediation/published-version.js";
export { gatherBumpData, BUMP_CONCURRENCY } from "./remediation/gather-bump-data.js";
export type { BumpTarget, BumpData, BumpFailure, BumpDataResult } from "./remediation/gather-bump-data.js";
export { bumpTargets } from "./remediation/bump-targets.js";
export { branchName, BRANCH_PREFIX, MAX_BRANCH_LENGTH } from "./remediation/branch-name.js";
export { encodeName, decodeName } from "./remediation/encoded-name.js";
export { isValidBranchName } from "./remediation/is-valid-branch-name.js";
export { buildPrIntent, BASE_REF_DEFAULT } from "./remediation/pr-intent.js";
export { buildPrBody, MAX_BODY_CHARS } from "./remediation/pr-body.js";
export { escapeField } from "./remediation/escape-field.js";
export { EMPTY_RECIPE_REGISTRY, DEFAULT_RECIPE_REGISTRY } from "./remediation/recipes.js";
// migration-node-sass
export { REASON_MIGRATION_NOT_RUN, REASON_NO_CHANGE } from "./remediation/plan.js";
export { InMemoryFileSource } from "./remediation/file-source.js";
export { isSafePath, hasIgnoredSegment, IGNORED_DIRECTORIES } from "./remediation/safe-path.js";
export { capFileSource, MAX_LISTED, MAX_READ, MAX_FILE_BYTES } from "./remediation/capped-source.js";
export type { CappedSource } from "./remediation/capped-source.js";
export { findReviewSites, MAX_REVIEW_SITES } from "./remediation/review-sites.js";
export { reviewComments } from "./remediation/review-comments.js";
export { gatherMigrationData } from "./remediation/gather-migration-data.js";
export { SASS_LOADER_MINIMUM } from "./remediation/migration-candidates.js";
export { NODE_SASS_RECIPE, NODE_SASS_RECIPE_ID } from "./remediation/node-sass-recipe.js";
export { RECIPE_NOTES } from "./remediation/recipe-notes.js";
export { runMigrations, runRecipe, REASON_RECIPE_FAILED } from "./remediation/run-migrations.js";
export { MAX_ADVISORY_IDS } from "./remediation/version-data.js";
export { readPackageScripts, MAX_SCRIPTS } from "./intake/scripts.js";
export { REVIEW_RULES } from "./types.js";
export type {
  FileSource,
  ReviewRule,
  ReviewSite,
  ReviewComment,
  ScanCounts,
  RecipeResult,
  RecipeOutcome,
  PackageJsonView,
  PackageJsonEdits,
  MigrationData,
  RecipeInput,
  MigrationDetail,
} from "./types.js";
export type { RecipeRegistry } from "./remediation/recipes.js";
export { createInMemoryRemediationLog } from "./remediation/in-memory-log.js";
export { isValidLogEntry, LOG_FIELDS } from "./remediation/log-entry.js";
export { LOG_REJECTED_REASON } from "./remediation/remediation-log.js";
export type { RemediationLog, AppendResult } from "./remediation/remediation-log.js";
export { attachRemediations } from "./remediation/attach.js";
export { failingRulesFor } from "./remediation/failing-rules.js";
export { queryVulnIdsBatch, OSV_BATCH_SOURCE } from "./clients/osv.js";
export { REMEDIATION_KINDS, REMEDIATION_STATUSES } from "./types.js";
export type {
  RemediationKind,
  RemediationStatus,
  UnhealthyState,
  PackageJsonEdit,
  RemediationPlan,
  PrIntent,
  RemediationEntry,
  Recipe,
  FailingRule,
  PrContext,
  RemediationLogEntry,
} from "./types.js";
// evidence-pack
export { intakeRepoWithManifests } from "./intake/intake.js";
export type { IntakeManifests, IntakeWithManifests } from "./intake/intake.js";
export { canonicalJson, cleanJsonCopy } from "./evidence/canonical-json.js";
export type { JsonValue } from "./evidence/canonical-json.js";
export { sha256Hex, sha256HexOfText } from "./evidence/sha256.js";
export { npmPurl } from "./evidence/purl.js";
export { buildSbom, SBOM_SCOPE_PROPERTY, NPM_DEVELOPMENT_PROPERTY } from "./evidence/sbom.js";
export type { SbomInput } from "./evidence/sbom.js";
export { buildEvidencePack, serialiseEvidencePack, BUILD_FAILURES, COMMIT_NOTE } from "./evidence/build-pack.js";
export type { EvidenceInput } from "./evidence/build-pack.js";
export { verifyEvidencePack } from "./evidence/verify-pack.js";
export { SIGNAL_SUMMARIES } from "./evidence/signal-summary.js";
export {
  renderEvidenceMarkdown,
  DIGEST_LIMIT_SENTENCE,
  VERIFY_TEXT,
  FOOTER as EVIDENCE_FOOTER,
  LOG_NOT_CONNECTED,
  LOG_EMPTY,
  MAX_ADVISORIES_SHOWN,
} from "./evidence/render-markdown.js";
export { EVIDENCE_BUILD_FAILURES, EVIDENCE_VERIFY_FAILURES } from "./types.js";
export type {
  ManifestDigests,
  CycloneDxBom,
  CycloneDxComponent,
  CycloneDxProperty,
  CycloneDxExternalReference,
  EvidenceScan,
  EvidencePlan,
  EvidenceBody,
  EvidenceIntegrity,
  EvidencePack,
  EvidenceBuildFailure,
  EvidenceBuildResult,
  EvidenceVerifyFailure,
  EvidenceVerifyResult,
} from "./types.js";
// cli-and-action
export { intakeFromManifests } from "./intake/intake.js";
export type { ManifestTexts } from "./intake/intake.js";
export { fetchPolicyText, MAX_POLICY_BYTES, POLICY_FILE, policyUrl } from "./clients/github-policy.js";
export type { PolicyText } from "./clients/github-policy.js";
export { neutralise } from "./remediation/escape-field.js";
export { cleanLine } from "./remediation/clean-line.js";
export { countReferences, isUnreadSourcePath, UNREAD_SOURCE_DIRECTORIES, isCountedPath, COUNTED_EXTENSIONS } from "./remediation/count-references.js";
export type { CapLimits } from "./remediation/capped-source.js";
export { REMOVE_CHECK_LINE } from "./remediation/pr-body.js";

// Spec hosted-plans: Refs, the two GitHub API reads and the GitHub File source.
export { HEAD_REF, isCommitSha, isValidRef } from "./clients/github-ref.js";
export {
  GITHUB_API_ORIGIN,
  GITHUB_API_VERSION,
  MAX_TREE_BYTES,
  MAX_TREE_ENTRIES,
  TOKEN_PATTERN,
  headCommitUrl,
  isToken,
  listTree,
  resolveHeadCommit,
  treeUrl,
} from "./clients/github-api.js";
export type { ApiFailure, ApiFailureReason, GithubAuth, HeadCommit, TreeListing, TreeOutcome } from "./clients/github-api.js";
export { GithubFileSource, githubFileUrl, READ_BUDGET_MS } from "./clients/github-file-source.js";
export type { GithubFileSourceOptions, GithubSourceCounts } from "./clients/github-file-source.js";

// Spec remediate: structured package.json edits for the Executor.
export { applyPackageJsonEdits, detectIndent, DEPENDENCY_SECTIONS, REMOVE_SECTIONS } from "./remediation/apply-edits.js";
export type { ApplyFailure, ApplyResult } from "./remediation/apply-edits.js";
export { compareTriage, triageOrder } from "./triage.js";
