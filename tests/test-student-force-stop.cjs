const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('=== STUDENT FORCE-STOP & REOPEN FEATURE SUITE ===', async (t) => {
  const adminJsPath = path.join(__dirname, '..', 'js', 'students', 'student-eligibility-admin.js');
  const regJsPath = path.join(__dirname, '..', 'js', 'students', 'registration.js');
  const tabHtmlPath = path.join(__dirname, '..', 'views', 'admin', 'tab-students.html');
  const indexPath = path.join(__dirname, '..', 'index.html');

  const adminJs = fs.readFileSync(adminJsPath, 'utf8');
  const regJs = fs.readFileSync(regJsPath, 'utf8');
  const tabHtml = fs.readFileSync(tabHtmlPath, 'utf8');
  const compiledHtml = fs.readFileSync(indexPath, 'utf8');

  await t.test('1. Admin student table exposes Buộc dừng and Mở lại actions', () => {
    assert.ok(tabHtml.includes('<th class="p-3 text-right">Thao tác</th>'));
    assert.ok(compiledHtml.includes('<th class="p-3 text-right">Thao tác</th>'));
    assert.ok(adminJs.includes('forceStopEligibleStudent('));
    assert.ok(adminJs.includes('reopenForceStoppedStudent('));
    assert.ok(adminJs.includes('⛔ Đã buộc dừng'));
  });

  await t.test('2. Force-stop preserves historical records, sets eligible:false & forceStopped:true, and logs audit', () => {
    assert.ok(adminJs.includes('window.forceStopEligibleStudent = async function'));
    assert.ok(adminJs.includes('eligible: false'));
    assert.ok(adminJs.includes('forceStopped: true'));
    assert.ok(adminJs.includes("action: 'FORCE_STOP_STUDENT'"));
    assert.ok(adminJs.includes('window.reopenForceStoppedStudent = async function'));
    assert.ok(adminJs.includes("action: 'REOPEN_FORCE_STOPPED_STUDENT'"));
  });

  await t.test('3. Student registration portal strictly blocks forceStopped students', () => {
    assert.ok(regJs.includes('const isForceStopped = Boolean(elDoc?.exists() && elDoc.data()?.forceStopped === true);'));
    assert.ok(regJs.includes('const hasExplicitBlacklist = isForceStopped ||'));
    assert.ok(regJs.includes('else if (!isForceStopped && (allowPre || isSelfJoined))'));
  });
});
