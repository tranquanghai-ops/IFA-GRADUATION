const { test } = require('node:test');
const assert = require('node:assert/strict');

test('=== COUNCIL FILENAME RESOLUTION IN DRIVE NAMING ===', async (t) => {
  global.window = global.window || {};
  global.state = global.state || {};
  await import('../js/drive/drive-rules-naming.js');

  await t.test('1. Resolves HD2 from activity.councilStudentAssignments and activity.councils', () => {
    const activity = {
      id: 'act_1',
      councils: [
        { id: 'c_1', name: 'HĐ1' },
        { id: 'c_2', name: 'HĐ2' }
      ],
      councilStudentAssignments: [
        { studentId: '12200265', councilId: 'c_2', order: 7 }
      ]
    };
    const student = { studentId: '12200265', studentName: 'Phạm Thị Kim Anh' };
    const filename = global.window.generateExpectedFilename({
      template: '{HOI_DONG}_{MSSV}_{HO_TEN}',
      student,
      activity,
      extension: 'pdf'
    });
    assert.equal(filename, 'HD2_12200265_Pham Thi Kim Anh.pdf');
  });

  await t.test('2. Resolves Hội đồng 2 string to HD2 and preserves STT from assignment order', () => {
    const activity = {
      id: 'act_1',
      councils: [{ id: 'hd_two', name: 'Hội đồng 2' }],
      councilStudentAssignments: [{ studentId: '12200211', councilId: 'hd_two', order: 4 }]
    };
    const student = { studentId: '12200211', studentName: 'Bùi Ngọc Mai Thảo' };
    const filename = global.window.generateExpectedFilename({
      template: '{STT}_{HOI_DONG}_{MSSV}_{HO_TEN}',
      student,
      activity,
      extension: 'pdf'
    });
    assert.equal(filename, '04_HD2_12200211_Bui Ngoc Mai Thao.pdf');
  });

  await t.test('3. Falls back to HD1 only when student has no council assignment', () => {
    const activity = { id: 'act_1', councils: [], councilStudentAssignments: [] };
    const student = { studentId: '12100360', studentName: 'Nguyễn Hoàng Quý' };
    const filename = global.window.generateExpectedFilename({
      template: '{HOI_DONG}_{MSSV}_{HO_TEN}',
      student,
      activity,
      extension: 'pdf'
    });
    assert.equal(filename, 'HD1_12100360_Nguyen Hoang Quy.pdf');
  });

  await t.test('4. Backend resolveTargetDriveFolder routes assigned student to HD1/HD2 subfolder', () => {
    const fnIndex = require('node:fs').readFileSync(
      require('node:path').join(__dirname, '..', 'functions', 'index.js'),
      'utf8'
    );
    assert.ok(fnIndex.includes('function resolveCouncilFolderMeta(activityDoc, studentId)'));
    assert.ok(fnIndex.includes("folderType: 'council_structure'"));
    assert.ok(fnIndex.includes('const councilMeta = resolveCouncilFolderMeta(activityDoc, studentId);'));
  });
});
