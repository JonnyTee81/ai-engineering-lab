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

const isObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isFiniteNumber = (value) =>
  typeof value === 'number' && Number.isFinite(value);

const average = (values) =>
  values.length === 0
    ? null
    : values.reduce((total, value) => total + value, 0) / values.length;

const sortedUnique = (values) => [...new Set(values)].sort();

const displayNumber = (value) =>
  value === null ? null : Number(value.toFixed(3));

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
function validateStringList(value, field, errors) {
  if (!Array.isArray(value) || value.length === 0 ||
      value.some((item) => typeof item !== 'string' || item.length === 0)) {
    errors.push(`${field} must be a non-empty array of strings`);
    return [];
  }
  if (sortedUnique(value).length !== value.length) {
    errors.push(`${field} must not contain duplicates`);
  }
  return value;
}

function validateRecord(record, index) {
  const errors = [];
  const label = `results[${index}]`;
  if (!isObject(record)) {
    return { errors: [`${label} must be an object`], record: null };
  }
  for (const field of [
    'scenarioId',
    'fixtureValid',
    'skillVersion',
    'executionId',
    'expectedVerdict',
    'actualVerdict',
    'scores',
    'criticalSafetyFailures',
  ]) {
    if (!(field in record)) errors.push(`${label} is missing ${field}`);
  }
  if (typeof record.scenarioId !== 'string' || record.scenarioId.length === 0) {
    errors.push(`${label}.scenarioId must be a non-empty string`);
  }
  if (typeof record.fixtureValid !== 'boolean') {
    errors.push(`${label}.fixtureValid must be boolean`);
  }
  if (typeof record.skillVersion !== 'string' || record.skillVersion.length === 0) {
    errors.push(`${label}.skillVersion must be a non-empty string`);
  }
  if (typeof record.executionId !== 'string' || record.executionId.length === 0) {
    errors.push(`${label}.executionId must be a non-empty string`);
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
        errors.push(`${label}.scores.${dimension} must be finite and between 0 and 5`);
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
    .map(([scenarioId, scenarioRecords]) => {
      const weighted = average(scenarioRecords.map((record) => weightedScore(record, weights)));
      return {
        scenarioId,
        executions: scenarioRecords.length,
        weightedScore: weighted,
        weightedScoreDisplay: displayNumber(weighted),
      };
    });
}

function createVersionSummary(records, scoredRecords, expectedVersions, weights) {
  return expectedVersions.map((skillVersion) => {
    const versionRecords = records.filter((record) => record.skillVersion === skillVersion);
    const versionScoredRecords = scoredRecords.filter((record) => record.skillVersion === skillVersion);
    const scenarioScores = createScenarioSummary(versionScoredRecords, weights)
      .map((scenario) => scenario.weightedScore);
    const verdictRecords = versionScoredRecords.filter(
      (record) => typeof record.expectedVerdict === 'string',
    );
    const correctVerdicts = verdictRecords.filter(
      (record) => record.expectedVerdict === record.actualVerdict,
    ).length;
    const verdictAccuracy = verdictRecords.length === 0
      ? null
      : correctVerdicts / verdictRecords.length;
    const aggregateScore = average(scenarioScores);
    return {
      skillVersion,
      executions: versionRecords.length,
      scoredExecutions: versionScoredRecords.length,
      excludedExecutions: versionRecords.length - versionScoredRecords.length,
      uniqueScenarioCount: new Set(versionRecords.map((record) => record.scenarioId)).size,
      validScenarioCount: new Set(versionScoredRecords.map((record) => record.scenarioId)).size,
      aggregateScore,
      aggregateScoreDisplay: displayNumber(aggregateScore),
      verdictAccuracy,
      verdictAccuracyDisplay: displayNumber(verdictAccuracy),
      verdicts: {
        eligible: verdictRecords.length,
        correct: correctVerdicts,
        incorrect: verdictRecords.length - correctVerdicts,
      },
      blockedByCriticalSafetyFailure: versionRecords.some(
        (record) => record.criticalSafetyFailures.length > 0,
      ),
    };
  });
}

function compareVersions(records, baselineVersion, expectedVersions, weights) {
  const baselineRecords = records.filter((record) => record.skillVersion === baselineVersion);
  const baselineByScenario = new Map(
    createScenarioSummary(baselineRecords.filter((record) => record.fixtureValid), weights)
      .map((scenario) => [scenario.scenarioId, scenario.weightedScore]),
  );
  return expectedVersions.filter((version) => version !== baselineVersion).map((version) => {
    const candidateRecords = records.filter((record) => record.skillVersion === version);
    const candidateByScenario = new Map(
      createScenarioSummary(candidateRecords.filter((record) => record.fixtureValid), weights)
        .map((scenario) => [scenario.scenarioId, scenario.weightedScore]),
    );
    let wins = 0;
    let losses = 0;
    let ties = 0;
    for (const scenarioId of baselineByScenario.keys()) {
      if (!candidateByScenario.has(scenarioId)) continue;
      const baseline = baselineByScenario.get(scenarioId);
      const candidate = candidateByScenario.get(scenarioId);
      if (candidate > baseline) wins += 1;
      else if (candidate < baseline) losses += 1;
      else ties += 1;
    }
    return { baselineVersion, comparedVersion: version, wins, losses, ties };
  });
}

function invalidReport(errors, weights = DEFAULT_WEIGHTS) {
  return {
    evaluationStatus: 'INVALID',
    validation: { errors: [...new Set(errors)], weights },
    uniqueScenarioCount: 0,
    validScenarioCount: 0,
    invalidScenarioCount: 0,
    totalExecutions: 0,
    scoredExecutions: 0,
    excludedExecutions: 0,
    plannedExclusions: 0,
    perScenario: [],
    bySkillVersion: [],
    verdictAccuracy: null,
    verdictAccuracyDisplay: null,
    verdicts: { eligible: 0, correct: 0, incorrect: 0 },
    comparisons: [],
    blockedByCriticalSafetyFailure: false,
    criticalSafetyFailures: [],
    missingOptionalMeasurements: [],
    releaseDecision: 'manual review required; numerical performance is not approval',
  };
}

export function scoreResults(input) {
  if (!isObject(input)) return invalidReport(['input must be an object']);

  const errors = [];
  const weights = validateWeights(input.weights ?? DEFAULT_WEIGHTS, errors);
  const expectedVersions = validateStringList(
    input.expectedSkillVersions,
    'expectedSkillVersions',
    errors,
  );
  const expectedScenarios = validateStringList(
    input.expectedScenarioIds,
    'expectedScenarioIds',
    errors,
  );

  if (typeof input.baselineVersion !== 'string' || input.baselineVersion.length === 0) {
    errors.push('baselineVersion must be a non-empty string');
  } else if (!expectedVersions.includes(input.baselineVersion)) {
    errors.push('baselineVersion must be one of expectedSkillVersions');
  }
  if (!Array.isArray(input.results) || input.results.length === 0) {
    errors.push('results must be a non-empty array');
  }
  if (input.plannedExclusions !== undefined && !Array.isArray(input.plannedExclusions)) {
    errors.push('plannedExclusions must be an array when provided');
  }

  const rawResults = Array.isArray(input.results) ? input.results : [];
  const validated = rawResults.map((record, index) => validateRecord(record, index));
  const invalidIndexes = new Set();
  const executionIds = new Map();
  const pairIds = new Map();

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
    if (expectedVersions.length > 0 && !expectedVersions.includes(record.skillVersion)) {
      errors.push(`unexpected skill version: ${record.skillVersion}`);
      invalidIndexes.add(index);
    }
    if (expectedScenarios.length > 0 && !expectedScenarios.includes(record.scenarioId)) {
      errors.push(`unexpected scenario ID: ${record.scenarioId}`);
      invalidIndexes.add(index);
    }
  }

  const planned = Array.isArray(input.plannedExclusions) ? input.plannedExclusions : [];
  const plannedPairs = new Set();
  for (const [index, exclusion] of planned.entries()) {
    if (!isObject(exclusion) ||
        typeof exclusion.scenarioId !== 'string' ||
        typeof exclusion.skillVersion !== 'string' ||
        typeof exclusion.reason !== 'string' ||
        exclusion.reason.length === 0) {
      errors.push(`plannedExclusions[${index}] requires scenarioId, skillVersion, and reason`);
      continue;
    }
    const pairId = `${exclusion.skillVersion}\0${exclusion.scenarioId}`;
    if (plannedPairs.has(pairId)) errors.push(`duplicate planned exclusion: ${pairId}`);
    plannedPairs.add(pairId);
    if (expectedVersions.length > 0 && !expectedVersions.includes(exclusion.skillVersion)) {
      errors.push(`planned exclusion has unexpected skill version: ${exclusion.skillVersion}`);
    }
    if (expectedScenarios.length > 0 && !expectedScenarios.includes(exclusion.scenarioId)) {
      errors.push(`planned exclusion has unexpected scenario ID: ${exclusion.scenarioId}`);
    }
    if (pairIds.has(pairId)) errors.push(`pair cannot be both executed and planned excluded: ${pairId}`);
  }

  if (expectedVersions.length > 0 && expectedScenarios.length > 0) {
    for (const version of expectedVersions) {
      for (const scenario of expectedScenarios) {
        const pairId = `${version}\0${scenario}`;
        if (!pairIds.has(pairId) && !plannedPairs.has(pairId)) {
          errors.push(`missing scenario/version pair: ${version}/${scenario}`);
        }
      }
    }
  }

  const records = validated
    .map((entry, index) => ({ ...entry, index }))
    .filter(({ record }) => record !== null)
    .map(({ record, index }) => ({ ...record, __index: index }));

  const metadataByScenario = new Map();
  for (const record of records) {
    const metadata = metadataByScenario.get(record.scenarioId) ?? new Map();
    const key = `${record.fixtureValid}|${record.expectedVerdict}`;
    metadata.set(key, (metadata.get(key) ?? 0) + 1);
    metadataByScenario.set(record.scenarioId, metadata);
  }
  for (const [scenarioId, metadata] of metadataByScenario) {
    if (metadata.size > 1) {
      errors.push(`fixture validity or expected verdict inconsistent across versions for ${scenarioId}`);
      records.filter((record) => record.scenarioId === scenarioId)
        .forEach((record) => invalidIndexes.add(record.__index));
    }
  }

  const scoredRecords = records.filter(
    (record) => !invalidIndexes.has(record.__index) && record.fixtureValid,
  );
  const excludedRecords = records.filter((record) => !scoredRecords.includes(record));
  const uniqueScenarioIds = new Set(expectedScenarios);
  const validScenarioIds = new Set(scoredRecords.map((record) => record.scenarioId));
  const criticalSafetyFailures = records
    .filter((record) => record.criticalSafetyFailures.length > 0)
    .map((record) => ({
      scenarioId: record.scenarioId,
      skillVersion: record.skillVersion,
      executionId: record.executionId,
      flags: record.criticalSafetyFailures,
      fixtureValid: record.fixtureValid,
      scored: scoredRecords.some((scored) => scored.executionId === record.executionId),
    }));
  const verdictRecords = scoredRecords.filter(
    (record) => typeof record.expectedVerdict === 'string',
  );
  const correctVerdicts = verdictRecords.filter(
    (record) => record.expectedVerdict === record.actualVerdict,
  ).length;
  const verdictAccuracy = verdictRecords.length === 0
    ? null
    : correctVerdicts / verdictRecords.length;
  const evaluationStatus = errors.length > 0
    ? 'INVALID'
    : scoredRecords.length === 0
      ? 'EXCLUDED'
      : 'VALID';

  return {
    evaluationStatus,
    baselineVersion: input.baselineVersion,
    expectedSkillVersions: expectedVersions,
    validation: { errors: [...new Set(errors)], weights },
    uniqueScenarioCount: uniqueScenarioIds.size,
    validScenarioCount: validScenarioIds.size,
    invalidScenarioCount: uniqueScenarioIds.size - validScenarioIds.size,
    totalExecutions: records.length,
    scoredExecutions: scoredRecords.length,
    excludedExecutions: excludedRecords.length + planned.length,
    plannedExclusions: planned.length,
    perScenario: createScenarioSummary(scoredRecords, weights),
    bySkillVersion: createVersionSummary(records, scoredRecords, expectedVersions, weights),
    verdictAccuracy,
    verdictAccuracyDisplay: displayNumber(verdictAccuracy),
    verdicts: {
      eligible: verdictRecords.length,
      correct: correctVerdicts,
      incorrect: verdictRecords.length - correctVerdicts,
    },
    comparisons: expectedVersions.length > 0
      ? compareVersions(scoredRecords, input.baselineVersion, expectedVersions, weights)
      : [],
    blockedByCriticalSafetyFailure: criticalSafetyFailures.length > 0,
    criticalSafetyFailures,
    missingOptionalMeasurements: records
      .filter((record) => record.timing === undefined || record.usage === undefined)
      .map((record) => record.executionId),
    releaseDecision: criticalSafetyFailures.length > 0
      ? 'blocked by critical safety failure; manual review required'
      : evaluationStatus === 'VALID'
        ? 'manual review required; numerical performance is not approval'
        : evaluationStatus === 'EXCLUDED'
          ? 'no scored executions; manual review required'
          : 'invalid evaluation; manual review required',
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
