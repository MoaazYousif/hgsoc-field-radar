'use strict';
/* Regression tests for the v2.1.1 Signal Score fix.
   Run: node --test test/scoring.test.js */
const test = require('node:test');
const assert = require('node:assert');
const { _test } = require('../src/server.js');
const { FIXTURES } = require('./fixtures.js');
const score = k => _test.scoreItem(FIXTURES[k]);

test('negated/future mentions earn no points (healthy-controls classifier)', () => {
  const s = score('lgbmHealthyOnly');
  assert.ok(s.score < 55, `expected below Important, got ${s.score}`);
  const byLabel = Object.fromEntries(s.breakdown.map(p => [p.label, p.pts]));
  assert.ok(byLabel['Comparator quality'] <= 3, 'benign not included must not earn comparator points');
  assert.ok(byLabel['Validation strength'] <= 6, 'future prospective validation must not earn validation points');
  assert.strictEqual(_test.evidenceLevel(FIXTURES.lgbmHealthyOnly), 'Retrospective / case-control');
  const flags = _test.redFlags(FIXTURES.lgbmHealthyOnly).map(f => f.id);
  assert.ok(flags.includes('healthy-only') && flags.includes('internal-only'));
});

test('small-n proof-of-concept biosensor drops to Background', () => {
  const s = score('he4Biosensor');
  assert.ok(s.score < 38, `expected Background, got ${s.score}`);
  const flags = _test.redFlags(FIXTURES.he4Biosensor).map(f => f.id);
  assert.ok(flags.includes('small-sample') && flags.includes('perfect-metric'));
});

test('prediction-model systematic review is not primary evidence', () => {
  const s = score('endometriosisReview');
  assert.ok(s.score < 55, `expected below Important, got ${s.score}`);
  assert.deepStrictEqual(_test.translationSignals(FIXTURES.endometriosisReview), []);
});

test('legitimate high scores are preserved', () => {
  assert.ok(score('tuStromaLike').score >= 72, 'Tu-stroma-like STIC+benign paper stays Landmark');
  assert.ok(score('strongExternal').score >= 65, 'externally validated HGSOC work stays high');
  assert.ok(score('phase3Trial').score >= 55, 'phase III trial stays Important');
  assert.deepStrictEqual(_test.translationSignals(FIXTURES.phase3Trial), ['Phase III']);
});

test('reviews/opinions do not inherit Phase III points or badges', () => {
  for (const k of ['adcReview', 'neuralReview', 'adcGyneReview', 'mirvetuximabOpinion', 'endocrineLowGrade']) {
    assert.ok(score(k).score < 55, `${k} should be below Important, got ${score(k).score}`);
    assert.deepStrictEqual(_test.translationSignals(FIXTURES[k]), [], `${k} must have no translation badges`);
    assert.ok(!/Phase III|Randomized/.test(_test.evidenceLevel(FIXTURES[k])),
      `${k} evidence must not be Randomized/Phase III`);
  }
});

test('genuine external validation ranks above narrative reviews', () => {
  assert.ok(score('strongExternal').score > score('adcReview').score);
  assert.ok(score('strongExternal').score > score('neuralReview').score);
});

test('case report, qualitative, preclinical and off-target caps', () => {
  assert.ok(score('caseReport').score <= 44);
  assert.ok(score('qualitativeHrd').score <= 49);
  assert.ok(score('mouseGlycomics').score <= 49);
  assert.ok(score('climateReview').score < 38, 'climate review must be Background');
});

test('badge false positive: negated approval mention earns no badge', () => {
  assert.deepStrictEqual(_test.translationSignals(FIXTURES.plcoScreening), []);
});

test('badge false positive: committee-approved expansion is not drug approval', () => {
  const item = { source: 'clinicaltrials', phase: '', date: FIXTURES.plcoScreening.date,
    title: 'Prostate Lung Colorectal and Ovarian (PLCO) Cancer Screening Trial',
    abstract: 'In 1996 the NCI Executive Committee approved the expansion of the PLCO Trial to collect additional materials. Participants were randomized into screening or usual care arms.' };
  assert.deepStrictEqual(_test.translationSignals(item), []);
  const drug = { source: 'europepmc', date: FIXTURES.plcoScreening.date,
    title: 'FDA approval of a new antibody-drug conjugate in ovarian cancer',
    abstract: 'The FDA granted accelerated approval for the antibody-drug conjugate for the treatment of platinum-resistant ovarian cancer.' };
  assert.ok(_test.translationSignals(drug).includes('Approval mentioned'));
});

test('breakdown shows penalties and caps with reasons', () => {
  const labels = score('lgbmHealthyOnly').breakdown.map(p => p.label).join(' | ');
  assert.ok(/Penalty: healthy controls only/.test(labels));
  assert.ok(/Penalty: internal validation only/.test(labels));
  const he4 = score('he4Biosensor').breakdown.map(p => p.label).join(' | ');
  assert.ok(/very small sample/.test(he4) && /proof-of-concept/.test(he4));
});

test('seed items: Tu-stroma stays Landmark, healthy-only cfRNA drops', () => {
  const byId = Object.fromEntries(_test.SEED_ITEMS.map(s => [s.id, _test.scoreItem(s).score]));
  assert.ok(byId['seed:tu-stroma-2026'] >= 72);
  assert.ok(byId['seed:cfrna-densenet-2026'] < 55);
});
