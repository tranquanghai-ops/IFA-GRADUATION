/**
 * test-submission-hotfix.cjs
 * Comprehensive test suite verifying all 6 priorities of the emergency hotfix:
 * A. PDF & PPTX file validation, normalization, and extension preservation
 * B. Submission attempt counter (0/N, 1/N, N/N - Hết lượt nộp)
 * C. Submit button states, locking, view submission button, and removal of manual check button
 * D. Backend & Google Drive "File cũ" archiving mechanism
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { validateFile, getExtension, ValidationError } = require('../functions/validation.js');
const { archivePreviousAttemptFiles, moveDriveFile, setTestDriveDriver } = require('../functions/drive.js');

test('A. PDF & PPTX Validation Suite', async (t) => {
  await t.test('1. Normal PDF file is accepted', () => {
    assert.doesNotThrow(() => {
      validateFile({ name: 'baocao.pdf', size: 5 * 1024 * 1024, type: 'application/pdf' }, 200 * 1024 * 1024, ['pdf', 'pptx']);
    });
  });

  await t.test('2. Uppercase .PDF file is accepted without error', () => {
    assert.doesNotThrow(() => {
      validateFile({ name: 'THUYET_MINH.PDF', size: 10 * 1024 * 1024, type: 'application/pdf' }, 200 * 1024 * 1024, ['pdf', 'pptx']);
    });
  });

  await t.test('3. Vietnamese filename with diacritics and spaces is accepted', () => {
    assert.doesNotThrow(() => {
      validateFile({
        name: 'BÀI TRÌNH BÀY ĐỒ ÁN - 11900375 - NGUYỄN THANH NGÂN.pdf',
        size: Math.round(74.17 * 1024 * 1024),
        type: 'application/pdf'
      }, 200 * 1024 * 1024, ['pdf', 'pptx']);
    });
  });

  await t.test('4. Filename with multiple dots preserves extension correctly', () => {
    const ext = getExtension('11900375.NguyenThanhNgan.v2.1.final.PDF');
    assert.equal(ext, '.pdf');
    assert.doesNotThrow(() => {
      validateFile({
        name: '11900375.NguyenThanhNgan.v2.1.final.PDF',
        size: 15 * 1024 * 1024,
        type: 'application/pdf'
      }, 200 * 1024 * 1024, ['pdf', 'pptx']);
    });
  });

  await t.test('4b. Accepts Windows/browser archive MIME aliases (application/x-compressed, x-rar, x-zip, x-7z)', () => {
    for (const mime of ['application/x-compressed', 'application/x-rar', 'application/x-zip', 'multipart/x-zip', 'application/x-7z', 'APPLICATION/X-COMPRESSED']) {
      assert.doesNotThrow(() => {
        validateFile({
          name: 'HD1-11900395-NguyenKhanhThinh.rar',
          size: Math.round(132.05 * 1024 * 1024),
          type: mime
        }, 2048 * 1024 * 1024, ['zip', 'rar', '7z']);
      }, `Expected MIME ${mime} to be accepted`);
    }
  });

  await t.test('5. File without extension throws meaningful error', () => {
    assert.throws(
      () => validateFile({ name: 'document', size: 1024, type: 'application/pdf' }, 200 * 1024 * 1024),
      /không có phần mở rộng/
    );
  });

  await t.test('6. File with unaccepted extension is rejected', () => {
    assert.throws(
      () => validateFile({ name: 'script.exe', size: 1024, type: 'application/octet-stream' }, 200 * 1024 * 1024),
      /Định dạng tệp không được phép: \.exe/
    );
  });

  await t.test('7. File exceeding 200MB limit is rejected', () => {
    assert.throws(
      () => validateFile({ name: 'large.pdf', size: 201 * 1024 * 1024, type: 'application/pdf' }, 200 * 1024 * 1024),
      /Dung lượng tệp không hợp lệ/
    );
  });

  await t.test('8. Valid PPTX file is accepted', () => {
    assert.doesNotThrow(() => {
      validateFile({
        name: 'BaoCaoSlide.pptx',
        size: 25 * 1024 * 1024,
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      }, 200 * 1024 * 1024, ['pdf', 'pptx']);
    });
  });
});

test('B. Client Filename Generation and Naming Rules', async (t) => {
  // Mock browser environment for drive-rules-naming.js
  global.window = global.window || {};
  require('../js/drive/drive-rules-naming.js');

  await t.test('1. generateExpectedFilename preserves .pdf extension and replaces spaces & diacritics', () => {
    const fn = window.generateExpectedFilename({
      template: '{MSSV}_{HO_TEN}',
      student: { studentId: '11900375', studentName: 'Nguyễn Thanh Ngân' },
      activity: { title: 'Duyệt 1' },
      round: { title: 'Đợt 1' },
      extension: 'pdf'
    });
    assert.equal(fn, '11900375_Nguyen Thanh Ngan.pdf');
  });

  await t.test('2. generateExpectedFilename avoids duplicate extensions like .pdf.pdf', () => {
    const fn = window.generateExpectedFilename({
      template: '{MSSV}_{HO_TEN}.pdf',
      student: { studentId: '11900375', studentName: 'Nguyễn Thanh Ngân' },
      activity: { title: 'Duyệt 1' },
      round: { title: 'Đợt 1' },
      extension: '.PDF'
    });
    assert.equal(fn, '11900375_Nguyen Thanh Ngan.pdf');
  });

  await t.test('3. validateFilename handles uppercase .PDF and multiple dots', () => {
    const res = window.validateFilename({
      filename: 'BÀI_TRÌNH_BÀY.final.v1.PDF',
      template: '{MSSV}_{HO_TEN}',
      student: { studentId: '11900375', studentName: 'Nguyễn Thanh Ngân' },
      activity: { title: 'Duyệt 1' },
      round: { title: 'Đợt 1' },
      acceptedExtensions: ['pdf', 'pptx']
    });
    assert.equal(res.valid, true);
    assert.equal(res.expectedFilename, '11900375_Nguyen Thanh Ngan.pdf');
  });
});

test('C. UI Panel Logic, Attempt Counters and Submit Button States', async (t) => {
  const panelSource = fs.readFileSync(path.join(root, 'js/drive/drive-upload-panel.js'), 'utf8');
  const filesSource = fs.readFileSync(path.join(root, 'js/drive/drive-files.js'), 'utf8');

  await t.test('1. Displays "Số lần đã nộp / Tối đa" and 0/N, 1/N, N/N - Hết lượt nộp', () => {
    assert.match(panelSource, /Số lần đã nộp \/ Tối đa/);
    assert.match(panelSource, /\$\{rules\.completedAttempts\}\/\$\{rules\.totalAllowedAttempts\} lần\$\{rules\.remainingAttempts <= 0 \? ' – Hết lượt nộp' : ''\}/);
  });

  await t.test('2. Manual "Kiểm tra file" button has been completely removed from UI', () => {
    assert.doesNotMatch(panelSource, /🔍 Kiểm tra file/);
  });

  await t.test('3. Provides instant validation inside onStudentFileSelected', () => {
    assert.match(panelSource, /validateFileSubmission\(files, targetStudent, act, round\)/);
    assert.match(panelSource, /⚠️ Tệp không hợp lệ:/);
  });

  await t.test('4. Features "👁️ Xem bài đã nộp" button pointing to current submission', () => {
    assert.match(panelSource, /👁️ Xem bài đã nộp/);
    assert.match(panelSource, /rules\.currentSubmission\.files/);
  });

  await t.test('5. Submit button transitions to "🚫 Đã hết lượt nộp" and disabled when remainingAttempts <= 0', () => {
    assert.match(panelSource, /rules\.remainingAttempts <= 0/);
    assert.match(panelSource, /🚫 Đã hết lượt nộp/);
    assert.match(panelSource, /disabled class="[^"]*cursor-not-allowed/);
  });

  await t.test('6. Distinguishes not started and past deadline states', () => {
    assert.match(panelSource, /⏳ Chưa mở nhận bài/);
    assert.match(panelSource, /⏰ Đã hết hạn nộp bài/);
  });

  await t.test('7. drive-files.js guards against submissions when remainingAttempts <= 0', () => {
    assert.match(filesSource, /valRes\.rules\.remainingAttempts <= 0/);
    assert.match(filesSource, /Bạn đã hết lượt nộp bài cho mốc này!/);
  });
});

test('D. Backend & Google Drive "File cũ" Archiving Suite', async (t) => {
  const backendSource = fs.readFileSync(path.join(root, 'functions/index.js'), 'utf8');
  const driveSource = fs.readFileSync(path.join(root, 'functions/drive.js'), 'utf8');

  await t.test('1. submitActivityHandler uses driveDoc.fileName fallback and does NOT default to "document"', () => {
    assert.match(backendSource, /const fileName = driveDoc\.fileName \|\| driveDoc\.name \|\| f\.validatedName/);
  });

  await t.test('1b. submitActivityHandler validates files using activity maxFileSizeMB & acceptedExtensions', () => {
    assert.match(
      backendSource,
      /validateFile\(\{ name: fileName, size: fileSize, type: fileMime \}, effectiveLimit, acceptedExtensions\)/
    );
  });

  await t.test('2. completeUploadHandler writes both fileName and name in persistentRecord', () => {
    assert.match(backendSource, /fileName: verified\.fileName,\s*name: verified\.fileName/);
  });

  await t.test('3. functions/drive.js exports moveDriveFile and archivePreviousAttemptFiles', () => {
    assert.match(driveSource, /moveDriveFile,/);
    assert.match(driveSource, /archivePreviousAttemptFiles,/);
  });

  await t.test('4. archivePreviousAttemptFiles moves previous attempt files into "File cũ" folder', async () => {
    const movedCalls = [];
    const createdFolders = [];

    setTestDriveDriver({
      getOrCreateDriveChildFolder: async ({ parentFolderId, folderName }) => {
        createdFolders.push({ parentFolderId, folderName });
        return { ok: true, folderId: 'folder-old-files-123', folderName, reused: false };
      },
      moveDriveFile: async ({ fileId, fromFolderId, toFolderId }) => {
        movedCalls.push({ fileId, fromFolderId, toFolderId });
        return true;
      }
    });

    const previousAttempts = [
      {
        attempt: 1,
        status: 'submitted',
        files: [{ providerFileId: 'drive-file-attempt-1', storageProvider: 'google_drive' }]
      }
    ];

    const result = await archivePreviousAttemptFiles({
      studentFolderId: '1234567890123456789012345_student_ngan',
      previousAttempts
    });

    assert.equal(result.archivedCount, 1);
    assert.equal(result.oldFolderId, 'folder-old-files-123');
    assert.equal(movedCalls.length, 1);
    assert.equal(movedCalls[0].fileId, 'drive-file-attempt-1');
    assert.equal(movedCalls[0].fromFolderId, '1234567890123456789012345_student_ngan');
    assert.equal(movedCalls[0].toFolderId, 'folder-old-files-123');
  });

  await t.test('4b. trashes an upload that was never submitted', async () => {
    const movedCalls = [];
    const trashedIds = [];
    let folderCreations = 0;
    setTestDriveDriver({
      listDriveFilesInFolder: async () => [
        { id: 'new-active-file-123', name: 'Do an.pdf', mimeType: 'application/pdf', appProperties: { app: 'ifa-graduation', roundId: 'dec-2026', activityId: 'review-3', studentId: '12200254' } },
        { id: 'older-upload-file-456', name: 'Do an.pdf', mimeType: 'application/pdf', appProperties: { app: 'ifa-graduation', roundId: 'dec-2026', activityId: 'review-3', studentId: '12200254' } },
        { id: 'other-student-file-789', name: 'Do an.pdf', mimeType: 'application/pdf', appProperties: { app: 'ifa-graduation', roundId: 'dec-2026', activityId: 'review-3', studentId: '11900395' } },
        { id: 'manual-file-321', name: 'manual.pdf', mimeType: 'application/pdf', appProperties: {} }
      ],
      getOrCreateDriveChildFolder: async () => {
        folderCreations++;
        return { folderId: 'archive-folder-123' };
      },
      moveDriveFile: async params => {
        movedCalls.push(params);
        return true;
      },
      trashDriveFile: async fileId => { trashedIds.push(fileId); return true; }
    });

    const result = await archivePreviousAttemptFiles({
      studentFolderId: '1234567890123456789012345_student_nga',
      previousAttempts: [],
      keepFileIds: ['new-active-file-123'],
      roundId: 'dec-2026',
      activityId: 'review-3',
      studentId: '12200254'
    });
    assert.equal(result.archivedCount, 0);
    assert.equal(result.trashedCount, 1);
    assert.equal(folderCreations, 0);
    assert.deepEqual(movedCalls, []);
    assert.deepEqual(trashedIds, ['older-upload-file-456']);
  });

  await t.test('4d. archives only submitted attempts with their attempt number', async () => {
    const movedCalls = [];
    const trashedIds = [];
    setTestDriveDriver({
      listDriveFilesInFolder: async () => [
        { id: 'current-file-123', name: 'Report.pdf', mimeType: 'application/pdf', appProperties: { app: 'ifa-graduation', roundId: 'round-1', activityId: 'activity-1', studentId: '123' } },
        { id: 'submitted-file-456', name: 'Report.pdf', mimeType: 'application/pdf', appProperties: { app: 'ifa-graduation', roundId: 'round-1', activityId: 'activity-1', studentId: '123' } },
        { id: 'abandoned-file-789', name: 'Report.pdf', mimeType: 'application/pdf', appProperties: { app: 'ifa-graduation', roundId: 'round-1', activityId: 'activity-1', studentId: '123' } }
      ],
      getOrCreateDriveChildFolder: async () => ({ folderId: 'archive-folder-123' }),
      moveDriveFile: async params => { movedCalls.push(params); return true; },
      trashDriveFile: async fileId => { trashedIds.push(fileId); return true; }
    });
    const result = await archivePreviousAttemptFiles({
      studentFolderId: '1234567890123456789012345_student_nga',
      previousAttempts: [{ attempt: 1, status: 'submitted', files: [{ providerFileId: 'submitted-file-456', storageProvider: 'google_drive' }] }],
      keepFileIds: ['current-file-123'],
      roundId: 'round-1', activityId: 'activity-1', studentId: '123'
    });
    assert.equal(result.archivedCount, 1);
    assert.equal(result.trashedCount, 1);
    assert.deepEqual(movedCalls.map(call => call.fileId), ['submitted-file-456']);
    assert.match(movedCalls[0].newName, /^Nộp lần 1 - Report \([\w-]+\)\.pdf$/);
    assert.deepEqual(trashedIds, ['abandoned-file-789']);
  });

  await t.test('4e. names older official files by submission 1 and 2 while retaining submission 3', async () => {
    const movedCalls = [];
    setTestDriveDriver({
      listDriveFilesInFolder: async () => ['first-file-111', 'second-file-222', 'third-file-333'].map(id => ({
        id, name: 'Report.pdf', mimeType: 'application/pdf',
        appProperties: { app: 'ifa-graduation', roundId: 'round-1', activityId: 'activity-1', studentId: '123' }
      })),
      getOrCreateDriveChildFolder: async () => ({ folderId: 'archive-folder-123' }),
      moveDriveFile: async params => { movedCalls.push(params); return true; },
      trashDriveFile: async () => { throw new Error('Official submissions must not be trashed'); }
    });
    const result = await archivePreviousAttemptFiles({
      studentFolderId: '1234567890123456789012345_student_nga',
      previousAttempts: [1, 2].map(attempt => ({
        attempt, status: 'submitted',
        files: [{ providerFileId: attempt === 1 ? 'first-file-111' : 'second-file-222', storageProvider: 'google_drive' }]
      })),
      keepFileIds: ['third-file-333'], roundId: 'round-1', activityId: 'activity-1', studentId: '123'
    });
    assert.equal(result.archivedCount, 2);
    assert.equal(result.trashedCount, 0);
    assert.match(movedCalls[0].newName, /^Nộp lần 1 - Report /);
    assert.match(movedCalls[1].newName, /^Nộp lần 2 - Report /);
  });

  await t.test('4c. leaves the current file and unrelated files untouched', async () => {
    let folderCreations = 0;
    setTestDriveDriver({
      listDriveFilesInFolder: async () => [
        { id: 'active-file-123', name: 'Report.pdf', mimeType: 'application/pdf', appProperties: { app: 'ifa-graduation', roundId: 'round-1', activityId: 'activity-1', studentId: '123' } },
        { id: 'other-activity-456', name: 'Report.pdf', mimeType: 'application/pdf', appProperties: { app: 'ifa-graduation', roundId: 'round-1', activityId: 'activity-2', studentId: '123' } }
      ],
      getOrCreateDriveChildFolder: async () => { folderCreations++; return { folderId: 'archive' }; }
    });
    const result = await archivePreviousAttemptFiles({
      studentFolderId: '1234567890123456789012345_student_nga',
      previousAttempts: [],
      keepFileIds: ['active-file-123'],
      roundId: 'round-1',
      activityId: 'activity-1',
      studentId: '123'
    });
    assert.equal(result.archivedCount, 0);
    assert.equal(folderCreations, 0);
  });

  await t.test('5. submitActivityHandler integrates archivePreviousAttemptFiles after commit', () => {
    assert.match(backendSource, /archivePreviousAttemptFiles\(\{/);
    assert.match(backendSource, /studentFolderId,/);
    assert.match(backendSource, /previousAttempts: attemptsToArchive/);
    assert.match(backendSource, /const keepFileIds = \[\.\.\.verifiedFiles, \.\.\.otherActiveSlots\]/);
    assert.doesNotMatch(backendSource, /validatedFiles/);
  });
});
