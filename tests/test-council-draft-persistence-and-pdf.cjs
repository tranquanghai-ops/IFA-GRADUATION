const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('=== COUNCIL DRAFT PERSISTENCE, CHAIR/SECRETARY VISIBILITY & PDF EXPORT ===', async (t) => {
  const scoringCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'grading', 'rubrics-scoring.js'), 'utf8');
  const defenseCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'grading', 'defense-scores.js'), 'utf8');
  const workspaceCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'grading', 'rubrics-workspace.js'), 'utf8');
  const rulesCode = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');

  await t.test('1. Draft scores auto-persist silently to localStorage and Firestore reviewDecisions', () => {
    assert.ok(scoringCode.includes('window.scheduleCouncilDraftAutoSave = function(sid)'));
    assert.ok(scoringCode.includes('async function persistCouncilDraftToFirestore(sid)'));
    assert.ok(scoringCode.includes('hydrateCouncilDraftFromStorage('));
    assert.ok(scoringCode.includes('clearCouncilDraftFromStorage('));
    assert.ok(scoringCode.includes("status: 'draft'"));
    assert.ok(!scoringCode.includes('id="cws-draft-sync-status"'), 'Must not render noisy draft sync indicator badge');
    assert.ok(defenseCode.includes('window.scheduleCouncilDraftAutoSave?.(sid)'));
  });

  await t.test('2. Chair sees "Có điểm nháp" in progress and live table during scoring', () => {
    assert.ok(scoringCode.includes('● Có điểm nháp'));
    assert.ok(defenseCode.includes('● Có điểm nháp'));
    assert.ok(workspaceCode.includes("where('activityId', '==', activityId), where('councilId', '==', councilId)"));
    assert.ok(rulesCode.includes('isCouncilMember(resource.data.activityId, resource.data.councilId, email())'));
  });

  await t.test('3. Chair sees scores live and Secretary sees scores after council ends without calibration rights', () => {
    assert.ok(scoringCode.includes('const isChairAdminOrEndedSecretary = Boolean(auth?.isAdmin || auth?.isChair || (isCouncilEnded && auth?.isSecretary));'));
    assert.ok(scoringCode.includes('auth.isAdmin || auth.isChair || isOwnScore || (isCouncilEnded && auth.isSecretary)'));
    assert.ok(defenseCode.includes('if (!isAdmin && !isChair && !(isSecretary && isEndedOrFinalized))'));
    assert.ok(defenseCode.includes('const canCalibrate = Boolean(isAdmin || isChair);'));
  });

  await t.test('4. Chair, Secretary (when ended), Admin and Council Cards have Excel export button and list/score mode', () => {
    const councilsCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'grading', 'councils-workspace.js'), 'utf8');
    assert.ok(defenseCode.includes('const showExcelExportBtn = Boolean(isAdmin || (isEndedOrFinalized && (isChair || isSecretary)));'));
    assert.ok(defenseCode.includes('onclick="exportCouncilScoresExcel()"'));
    assert.ok(defenseCode.includes('window.exportCouncilScoresExcel = function('));
    assert.ok(defenseCode.includes('DANH SÁCH SINH VIÊN BÁO CÁO HỘI ĐỒNG'));
    assert.ok(defenseCode.includes('BẢNG TỔNG HỢP ĐIỂM ĐÁNH GIÁ HỘI ĐỒNG'));
    assert.ok(councilsCode.includes('exportCouncilCardExcel('));
    assert.ok(workspaceCode.includes('async function loadCouncilScores(roundId, activityId, councilId) {\n  state.councilScores = state.councilScores || {};') || workspaceCode.includes('async function loadCouncilScores(roundId, activityId, councilId) {\r\n  state.councilScores = state.councilScores || {};'));
  });

  await t.test('5. Grading card supports Absent (V) and final grade resolves to V', () => {
    const prelimCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'grading', 'preliminary-dashboard.js'), 'utf8');
    assert.ok(scoringCode.includes("onSelectLetterScore('V')"));
    assert.ok(scoringCode.includes('Vắng mặt (Không trình bày)'));
    assert.ok(scoringCode.includes("isAbsent: true"));
    assert.ok(defenseCode.includes("letterGrade = 'V';"));
    assert.ok(defenseCode.includes("formattedScore = 'V';"));
    assert.ok(defenseCode.includes("official.isAbsent"));
    assert.ok(prelimCode.includes("'V'"));
  });
});
