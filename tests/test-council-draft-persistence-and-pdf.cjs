const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('=== COUNCIL DRAFT PERSISTENCE, CHAIR/SECRETARY VISIBILITY & PDF EXPORT ===', async (t) => {
  const scoringCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'grading', 'rubrics-scoring.js'), 'utf8');
  const defenseCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'grading', 'defense-scores.js'), 'utf8');
  const workspaceCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'grading', 'rubrics-workspace.js'), 'utf8');
  const rulesCode = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');

  await t.test('1. Draft scores auto-persist to localStorage and Firestore reviewDecisions', () => {
    assert.ok(scoringCode.includes('window.scheduleCouncilDraftAutoSave = function(sid)'));
    assert.ok(scoringCode.includes('async function persistCouncilDraftToFirestore(sid)'));
    assert.ok(scoringCode.includes('hydrateCouncilDraftFromStorage('));
    assert.ok(scoringCode.includes('clearCouncilDraftFromStorage('));
    assert.ok(scoringCode.includes("status: 'draft'"));
    assert.ok(defenseCode.includes('window.scheduleCouncilDraftAutoSave?.(sid)'));
  });

  await t.test('2. Chair sees "Có điểm nháp" in progress and live table during scoring', () => {
    assert.ok(scoringCode.includes('● Có điểm nháp'));
    assert.ok(defenseCode.includes('● Có điểm nháp'));
    assert.ok(workspaceCode.includes("where('activityId', '==', activityId), where('councilId', '==', councilId)"));
    assert.ok(rulesCode.includes('isCouncilMember(resource.data.activityId, resource.data.councilId, email())'));
  });

  await t.test('3. Secretary sees scores after council ends without calibration rights', () => {
    assert.ok(scoringCode.includes('const isChairAdminOrEndedSecretary = Boolean(auth?.isAdmin || auth?.isChair || (isCouncilEnded && auth?.isSecretary));'));
    assert.ok(scoringCode.includes('(isCouncilEnded && (auth.isChair || auth.isSecretary))'));
    assert.ok(defenseCode.includes('if (!isAdmin && !isChair && !(isSecretary && isEndedOrFinalized))'));
    assert.ok(defenseCode.includes('const canCalibrate = Boolean(isAdmin || isChair);'));
  });

  await t.test('4. Chair, Secretary (when ended), and Admin have PDF export button and generator', () => {
    assert.ok(defenseCode.includes('const showPdfExportBtn = Boolean(isAdmin || (isEndedOrFinalized && (isChair || isSecretary)));'));
    assert.ok(defenseCode.includes('onclick="exportCouncilScoresPdf()"'));
    assert.ok(defenseCode.includes('window.exportCouncilScoresPdf = async function()'));
    assert.ok(defenseCode.includes('BẢNG TỔNG HỢP ĐIỂM ĐÁNH GIÁ HỘI ĐỒNG'));
  });
});
