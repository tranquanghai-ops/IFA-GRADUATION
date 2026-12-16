const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('=== COUNCIL STUDENTS GVHD RENDERING & EXCEL EXPORT/UPLOAD ===', async (t) => {
  const workspacePath = path.join(__dirname, '..', 'js', 'grading', 'councils-workspace.js');
  const templatePath = path.join(__dirname, '..', 'templates', 'modals', 'grading', 'modal-activity-councils.html');
  const indexPath = path.join(__dirname, '..', 'index.html');

  const workspaceCode = fs.readFileSync(workspacePath, 'utf8');
  const templateHtml = fs.readFileSync(templatePath, 'utf8');
  const compiledHtml = fs.readFileSync(indexPath, 'utf8');

  await t.test('1. GVHD cell renders formatted HTML without double-escaping', () => {
    assert.ok(
      workspaceCode.includes('${supHtml}</td>'),
      'Expected GVHD table cell to render supHtml directly without escapeHtml()'
    );
    assert.ok(
      !workspaceCode.includes('${escapeHtml(supName)}</td>'),
      'Must not double-escape HTML returned by formatStudentSupervisorsForDisplay()'
    );
    assert.ok(
      workspaceCode.includes('const supName = getStudentSupervisorsPlainText(s);'),
      'Search filter should use plain text supervisor names instead of raw HTML'
    );
  });

  await t.test('2. Modal template and compiled index.html include Excel download and upload controls', () => {
    assert.ok(templateHtml.includes('exportCouncilStudentsExcel()'));
    assert.ok(templateHtml.includes('handleCouncilStudentsExcelUpload(event)'));
    assert.ok(templateHtml.includes('id="council-students-excel-input"'));
    assert.ok(compiledHtml.includes('exportCouncilStudentsExcel()'));
    assert.ok(compiledHtml.includes('handleCouncilStudentsExcelUpload(event)'));
  });

  // Load pure exported helpers from councils-workspace.js
  global.window = global.window || {};
  const mod = await import('../js/grading/councils-workspace.js');

  await t.test('3. splitVietnameseFullName splits last+middle and first name cleanly', () => {
    assert.deepEqual(mod.splitVietnameseFullName('Nguyễn Hoàng Quý'), {
      lastMiddle: 'Nguyễn Hoàng',
      first: 'Quý'
    });
    assert.deepEqual(mod.splitVietnameseFullName('Bùi Ngọc Tú Uyên'), {
      lastMiddle: 'Bùi Ngọc Tú',
      first: 'Uyên'
    });
    assert.deepEqual(mod.splitVietnameseFullName('Uyên'), {
      lastMiddle: '',
      first: 'Uyên'
    });
  });

  await t.test('4. buildCouncilStudentsExportRows matches the 11-column sample format', () => {
    const round = { title: 'ĐỒ ÁN TỐT NGHIỆP/ĐỒ ÁN TỔNG HỢP - ĐỢT 1/2026-2027 (TN 04/2027)' };
    const act = {
      councils: [
        { id: 'c1', name: 'HĐ1' },
        { id: 'c2', name: 'HĐ2' }
      ],
      councilStudentAssignments: [
        { studentId: '12000160', councilId: 'c1', order: 1 },
        { studentId: '12000465', councilId: 'c2', order: 1 }
      ]
    };
    const students = [
      {
        mssv: '12000160',
        fullName: 'Bùi Ngọc Tú Uyên',
        courseCode: '103102',
        courseGroup: '2',
        courseName: 'Đồ án tổng hợp',
        major: '103',
        topicTitle: 'BAMBOO ASH RETREAT',
        officialSupervisors: [
          { supervisorName: 'Nguyễn Minh Hiếu', supervisorEmail: 'nguyenminhhieu@tdtu.edu.vn', role: 'primary' },
          { supervisorName: 'Tô Mai Lĩnh', supervisorEmail: 'tomailinh@tdtu.edu.vn', role: 'secondary' }
        ]
      },
      {
        mssv: '12000465',
        fullName: 'Lê Quỳnh Như',
        courseCode: '103102',
        courseGroup: '2',
        courseName: 'Đồ án tổng hợp',
        major: '103',
        topicTitle: '',
        acceptedSupervisorName: 'Ngô Văn Đức',
        acceptedSupervisorEmail: 'ngovanduc@tdtu.edu.vn'
      }
    ];

    const aoa = mod.buildCouncilStudentsExportRows(round, act, students);
    assert.equal(aoa.length, 4);
    assert.equal(aoa[0][0], 'ĐỒ ÁN TỐT NGHIỆP/ĐỒ ÁN TỔNG HỢP - ĐỢT 1/2026-2027 (TN 04/2027)');
    assert.deepEqual(aoa[1], [
      'MSSV', 'SINH', 'VIÊN', 'MMH', 'N', 'MÔN HỌC', 'NG', 'ĐỀ TÀI DỰ KIẾN', 'GIẢNG VIÊN HƯỚNG DẪN', 'EMAIL GVHD', 'HỘI ĐỒNG'
    ]);
    assert.deepEqual(aoa[2], [
      '12000160', 'Bùi Ngọc Tú', 'Uyên', '103102', '2', 'Đồ án tổng hợp', '103',
      'BAMBOO ASH RETREAT', 'Nguyễn Minh Hiếu, Tô Mai Lĩnh', 'nguyenminhhieu@tdtu.edu.vn', 1
    ]);
    assert.deepEqual(aoa[3], [
      '12000465', 'Lê Quỳnh', 'Như', '103102', '2', 'Đồ án tổng hợp', '103',
      '', 'Ngô Văn Đức', 'ngovanduc@tdtu.edu.vn', 2
    ]);
  });

  await t.test('5. parseCouncilStudentsExcelMatrix parses sample title + header rows and resolves councils', () => {
    const councils = [
      { id: 'c_1', name: 'HĐ1' },
      { id: 'c_2', name: 'HĐ2' }
    ];
    const aoa = [
      ['ĐỒ ÁN TỐT NGHIỆP/ĐỒ ÁN TỔNG HỢP - ĐỢT 1/2026-2027 (TN 04/2027)'],
      ['MSSV', 'SINH', 'VIÊN', 'MMH', 'N', 'MÔN HỌC', 'NG', 'ĐỀ TÀI DỰ KIẾN', 'GIẢNG VIÊN HƯỚNG DẪN', 'EMAIL GVHD', 'HỘI ĐỒNG'],
      ['12100360', 'Nguyễn Hoàng', 'Quý', '103102', '2', 'Đồ án tổng hợp', '103', 'Sơn Đoòng Cafe', 'Hoàng Lê Duy', 'hoangleduy@tdtu.edu.vn', '1'],
      ['12200209', 'An Thị Hồng', 'Nhung', '103099', '1', 'Đồ án tốt nghiệp', '103', 'Nhà hàng', 'Hoàng Lê Duy', 'hoangleduy@tdtu.edu.vn', 'HĐ2'],
      ['11900335', 'Chu Hoàng', 'Anh', '', '', '', '', '', '', '', '']
    ];

    const parsed = mod.parseCouncilStudentsExcelMatrix(aoa, councils);
    assert.equal(parsed.error, null);
    assert.equal(parsed.unmatchedCouncils.length, 0);
    assert.equal(parsed.rows.length, 3);
    assert.equal(parsed.rows[0].mssv, '12100360');
    assert.equal(parsed.rows[0].councilId, 'c_1');
    assert.equal(parsed.rows[1].mssv, '12200209');
    assert.equal(parsed.rows[1].councilId, 'c_2');
    assert.equal(parsed.rows[2].mssv, '11900335');
    assert.equal(parsed.rows[2].councilId, '');

    // Reports invalid council cleanly
    const badAoa = [
      ['MSSV', 'HỘI ĐỒNG'],
      ['12100360', '99']
    ];
    const badParsed = mod.parseCouncilStudentsExcelMatrix(badAoa, councils);
    assert.equal(badParsed.unmatchedCouncils.length, 1);
    assert.equal(badParsed.unmatchedCouncils[0].value, '99');
  });
});
