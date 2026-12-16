const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('=== WITHDRAW DOES NOT CONSUME ATTEMPT OR POLLUTE HISTORY ===', async (t) => {
  const fnIndex = fs.readFileSync(path.join(__dirname, '..', 'functions', 'index.js'), 'utf8');
  const rulesNamingCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'drive', 'drive-rules-naming.js'), 'utf8');

  await t.test('1. Backend submitActivityHandler numbers attempts from active (non-withdrawn) attempts only', () => {
    assert.ok(fnIndex.includes("const activeAttempts = existingAttempts.filter(a => a && a.status !== 'withdrawn');"));
    assert.ok(fnIndex.includes('const attemptNum = activeAttempts.length + 1;'));
    assert.ok(fnIndex.includes('const newAttempts = [...activeAttempts, submissionMetadata];'));
  });

  await t.test('2. Backend withdraw removes withdrawn entry from attempts[] and clears currentSubmission', () => {
    assert.ok(fnIndex.includes('currentSubmission: null,'));
    assert.ok(fnIndex.includes("att && att.status !== 'withdrawn' && !(att.receiptId === withdrawnSubmission.receiptId"));
  });

  await t.test('3. Frontend evaluateSubmissionRules hides withdrawn entries and re-numbers active attempts 1..N', () => {
    assert.ok(rulesNamingCode.includes(".filter(att => att && att.status !== 'withdrawn')"));
    assert.ok(rulesNamingCode.includes('.map((att, i) => ({ ...normalizeAttempt(att, i), attempt: i + 1 }))'));
    assert.ok(rulesNamingCode.includes("const currentSub = (rawCurrent && rawCurrent.status !== 'withdrawn')"));
  });
});
