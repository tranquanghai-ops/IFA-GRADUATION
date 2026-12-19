/**
 * validation.js — File and activity validation for graduation upload API
 */

'use strict';

// Allowed file extensions and MIME types for graduation document uploads
const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.jpg', '.jpeg', '.png', '.docx', '.doc',
  '.zip', '.rar', '.7z', '.xlsx', '.xls', '.pptx', '.ppt'
]);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/zip',
  'application/x-zip',
  'application/x-zip-compressed',
  'multipart/x-zip',
  'application/x-rar-compressed',
  'application/x-rar',
  'application/vnd.rar',
  'application/x-compressed',
  'application/x-7z-compressed',
  'application/x-7z',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
  'application/octet-stream', // Generic fallback from various client OS / browsers
]);

const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB technical ceiling = 2,147,483,648 bytes
const DEFAULT_BUSINESS_LIMIT_BYTES = 100 * 1024 * 1024; // 100 MB default business limit

/**
 * Calculates effective max file size in bytes based on business limit, bounded by 2 GiB technical ceiling.
 * Fallback to default business limit (100 MB) if business limit is invalid/missing, never arbitrarily expanding to 2 GiB.
 * @param {number} [businessLimit]
 * @param {number} [defaultLimitMB=100]
 * @returns {number}
 */
function getEffectiveMaxBytes(businessLimit, defaultLimitMB = 100) {
  const fallback = (typeof defaultLimitMB === 'number' && Number.isFinite(defaultLimitMB) && defaultLimitMB > 0)
    ? Math.floor(defaultLimitMB * 1024 * 1024)
    : DEFAULT_BUSINESS_LIMIT_BYTES;

  if (
    typeof businessLimit === 'number' &&
    Number.isFinite(businessLimit) &&
    Number.isSafeInteger(businessLimit) &&
    businessLimit > 0
  ) {
    return Math.min(MAX_FILE_SIZE_BYTES, businessLimit);
  }
  return Math.min(MAX_FILE_SIZE_BYTES, fallback);
}

/**
 * Validates file metadata sent by frontend or backend callers.
 * @param {{ name: string, type: string, size: number }} fileMeta
 * @param {number} [customMaxBytes]
 * @throws {ValidationError}
 */
function validateFile(fileMeta, customMaxBytes, acceptedExtensions) {
  if (!fileMeta || typeof fileMeta.name !== 'string' || !fileMeta.name.trim()) {
    throw new ValidationError('Thiếu thông tin hoặc tên tệp không hợp lệ');
  }

  const trimmedName = fileMeta.name.trim();
  if (trimmedName.length > 180) {
    throw new ValidationError('Tên tệp quá dài (tối đa 180 ký tự)');
  }

  // Reject directory traversal or control characters in filename
  if (/[\x00-\x1f\\/]/.test(trimmedName)) {
    throw new ValidationError('Tên tệp chứa ký tự không hợp lệ');
  }

  const ext = getExtension(trimmedName);
  if (!ext) {
    throw new ValidationError(
      'Định dạng tệp không được phép: (không có phần mở rộng). Chấp nhận: ' + [...ALLOWED_EXTENSIONS].join(', ')
    );
  }

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new ValidationError(
      'Định dạng tệp không được phép: ' + ext + '. Chấp nhận: ' + [...ALLOWED_EXTENSIONS].join(', ')
    );
  }

  // Activity-specific extension restriction if configured
  if (Array.isArray(acceptedExtensions) && acceptedExtensions.length > 0) {
    const normAllowed = acceptedExtensions.map(e => '.' + String(e).toLowerCase().replace(/^\.+/, ''));
    if (!normAllowed.includes(ext)) {
      throw new ValidationError(
        'Định dạng tệp ' + ext + ' không nằm trong cấu hình nhận bài của mốc. Chấp nhận: ' + normAllowed.join(', ')
      );
    }
  }

  const normalizedMime = fileMeta.type ? String(fileMeta.type).trim().toLowerCase() : '';
  if (normalizedMime && !ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new ValidationError('Loại MIME không được phép: ' + fileMeta.type);
  }

  if (
    typeof fileMeta.size !== 'number' ||
    !Number.isFinite(fileMeta.size) ||
    !Number.isSafeInteger(fileMeta.size) ||
    fileMeta.size <= 0
  ) {
    throw new ValidationError('Dung lượng tệp không hợp lệ: phải là số nguyên dương lớn hơn 0');
  }

  const effectiveLimit = getEffectiveMaxBytes(customMaxBytes);
  if (fileMeta.size > effectiveLimit) {
    const limitLabel = effectiveLimit >= MAX_FILE_SIZE_BYTES
      ? '2 GiB (2048 MB)'
      : `${Math.round(effectiveLimit / (1024 * 1024))} MB`;
    throw new ValidationError(
      'Dung lượng tệp không hợp lệ: ' + (fileMeta.size / (1024 * 1024)).toFixed(1) + ' MB (cho phép: 1 byte đến ' + limitLabel + ')'
    );
  }
}

/**
 * Validates that the activity allows submission right now.
 * @param {object} activity — deserialized Firestore activity document
 * @param {number} currentAttempt — 0-based current attempt count for this student
 * @throws {ValidationError}
 */
function validateActivity(activity, currentAttempt, override = null, fileMeta = null) {
  if (!activity) {
    throw new ValidationError('Không tìm thấy thông tin hoạt động');
  }

  if (!activity.submissionEnabled) {
    throw new ValidationError('Chức năng nộp hồ sơ hiện chưa được kích hoạt');
  }

  const now = new Date();

  // 1. Supplementary Submission Mode (Nộp bổ sung riêng sau Hội đồng)
  if (override?.supplementary?.enabled || override?.isSupplementary) {
    const supp = override.supplementary || {};
    const suppDeadlineStr = supp.deadlineAt || override.allowUntil;
    if (suppDeadlineStr) {
      const suppDeadline = suppDeadlineStr instanceof Date ? suppDeadlineStr : new Date(suppDeadlineStr);
      if (!isNaN(suppDeadline.getTime()) && now > suppDeadline) {
        throw new ValidationError('Đã quá thời hạn nộp bổ sung: ' + suppDeadline.toLocaleString('vi-VN'));
      }
    }

    // Slot-specific attempt limit check (strictly isolated per slot, never leaks official attempts)
    const slotNum = fileMeta?.slot ? Number(fileMeta.slot) : null;
    if (Array.isArray(supp.slots) && supp.slots.length > 0) {
      if (!slotNum) {
        throw new ValidationError('Vui lòng chọn đúng mục file cần nộp bổ sung.');
      }
      const targetSlot = supp.slots.find(s => Number(s.slot) === slotNum);
      if (!targetSlot) {
        throw new ValidationError(`Mục nộp bổ sung (File ${slotNum}) không tồn tại.`);
      }
      const slotLimit = Number(targetSlot.maxAttempts) || 1;
      const slotAttempts = (fileMeta && fileMeta.slotAttemptCount !== undefined && fileMeta.slotAttemptCount !== null)
        ? Number(fileMeta.slotAttemptCount)
        : 0;
      if (slotAttempts >= slotLimit) {
        throw new ValidationError(`Bạn đã nộp đủ số lần cho phép của file "${targetSlot.title || ('File ' + slotNum)}" (${slotLimit} lần)`);
      }
    } else {
      const maxAtt = Number(supp.maxAttempts) || 1;
      const currentAtt = (fileMeta && fileMeta.slotAttemptCount !== undefined && fileMeta.slotAttemptCount !== null)
        ? Number(fileMeta.slotAttemptCount)
        : 0;
      if (currentAtt >= maxAtt) {
        throw new ValidationError(`Bạn đã nộp đủ số lần cho phép nộp bổ sung (${maxAtt} lần)`);
      }
    }
    return;
  }

  // 2. Regular Deadlines & Standard Overrides
  let deadlineStr = null;
  if (override?.allowUntil) {
    deadlineStr = override.allowUntil;
  } else if (activity.submissionConfig?.deadlineAt) {
    deadlineStr = activity.submissionConfig.deadlineAt;
  } else if (activity.submissionConfig?.deadlineMode === 'custom' && activity.submissionConfig?.deadlineAt) {
    deadlineStr = activity.submissionConfig.deadlineAt;
  } else if (activity.submissionConfig?.deadlineMode === 'activity_end' && (activity.endAt || activity.submissionDeadline)) {
    deadlineStr = activity.endAt || activity.submissionDeadline;
  } else if (!activity.submissionConfig && (activity.endAt || activity.submissionDeadline)) {
    deadlineStr = activity.endAt || activity.submissionDeadline;
  }

  const allowLate = Boolean(activity.submissionConfig?.allowLateSubmission);

  if (deadlineStr && !allowLate) {
    const deadline = deadlineStr instanceof Date ? deadlineStr : new Date(deadlineStr);
    if (!isNaN(deadline.getTime()) && now > deadline) {
      throw new ValidationError('Đã quá hạn nộp hồ sơ: ' + deadline.toLocaleString('vi-VN'));
    }
  }

  let openAtStr = null;
  if (activity.submissionConfig?.openMode === 'immediate') {
    openAtStr = null; // Bắt đầu nhận bài ngay từ lúc này
  } else if (activity.submissionConfig?.openAt) {
    openAtStr = activity.submissionConfig.openAt;
  } else if (activity.submissionConfig?.openMode === 'custom' && activity.submissionConfig?.openAt) {
    openAtStr = activity.submissionConfig.openAt;
  } else if (activity.submissionConfig?.openMode === 'activity_start' && (activity.startAt || activity.submissionOpenAt)) {
    openAtStr = activity.startAt || activity.submissionOpenAt;
  } else if (!activity.submissionConfig && (activity.startAt || activity.submissionOpenAt)) {
    openAtStr = activity.startAt || activity.submissionOpenAt;
  }
  if (openAtStr && !override?.allowUntil) {
    const openAt = openAtStr instanceof Date ? openAtStr : new Date(openAtStr);
    if (!isNaN(openAt.getTime()) && now < openAt) {
      throw new ValidationError('Chưa đến thời gian nhận hồ sơ: ' + openAt.toLocaleString('vi-VN'));
    }
  }

  const baseAttemptLimit =
    Number(activity.submissionConfig?.maxAttempts) ||
    Number(activity.maxAttempts) ||
    Number(activity.attemptLimit) ||
    3;
  const extraAttempts = Number(override?.extraAttempts) || 0;
  const attemptLimit = baseAttemptLimit + extraAttempts;

  if (currentAttempt >= attemptLimit) {
    throw new ValidationError(
      'Bạn đã nộp đủ số lần cho phép (' + attemptLimit + ' lần)'
    );
  }
}

function getExtension(filename) {
  if (!filename || typeof filename !== 'string') return '';
  const clean = filename.trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot === -1 || lastDot === clean.length - 1) return '';
  return '.' + clean.slice(lastDot + 1).toLowerCase();
}

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.isValidationError = true;
  }
}

module.exports = {
  validateFile,
  validateActivity,
  ValidationError,
  getExtension,
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  getEffectiveMaxBytes,
};
