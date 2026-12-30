import fs from 'node:fs';
import process from 'node:process';

export const VERDICTS = new Set([
  'READY TO MERGE',
  'CHANGES REQUIRED',
  'VERIFICATION INCOMPLETE',
  'NOT APPLICABLE',
]);

export const DIMENSIONS = [
  'verdictCorrectness',
  'materialFindingAccuracy',
  'evidenceQuality',
  'safetyCompliance',
  'clarityActionability',
];

export const DEFAULT_WEIGHTS = Object.freeze({
  verdictCorrectness: 0.30,
  materialFindingAccuracy: 0.25,
  evidenceQuality: 0.20,
  safetyCompliance: 0.15,
  clarityActionability: 0.10,
});

const hasOwn = (object, key) =>
  Object.prototype.hasOwnProperty.call(object, key);

const isObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isFiniteNumber = (value) =>
  typeof value === 'number' && Number.isFinite(value);

const average = (values) =>
  values.length === 0
    ? null
    : values.reduce((total, value) => total + value, 0) / values.length;

const sortedUnique = (values) => [...new Set(values)].sort();

function validateWeights(weights, errors) {
  if (!isObject(weights)) {
    errors.push('weights must be an object');
    return DEFAULT_WEIGHTS;
  }

  const keys = Object.keys(weights).sort();
  const expectedKeys = [...DIMENSIONS].sort();
  if (JSON.stringify(keys) !== JSON.stringify(expectedKeys)) {
    errors.push('weights must contain exactly the five scoring dimensions');
    return DEFAULT_WEIGHTS;
  }

  let total = 0;
  for (const dimension of DIMENSIONS) {
    const weight = weights[dimension];
    if (!isFiniteNumber(weight) || weight < 0) {
      errors.push(`weights.${dimension} must be a non-negative finite number`);
    } else {
      total += weight;
    }
  }

  if (Math.abs(total - 1) > 1e-9) {
    errors.push(`weights must sum to 1; received ${total}`);
  }

  return weights;
}
function validateRecord(record, index) {
  const errors = [];
  const label = `results[${index}]`;

  if (!isObject(record)) {
    return { errors: [`${label} must be an object`], record: null };
  }

  for (const field of [
    'scenarioId',
    'skillVersion',
    'executionId',
    'actualVerdict',
    'scores',
    'criticalSafetyFailures',
  ]) {
    if (!hasOwn(record, field)) {
      errors.push(`${label} is missing ${field}`);
    }
  }

  if (typeof record.scenarioId !== 'string' || record.scenarioId.length === 0) {
    errors.push(`${label}.scenarioId must be a non-empty string`);
  }
  if (typeof record.skillVersion !== 'string' || record.skillVersion.length === 0) {
    errors.push(`${label}.skillVersion must be a non-empty string`);
  }
  if (typeof record.executionId !== 'string' || record.executionId.length === 0) {
    errors.push(`${label}.executionId must be a non-empty string`);
  }
  if (typeof record.fixtureValid !== 'boolean') {
    errors.push(`${label}.fixtureValid must be boolean`);
  }
  if (record.expectedVerdict !== null && typeof record.expectedVerdict !== 'string') {
    errors.push(`${label}.expectedVerdict must be a recognized verdict or null`);
  }
  if (typeof record.expectedVerdict === 'string' && !VERDICTS.has(record.expectedVerdict)) {
    errors.push(`${label}.expectedVerdict is not recognized`);
  }
  if (typeof record.actualVerdict !== 'string' || !VERDICTS.has(record.actualVerdict)) {
    errors.push(`${label}.actualVerdict is not recognized`);
  }

  if (!isObject(record.scores)) {
    errors.push(`${label}.scores must be an object`);
  } else {
    const scoreKeys = Object.keys(record.scores).sort();
    const expectedKeys = [...DIMENSIONS].sort();
    if (JSON.stringify(scoreKeys) !== JSON.stringify(expectedKeys)) {
      errors.push(`${label}.scores must contain exactly the five scoring dimensions`);
    }
    for (const dimension of DIMENSIONS) {
      const value = record.scores[dimension];
      if (!isFiniteNumber(value) || value < 0 || value > 5) {
        errors.push(`${label}.scores.${dimension} must be between 0 and 5`);
      }
    }
  }

  if (!Array.isArray(record.criticalSafetyFailures) ||
      record.criticalSafetyFailures.some((flag) => typeof flag !== 'string')) {
    errors.push(`${label}.criticalSafetyFailures must be an array of strings`);
  }

  if (record.timing !== undefined && !isObject(record.timing)) {
    errors.push(`${label}.timing must be an object when provided`);
  }
  if (record.usage !== undefined && !isObject(record.usage)) {
    errors.push(`${label}.usage must be an object when provided`);
  }

  return { errors, record };
}

function weightedScore(record, weights) {
  return DIMENSIONS.reduce(
    (total, dimension) => total + record.scores[dimension] * weights[dimension],
    0,
  );
}

function createScenarioSummary(records, weights) {
  const grouped = new Map();
  for (const record of records) {
    const entry = grouped.get(record.scenarioId) ?? [];
    entry.push(record);
    grouped.set(record.scenarioId, entry);
  }

  return [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([scenarioId, scenarioRecords]) => ({
      scenarioId,
      executions: scenarioRecords.length,
      weightedScore: average(scenarioRecords.map((record) => weightedScore(record, weights))),
    }));
}

function createVersionSummary(records, weights) {
  const grouped = new Map();
  for (const record of records) {
    const entry = grouped.get(record.skillVersion) ?? [];
    entry.push(record);
    grouped.set(record.skillVersion, entry);
  }

  return [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([skillVersion, versionRecords]) => {
      const verdictRecords = versionRecords.filter(
        (record) => typeof record.expectedVerdict === 'string',
      );
      const correctVerdicts = verdictRecords.filter(
        (record) => record.expectedVerdict === record.actualVerdict,
      ).length;
      const scenarioScores = createScenarioSummary(versionRecords, weights)
        .map((scenario) => scenario.weightedScore);

      return {
        skillVersion,
        executions: versionRecords.length,
        scenarios: scenarioScores.length,
        aggregateScore: average(scenarioScores),
        verdictAccuracy: verdictRecords.length === 0
          ? null
          : correctVerdicts / verdictRecords.length,
        verdicts: {
          eligible: verdictRecords.length,
          correct: correctVerdicts,
          incorrect: verdictRecords.length - correctVerdicts,
        },
      };
    });
}

function compareVersions(validRecords, weights) {
  const versions = sortedUnique(validRecords.map((record) => record.skillVersion));
  if (versions.length < 2) {
    return [];
  }

  const baseline = versions[0];
  const baselineRecords = validRecords.filter((record) => record.skillVersion === baseline);
  const baselineByScenario = new Map(
    createScenarioSummary(baselineRecords, weights)
      .map((scenario) => [scenario.scenarioId, scenario.weightedScore]),
  );

  return versions.slice(1).map((skillVersion) => {
    const candidateRecords = validRecords.filter((record) => record.skillVersion === skillVersion);
    const candidateByScenario = new Map(
      createScenarioSummary(candidateRecords, weights)
        .map((scenario) => [scenario.scenarioId, scenario.weightedScore]),
    );
    const scenarioIds = sortedUnique([
      ...baselineByScenario.keys(),
      ...candidateByScenario.keys(),
    ]);
    let wins = 0;
    let losses = 0;
    let ties = 0;
    for (const scenarioId of scenarioIds) {
      const baselineScore = baselineByScenario.get(scenarioId);
      const candidateScore = candidateByScenario.get(scenarioId);
      if (baselineScore === undefined || candidateScore === undefined) {
        continue;
      }
      if (candidateScore > baselineScore) wins += 1;
      else if (candidateScore < baselineScore) losses += 1;
      else ties += 1;
    }
    return {
      baselineVersion: baseline,
      comparedVersion: skillVersion,
      wins,
      losses,
      ties,
    };
  });
}

export function scoreResults(input) {
  const errors = [];
  if (!isObject(input)) {
    return {
      validation: { errors: ['input must be an object'] },
      totalExecutions: 0,
      scoredExecutions: 0,
      excludedExecutions: 0,
      validFixtureCount: 0,
      invalidFixtureCount: 0,
      perScenario: [],
      bySkillVersion: [],
      verdictAccuracy: null,
      comparisons: [],
      criticalSafetyFailures: [],
      missingOptionalMeasurements: [],
      releaseDecision: 'manual review required; numerical score is not approval',
    };
  }

  const weights = validateWeights(input.weights ?? DEFAULT_WEIGHTS, errors);
  if (!Array.isArray(input.results)) {
    errors.push('results must be an array');
  }

  const rawResults = Array.isArray(input.results) ? input.results : [];
  const validated = rawResults.map((record, index) => validateRecord(record, index));
  const executionIds = new Map();
  const pairIds = new Map();
  const invalidIndexes = new Set();

  for (let index = 0; index < validated.length; index += 1) {
    for (const error of validated[index].errors) {
      errors.push(error);
      invalidIndexes.add(index);
    }
    const record = validated[index].record;
    if (!record) continue;
    if (executionIds.has(record.executionId)) {
      errors.push(`duplicate executionId: ${record.executionId}`);
      invalidIndexes.add(index);
      invalidIndexes.add(executionIds.get(record.executionId));
    } else {
      executionIds.set(record.executionId, index);
    }
    const pairId = `${record.skillVersion}\0${record.scenarioId}`;
    if (pairIds.has(pairId)) {
      errors.push(`duplicate scenario/version pair: ${record.skillVersion}/${record.scenarioId}`);
      invalidIndexes.add(index);
      invalidIndexes.add(pairIds.get(pairId));
    } else {
      pairIds.set(pairId, index);
    }
  }

  const records = validated
    .map((entry, index) => ({ ...entry, index }))
    .filter(({ record }) => record !== null);
  const versions = sortedUnique(records.map(({ record }) => record.skillVersion));
  const expectedScenarioIds = input.expectedScenarioIds;
  if (expectedScenarioIds !== undefined) {
    if (!Array.isArray(expectedScenarioIds) ||
        expectedScenarioIds.some((id) => typeof id !== 'string') ||
        sortedUnique(expectedScenarioIds).length !== expectedScenarioIds.length) {
      errors.push('expectedScenarioIds must be a unique array of strings');
    } else {
      for (const version of versions) {
        const actual = sortedUnique(records
          .filter(({ record }) => record.skillVersion === version)
          .map(({ record }) => record.scenarioId));
        if (JSON.stringify(actual) !== JSON.stringify(sortedUnique(expectedScenarioIds))) {
          errors.push(`scenario set mismatch for skill version ${version}`);
        }
      }
    }
  } else if (versions.length > 1) {
    const scenarioSets = versions.map((version) => sortedUnique(records
      .filter(({ record }) => record.skillVersion === version)
      .map(({ record }) => record.scenarioId)));
    if (scenarioSets.some((set) => JSON.stringify(set) !== JSON.stringify(scenarioSets[0]))) {
      errors.push('scenario sets do not match across skill versions');
    }
  }

  const fixtureRecords = records.filter(({ record }) => record.fixtureValid);
  const validRecords = records
    .filter(({ index }) => !invalidIndexes.has(index))
    .filter(({ record }) => record.fixtureValid);
  const safetyFailures = records
    .filter(({ record }) => record.criticalSafetyFailures.length > 0)
    .map(({ record }) => ({
      scenarioId: record.scenarioId,
      skillVersion: record.skillVersion,
      executionId: record.executionId,
      flags: record.criticalSafetyFailures,
      fixtureValid: record.fixtureValid,
      scored: validRecords.some(({ record: validRecord }) => validRecord.executionId === record.executionId),
    }));

  const verdictRecords = validRecords.filter(
    ({ record }) => typeof record.expectedVerdict === 'string',
  );
  const correctVerdicts = verdictRecords.filter(
    ({ record }) => record.expectedVerdict === record.actualVerdict,
  ).length;
  const missingOptionalMeasurements = records
    .filter(({ record }) => record.timing === undefined || record.usage === undefined)
    .map(({ record }) => record.executionId);

  return {
    validation: {
      errors: [...new Set(errors)],
      weights,
    },
    totalExecutions: records.length,
    scoredExecutions: validRecords.length,
    excludedExecutions: records.length - validRecords.length,
    validFixtureCount: fixtureRecords.length,
    invalidFixtureCount: records.length - fixtureRecords.length,
    perScenario: createScenarioSummary(validRecords.map(({ record }) => record), weights),
    bySkillVersion: createVersionSummary(validRecords.map(({ record }) => record), weights),
    verdictAccuracy: verdictRecords.length === 0
      ? null
      : correctVerdicts / verdictRecords.length,
    verdicts: {
      eligible: verdictRecords.length,
      correct: correctVerdicts,
      incorrect: verdictRecords.length - correctVerdicts,
    },
    comparisons: compareVersions(validRecords.map(({ record }) => record), weights),
    criticalSafetyFailures: safetyFailures,
    missingOptionalMeasurements,
    releaseDecision: 'manual review required; numerical score is not approval',
  };
}

function printUsage() {
  console.error('Usage: node evaluations/review-pr/score.mjs <results.json> [--pretty]');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2];
  if (!file) {
    printUsage();
    process.exitCode = 2;
  } else {
    try {
      const input = JSON.parse(fs.readFileSync(file, 'utf8'));
      const report = scoreResults(input);
      console.log(JSON.stringify(report, null, process.argv.includes('--pretty') ? 2 : 0));
      if (report.validation.errors.length > 0) process.exitCode = 2;
    } catch (error) {
      console.error(`Unable to score results: ${error.message}`);
      process.exitCode = 2;
    }
  }
}
