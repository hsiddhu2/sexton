# Roadmap

Sexton is a product with a long road. Release 0.1 is the Kiroween 2026 slice. Everything below is sequenced, not promised by date.

## 0.1 (Kiroween 2026)

- npm, direct dependencies, public GitHub repos
- Seven signals: abandonment, advisories, install scripts, maintainer change, provenance regression, publisher change, new dependency
- Daily snapshotter for maintainers and attestations
- Policy file with four rule types and packageRules matchers
- Remediation PRs: bump, remove, one migration (node-sass to sass)
- Evidence pack: CycloneDX JSON SBOM, policy results, remediation log, hash
- Cemetery UI, CLI, GitHub Action
- CLI and MCP server published to npm as `sexton` and `sexton-mcp`
- Scheduled re-scan agent: [Sexton Vigil](https://github.com/hsiddhu2/sexton-crew), a Kiro Crew app. The [README roadmap](README.md#roadmap) says what it does.

## 0.2

- Transitive package scoring
- Typosquat distance and license drift signals
- Private repositories through a GitHub App
- Two more migration recipes
- Workspace scanning in the CLI
- A time budget for the whole scan that every request fits inside

## 0.3

- PyPI
- SPDX export
- Download trend and bus factor signals
- Policy inheritance and organisation defaults

## 1.0

- Maven, Go, Cargo
- Team accounts and audit retention
- Signed evidence packs
- Evidence pack export for SOC 2, DORA and CRA reporting
