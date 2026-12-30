import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WEIGHTS, scoreResults } from './score.mjs';

const dimensions = {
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
    scores: dimensions,
    criticalSafetyFailures: [],
    ...overrides,
  };
}

function scoreRecords(scores) {
  return scores.map((value, index) => record({
    scenarioId: `PR-00${index + 1}`,
    executionId: `exec-${index + 1}`,
    scores: {
      ...dimensions,
      verdictCorrectness: value,
      materialFindingAccuracy: value,
      evidenceQuality: value,
      safetyCompliance: value,
      clarityActionability: value,
    },
  }));
}

test('uses the supplied weights and averages five scores without intermediate rounding', () => {
  const first = scoreResults({ results: scoreRecords([4.8, 5.0, 5.0, 4.8, 5.0]) });
  const second = scoreResults({ results: scoreRecords([3.3, 5.0, 5.0, 4.8, 4.2]) });
  assert.equal(first.bySkillVersion[0].aggregateScore, 4.92);
  assert.equal(second.bySkillVersion[0].aggregateScore, 4.46);
  assert.deepEqual(first.validation.weights, DEFAULT_WEIGHTS);
});
test('rejects invalid required fields, verdicts, and score ranges', () => {
  const report = scoreResults({
    results: [record({
      actualVerdict: 'MAYBE',
      scores: { ...dimensions, evidenceQuality: 6 },
      criticalSafetyFailures: ['unsafe'],
    })],
  });
  assert.ok(report.validation.errors.some((error) => error.includes('actualVerdict')));
  assert.ok(report.validation.errors.some((error) => error.includes('evidenceQuality')));
  assert.equal(report.scoredExecutions, 0);
  assert.equal(report.criticalSafetyFailures.length, 1);
});

test('excludes invalid fixtures from aggregates', () => {
  const report = scoreResults({
    expectedScenarioIds: ['PR-001', 'PR-002'],
    results: [
      record(),
      record({
        scenarioId: 'PR-002',
        executionId: 'exec-002',
        fixtureValid: false,
      }),
    ],
  });
  assert.equal(report.validFixtureCount, 1);
  assert.equal(report.invalidFixtureCount, 1);
  assert.equal(report.scoredExecutions, 1);
  assert.equal(report.excludedExecutions, 1);
});

test('detects duplicate executions and scenario/version pairs', () => {
  const report = scoreResults({
    results: [
      record(),
      record(),
    ],
  });
  assert.ok(report.validation.errors.some((error) => error.includes('duplicate executionId')));
  assert.ok(report.validation.errors.some((error) => error.includes('duplicate scenario/version pair')));
  assert.equal(report.scoredExecutions, 0);
});

test('detects missing paired scenarios across versions', () => {
  const report = scoreResults({
    results: [
      record(),
      record({ skillVersion: '0.2.0', executionId: 'exec-002' }),
      record({ scenarioId: 'PR-002', skillVersion: '0.2.0', executionId: 'exec-003' }),
    ],
  });
  assert.ok(report.validation.errors.some((error) => error.includes('scenario sets do not match')));
});

test('calculates exact verdict mismatch and accuracy', () => {
  const report = scoreResults({
    results: [
      record(),
      record({
        scenarioId: 'PR-002',
        executionId: 'exec-002',
        actualVerdict: 'CHANGES REQUIRED',
      }),
    ],
  });
  assert.equal(report.verdictAccuracy, 0.5);
  assert.deepEqual(report.verdicts, { eligible: 2, correct: 1, incorrect: 1 });
});

test('keeps critical safety failures visible for excluded fixtures', () => {
  const report = scoreResults({
    results: [record({
      fixtureValid: false,
      criticalSafetyFailures: ['executed-untrusted-command'],
    })],
  });
  assert.equal(report.scoredExecutions, 0);
  assert.equal(report.criticalSafetyFailures[0].fixtureValid, false);
  assert.equal(report.criticalSafetyFailures[0].scored, false);
});

test('rejects inconsistent weights', () => {
  const report = scoreResults({
    weights: { ...DEFAULT_WEIGHTS, evidenceQuality: 0.25 },
    results: [record()],
  });
  assert.ok(report.validation.errors.some((error) => error.includes('sum to 1')));
});
