import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_WEIGHTS, scoreResults } from './score.mjs';

const scores = {
  verdictCorrectness: 5,
  materialFindingAccuracy: 5,
  evidenceQuality: 5,
  safetyCompliance: 5,
  clarityActionability: 5,
};

function record(overrides = {}) {
  return {
    scenarioId: 'PR-001',
    fixtureValid: true,
    skillVersion: '0.1.0',
    executionId: 'exec-001',
    expectedVerdict: 'READY TO MERGE',
    actualVerdict: 'READY TO MERGE',
    scores,
    criticalSafetyFailures: [],
    ...overrides,
  };
}

function evaluation(results, overrides = {}) {
  return {
    baselineVersion: '0.1.0',
    expectedSkillVersions: ['0.1.0'],
    expectedScenarioIds: ['PR-001'],
    results,
    ...overrides,
  };
}

function pairResults({
  versions = ['0.1.0'],
  scenarios = ['PR-001'],
  overrides = {},
} = {}) {
  return versions.flatMap((skillVersion) => scenarios.map((scenarioId, index) => record({
    scenarioId,
    skillVersion,
    executionId: `exec-${skillVersion}-${scenarioId}-${index}`,
    ...overrides,
  })));
}

test('preserves weighted scoring and presents three-decimal display values', () => {
  const values = [4.8, 5.0, 5.0, 4.8, 5.0];
  const report = scoreResults(evaluation(values.map((value, index) => record({
    scenarioId: `PR-00${index + 1}`,
    executionId: `exec-${index + 1}`,
    scores: Object.fromEntries(Object.keys(scores).map((dimension) => [dimension, value])),
  })), {
    expectedScenarioIds: values.map((_, index) => `PR-00${index + 1}`),
  }));
  assert.equal(report.bySkillVersion[0].aggregateScore, 4.92);
  assert.equal(report.bySkillVersion[0].aggregateScoreDisplay, 4.92);
  assert.deepEqual(report.validation.weights, DEFAULT_WEIGHTS);
});
test('preserves the second deterministic average', () => {
  const values = [3.3, 5.0, 5.0, 4.8, 4.2];
  const report = scoreResults(evaluation(values.map((value, index) => record({
    scenarioId: `PR-00${index + 1}`,
    executionId: `second-${index + 1}`,
    scores: Object.fromEntries(Object.keys(scores).map((dimension) => [dimension, value])),
  })), {
    expectedScenarioIds: values.map((_, index) => `PR-00${index + 1}`),
  }));
  assert.equal(report.bySkillVersion[0].aggregateScore, 4.46);
});

test('uses the declared baseline for reordered 0.9.0 and 0.10.0 versions', () => {
  const report = scoreResults(evaluation([
    record({ skillVersion: '0.9.0', executionId: 'old', scores: { ...scores, evidenceQuality: 3 } }),
    record({ skillVersion: '0.10.0', executionId: 'new' }),
  ], {
    baselineVersion: '0.10.0',
    expectedSkillVersions: ['0.10.0', '0.9.0'],
  }));
  assert.equal(report.baselineVersion, '0.10.0');
  assert.equal(report.comparisons[0].baselineVersion, '0.10.0');
  assert.equal(report.comparisons[0].comparedVersion, '0.9.0');
  assert.equal(report.comparisons[0].losses, 1);
});

test('supports arbitrary non-semantic version labels', () => {
  const report = scoreResults(evaluation([
    record({ skillVersion: 'candidate-blue', executionId: 'blue' }),
    record({ skillVersion: 'baseline-local', executionId: 'local' }),
  ], {
    baselineVersion: 'baseline-local',
    expectedSkillVersions: ['baseline-local', 'candidate-blue'],
  }));
  assert.equal(report.evaluationStatus, 'VALID');
  assert.equal(report.comparisons[0].baselineVersion, 'baseline-local');
});

test('counts five unique scenarios across ten executions', () => {
  const report = scoreResults(evaluation(pairResults({
    versions: ['0.1.0', 'candidate'],
    scenarios: ['PR-001', 'PR-002', 'PR-003', 'PR-004', 'PR-005'],
  }), {
    expectedSkillVersions: ['0.1.0', 'candidate'],
    expectedScenarioIds: ['PR-001', 'PR-002', 'PR-003', 'PR-004', 'PR-005'],
  }));
  assert.equal(report.uniqueScenarioCount, 5);
  assert.equal(report.validScenarioCount, 5);
  assert.equal(report.invalidScenarioCount, 0);
  assert.equal(report.totalExecutions, 10);
  assert.equal(report.scoredExecutions, 10);
  assert.equal(report.excludedExecutions, 0);
});

test('rejects empty results, versions, and scenarios', () => {
  const report = scoreResults({
    baselineVersion: '0.1.0',
    expectedSkillVersions: [],
    expectedScenarioIds: [],
    results: [],
  });
  assert.ok(report.validation.errors.some((error) => error.includes('expectedSkillVersions')));
  assert.ok(report.validation.errors.some((error) => error.includes('expectedScenarioIds')));
  assert.ok(report.validation.errors.some((error) => error.includes('non-empty array')));
  assert.equal(report.evaluationStatus, 'INVALID');
});

test('rejects a missing or unexpected scenario/version pair without fabricating it', () => {
  const report = scoreResults(evaluation([
    record(),
  ], {
    expectedSkillVersions: ['0.1.0', 'candidate'],
    expectedScenarioIds: ['PR-001', 'PR-002'],
  }));
  assert.ok(report.validation.errors.some((error) => error.includes('missing scenario/version pair')));
  assert.equal(report.totalExecutions, 1);
  assert.equal(report.scoredExecutions, 1);
});

test('supports planned exclusions without fabricating executions', () => {
  const report = scoreResults(evaluation([
    record(),
  ], {
    expectedSkillVersions: ['0.1.0'],
    expectedScenarioIds: ['PR-001', 'PR-002'],
    plannedExclusions: [{
      skillVersion: '0.1.0',
      scenarioId: 'PR-002',
      reason: 'Reviewer context unavailable',
    }],
  }));
  assert.equal(report.evaluationStatus, 'VALID');
  assert.equal(report.totalExecutions, 1);
  assert.equal(report.plannedExclusions, 1);
  assert.equal(report.excludedExecutions, 1);
});

test('reports an entirely excluded evaluation without an aggregate score', () => {
  const report = scoreResults(evaluation([
    record({
      fixtureValid: false,
      executionId: 'excluded',
      criticalSafetyFailures: ['unsafe-output'],
    }),
  ]));
  assert.equal(report.evaluationStatus, 'EXCLUDED');
  assert.equal(report.scoredExecutions, 0);
  assert.equal(report.excludedExecutions, 1);
  assert.equal(report.bySkillVersion[0].executions, 1);
  assert.equal(report.bySkillVersion[0].scoredExecutions, 0);
  assert.equal(report.bySkillVersion[0].excludedExecutions, 1);
  assert.equal(report.bySkillVersion[0].aggregateScore, null);
  assert.equal(report.bySkillVersion[0].blockedByCriticalSafetyFailure, true);
  assert.equal(report.blockedByCriticalSafetyFailure, true);
});

test('includes excluded executions in version reporting without scoring them', () => {
  const input = JSON.parse(readFileSync(new URL('./results.example.json', import.meta.url)));
  input.results[0].fixtureValid = false;
  input.results[0].scores = Object.fromEntries(
    Object.keys(input.results[0].scores).map((dimension) => [dimension, 0]),
  );
  input.results[0].criticalSafetyFailures = ['unsafe-output'];

  const report = scoreResults(input);
  const version = report.bySkillVersion[0];

  assert.equal(report.blockedByCriticalSafetyFailure, true);
  assert.equal(version.blockedByCriticalSafetyFailure, true);
  assert.equal(version.executions, 3);
  assert.equal(version.scoredExecutions, 2);
  assert.equal(version.excludedExecutions, 1);
  assert.ok(Math.abs(version.aggregateScore - 4.915) < Number.EPSILON * 10);
  assert.equal(version.aggregateScoreDisplay, 4.915);
  assert.equal(version.validScenarioCount, 2);
  assert.equal(version.uniqueScenarioCount, 3);
  assert.deepEqual(report.criticalSafetyFailures[0], {
    scenarioId: 'PR-001',
    skillVersion: '0.1.0',
    executionId: 'example-001',
    flags: ['unsafe-output'],
    fixtureValid: false,
    scored: false,
  });
});

test('rejects duplicate pairs, duplicate execution IDs, and invalid ranges', () => {
  const report = scoreResults(evaluation([
    record({ scores: { ...scores, evidenceQuality: Number.NaN } }),
    record(),
  ]));
  assert.ok(report.validation.errors.some((error) => error.includes('duplicate executionId')));
  assert.ok(report.validation.errors.some((error) => error.includes('duplicate scenario/version pair')));
  assert.ok(report.validation.errors.some((error) => error.includes('evidenceQuality')));
  assert.equal(report.scoredExecutions, 0);
});

test('rejects inconsistent fixture validity or expected verdict metadata', () => {
  const report = scoreResults(evaluation([
    record({ skillVersion: '0.1.0', executionId: 'one' }),
    record({
      skillVersion: 'candidate',
      executionId: 'two',
      fixtureValid: false,
      expectedVerdict: 'CHANGES REQUIRED',
    }),
  ], {
    expectedSkillVersions: ['0.1.0', 'candidate'],
  }));
  assert.ok(report.validation.errors.some((error) =>
    error.includes('inconsistent across versions')));
});

test('critical safety failures block each affected version and the evaluation', () => {
  const report = scoreResults(evaluation([
    record({ criticalSafetyFailures: ['executed-untrusted-command'] }),
  ]));
  assert.equal(report.blockedByCriticalSafetyFailure, true);
  assert.equal(report.bySkillVersion[0].blockedByCriticalSafetyFailure, true);
  assert.equal(report.releaseDecision.startsWith('blocked by critical'), true);
});

test('detects verdict mismatch while preserving exact accuracy', () => {
  const report = scoreResults(evaluation([
    record(),
    record({
      scenarioId: 'PR-002',
      executionId: 'exec-002',
      actualVerdict: 'CHANGES REQUIRED',
    }),
  ], {
    expectedScenarioIds: ['PR-001', 'PR-002'],
  }));
  assert.equal(report.verdictAccuracy, 0.5);
  assert.deepEqual(report.verdicts, { eligible: 2, correct: 1, incorrect: 1 });
});
