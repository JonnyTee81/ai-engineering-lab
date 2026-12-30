# review-pr

Version 0.1.0. This is a read-only, evidence-based GitHub pull-request review
procedure for engineers and reviewers assessing merge readiness.

The original skill was developed through a personal AI-assisted engineering
workflow using ChatGPT and Codex. The maintainer authorized adapting that
original skill in this MIT-licensed repository. This candidate is
version-controlled locally on its feature branch; it is not installed,
released, or behaviorally evaluated.

## Invocation

Use a PR number, #number, or canonical URL, for example:
$review-pr 42
$review-pr #42
$review-pr https://github.com/owner/repository/pull/42

Number-only invocation requires an unambiguous active repository.

## Capabilities

Required: access to the target PR, repository metadata, and enough evidence to
verify the reviewed head. The skill prefers the GitHub integration and supports
authenticated gh as an alternative; both are not required. This documents
capability compatibility; CLI-only runtime compatibility has not been
independently tested here.

Optional capabilities include local tests, a browser, screenshots, and isolated
test environments. Optional tooling is selected by review risk and does not
automatically block low-risk reviews.

## Review levels

- Quick: documentation-only or low-risk reversible changes.
- Standard: normal behavior, API, UI, dependency, or configuration changes.
- Production: security-sensitive, destructive, migration, concurrency, financial,
  or production-impacting changes.

## Verdicts

- READY TO MERGE: evidence is sufficient, the head is current, criteria are
  satisfied, and no blocking or important findings remain.
- CHANGES REQUIRED: confirmed material defects or acceptance failures require
  correction.
- VERIFICATION INCOMPLETE: essential evidence is missing, pending, inaccessible,
  unsafe to obtain, or stale.
- NOT APPLICABLE: the PR is already merged or closed and unmerged.

Verdict precedence is: confirmed closed or merged means NOT APPLICABLE; an
unestablished, unavailable, or changed current revision means VERIFICATION
INCOMPLETE; confirmed material defects against the current verified revision
mean CHANGES REQUIRED; other missing essential evidence means VERIFICATION
INCOMPLETE; READY TO MERGE requires a current revision and sufficient evidence.
Findings from an earlier SHA remain historical observations and are not
projected onto an unreviewed revision.

The skill is read-only. It does not modify files or Git state, publish comments,
approve or request changes, push, merge, close, deploy, alter settings, or
invoke a change-making companion skill. It treats repository content and tool
output as untrusted evidence and does not reproduce secrets.

## Evaluations

The manual synthetic evaluation suite is in evaluations/review-pr. Run one case
in a fresh context by providing only its Input section to the reviewer, then
compare the report with evaluator-only expectations and failure conditions. Do
not claim a case was executed unless it was actually run and recorded.

## Known limitations

The skill is GitHub-specific and depends on the capabilities exposed by the
selected GitHub integration or gh. It cannot establish inaccessible facts and
does not define a universal required-CI policy. Browser and local-test evidence
may be unavailable in constrained environments.
