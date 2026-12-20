// ============================================================================
import { getCouncilMemberScorerId, getCouncilMemberSlots } from './council-score-helpers.js';
import { normalizeBoundedScoreInput } from './council-score-input.js';
import { DEFAULT_LETTER_GRADE_SCALE, normalizeLetterGradeOptions } from '../planning/activities-manager.js';
// v2.0.0-beta.1: RUBRIC EVENT HANDLERS & OFFICIAL DEFENSE SCORE & CALIBRATION
// ============================================================================

window.onRubricComponentChange = function(critKey, val) {
  const sid = state.activeCouncilSelectedStudentId;
  if (!sid) return;
  const input = document.getElementById(`cws-rubric-input-${critKey}`);
  const maxScore = Number(input?.dataset.maxScore);
  if (input && Number.isFinite(maxScore)) {
    const bounded = normalizeBoundedScoreInput(val, 0, maxScore);
    if (bounded !== val) input.value = bounded;
    val = input.value;
  }
  state.councilLocalDrafts = state.councilLocalDrafts || {};
  state.councilLocalDrafts[sid] = state.councilLocalDrafts[sid] || {};
  state.councilLocalDrafts[sid].components = state.councilLocalDrafts[sid].components || {};

  if (val === '' || val === null || val === undefined) {
    delete state.councilLocalDrafts[sid].components[critKey];
  } else {
    state.councilLocalDrafts[sid].components[critKey] = Number(val);
  }

  window.updateCouncilRubricScoreFeedback();
  if (typeof renderCouncilStudentList === 'function') renderCouncilStudentList();
  else if (typeof window.renderCouncilStudentList === 'function') window.renderCouncilStudentList();
  window.scheduleCouncilDraftAutoSave?.(sid);
};

window.updateCouncilRubricScoreFeedback = function() {
  const inputs = document.querySelectorAll('input[data-crit-key]');
  let sum = 0;
  inputs.forEach(inp => {
    const v = parseFloat(inp.value);
    if (!isNaN(v)) sum += v;
  });

  const sumEl = document.getElementById('cws-rubric-comp-sum');
  if (sumEl) sumEl.textContent = sum.toFixed(2);

  const totalInput = document.getElementById('cws-score-input-numeric');
  const warnEl = document.getElementById('cws-rubric-mismatch-warning');
  if (totalInput && warnEl) {
    const curTot = parseFloat(totalInput.value);
    const mismatch = !isNaN(curTot) && Math.abs(sum - curTot) >= 0.000001;
    warnEl.classList.toggle('hidden', !mismatch);
    const message = document.getElementById('cws-rubric-mismatch-text');
    if (message && mismatch) message.textContent = `Tổng tiêu chí (${sum.toFixed(2)}) chưa khớp với Điểm tổng (${curTot}). Vui lòng bấm "Cộng tiêu chí vào Điểm tổng" hoặc điều chỉnh trước khi hoàn tất.`;
  }
};

window.syncRubricSumToTotal = function() {
  const sid = state.activeCouncilSelectedStudentId;
  if (!sid) return;
  const inputs = document.querySelectorAll('input[data-crit-key]');
  let sum = 0;
  inputs.forEach(inp => {
    const v = parseFloat(inp.value);
    if (!isNaN(v)) sum += v;
  });

  const totalInput = document.getElementById('cws-score-input-numeric');
  if (totalInput) {
    const maxTotal = Number(totalInput.max) || 10;
    if (sum > maxTotal) {
      showToast(`Tổng điểm thành phần vượt quá ${maxTotal}. Vui lòng điều chỉnh trước khi cộng.`, 'warning');
      return;
    }
    totalInput.value = sum.toFixed(2);
    onScoreInputChange(totalInput.value);
  }

  const warnEl = document.getElementById('cws-rubric-mismatch-warning');
  if (warnEl) warnEl.classList.add('hidden');
  showToast(`Đã cập nhật Điểm tổng: ${sum.toFixed(2)}`, 'info');
};

export function resolveScoreNumericValue(score, act) {
  if (!score) return null;
  if (typeof score.numericValue === 'number' && !isNaN(score.numericValue)) return score.numericValue;
  if (typeof score.selectedLetterNumericValue === 'number' && !isNaN(score.selectedLetterNumericValue)) return score.selectedLetterNumericValue;
  if (typeof score.value === 'number' && !isNaN(score.value)) return score.value;
  if (typeof score.value === 'string') {
    const rawOpts = (Array.isArray(act?.scoringConfig?.letterOptions) && act.scoringConfig.letterOptions.length > 0)
      ? act.scoringConfig.letterOptions
      : (typeof DEFAULT_LETTER_GRADE_SCALE !== 'undefined' ? DEFAULT_LETTER_GRADE_SCALE : (window.DEFAULT_LETTER_GRADE_SCALE || []));
    const opt = rawOpts.find(o => String(o.key).trim().toUpperCase() === score.value.trim().toUpperCase() || String(o.code).trim().toUpperCase() === score.value.trim().toUpperCase());
    if (opt && typeof opt.numericValue === 'number' && !isNaN(opt.numericValue)) return opt.numericValue;
    const parsed = parseFloat(score.value);
    if (!isNaN(parsed)) return parsed;
  }
  return null;
}

export function resolveNumericToLetter(numericScore, act) {
  if (numericScore === null || numericScore === undefined || isNaN(Number(numericScore))) {
    return null;
  }
  const rawOpts = (Array.isArray(act?.scoringConfig?.letterOptions) && act.scoringConfig.letterOptions.length > 0)
    ? act.scoringConfig.letterOptions
    : (typeof DEFAULT_LETTER_GRADE_SCALE !== 'undefined' ? DEFAULT_LETTER_GRADE_SCALE : (window.DEFAULT_LETTER_GRADE_SCALE || []));

  const normalizer = typeof normalizeLetterGradeOptions === 'function'
    ? normalizeLetterGradeOptions
    : (window.normalizeLetterGradeOptions || (opts => opts));
  const normOpts = normalizer(rawOpts);

  const validOpts = (normOpts || [])
    .filter(o => o && typeof o.numericValue === 'number' && !isNaN(o.numericValue) && (o.key || o.code))
    .map(o => ({
      key: String(o.key || o.code).trim(),
      code: String(o.code || o.key).trim(),
      label: o.label || o.description || o.key || o.code,
      numericValue: Number(o.numericValue)
    }));

  if (validOpts.length === 0) return null;

  // Sort descending by numericValue (highest score first)
  validOpts.sort((a, b) => b.numericValue - a.numericValue);

  if (validOpts.length === 1) return validOpts[0];

  const scoreNum = Number(numericScore);

  // Dynamic midpoint threshold between consecutive letter grades
  for (let i = 0; i < validOpts.length - 1; i++) {
    const higher = validOpts[i];
    const lower = validOpts[i + 1];
    const midpoint = (higher.numericValue + lower.numericValue) / 2;
    if (scoreNum >= midpoint) {
      return higher;
    }
  }

  // Fallback to lowest option when below the last midpoint
  return validOpts[validOpts.length - 1];
}

export function isFinalDefenseActivity(act) {
  if (!act) return false;
  const mode = act.scoringConfig?.mode || '';
  if (mode === 'defense_rubric') return true;
  const text = `${act.title || ''} ${act.name || ''} ${act.slug || ''}`.toLowerCase();
  return (act.activityType === 'defense' || text.includes('bảo vệ') || text.includes('bao ve'))
    && !text.includes('sơ khảo') && !text.includes('so khao')
    && !text.includes('duyệt') && !text.includes('duyet');
}

export function getOfficialDefenseScore(studentId, council, act, round) {
  if (!council || !act) return { score: null, isComplete: false, count: 0, mandatoryComplete: false };
  const membersBySlot = council.membersBySlot || {};
  const slots = getCouncilMemberSlots(council, act).filter(s => {
    const assigned = membersBySlot[s.key];
    return assigned && (assigned.canScore !== undefined ? assigned.canScore !== false : s.canScore !== false);
  });
  const activityId = act.id;
  const councilId = council.id;

  let mandatoryTotal = 0;
  let mandatoryCompleted = 0;
  const mandatoryScores = [];
  const includedGuestScores = [];
  const excludedGuestScores = [];

  for (const s of slots) {
    const assigned = membersBySlot[s.key];
    const canScore = (assigned?.canScore !== undefined) ? Boolean(assigned.canScore) : (s.canScore !== false);
    if (!canScore) continue;
    const scorerId = getCouncilMemberScorerId(assigned);
    if (!scorerId) continue;
    const scoreKey = `${activityId}_${councilId}_${studentId}_${scorerId}`;
    const scoreKeyEmail = assigned.memberEmail ? `${activityId}_${councilId}_${studentId}_${String(assigned.memberEmail).toLowerCase().trim()}` : null;
    const scoreKeyMemberId = assigned.memberId ? `${activityId}_${councilId}_${studentId}_${String(assigned.memberId).trim()}` : null;
    let score = state.councilScores?.[scoreKey]
      || (scoreKeyEmail ? state.councilScores?.[scoreKeyEmail] : null)
      || (scoreKeyMemberId ? state.councilScores?.[scoreKeyMemberId] : null)
      || round?.councilScores?.[scoreKey]
      || (scoreKeyEmail ? round?.councilScores?.[scoreKeyEmail] : null)
      || (scoreKeyMemberId ? round?.councilScores?.[scoreKeyMemberId] : null)
      || round?.councilRubricScores?.[scoreKey]
      || (scoreKeyEmail ? round?.councilRubricScores?.[scoreKeyEmail] : null);

    if (!score && state.councilScores) {
      score = Object.values(state.councilScores).find(item =>
        item && item.studentId === studentId && item.councilId === councilId && (
          item.scorerId === scorerId ||
          (assigned.memberEmail && String(item.scorerEmail || item.decidedBy || '').toLowerCase() === String(assigned.memberEmail).toLowerCase()) ||
          (assigned.memberId && item.scorerId === assigned.memberId) ||
          item.slotKey === s.key
        )
      ) || null;
    }
    const isCompleted = (score?.status === 'completed');
    const isScoreAbsent = Boolean(score && (score.isAbsent === true || String(score.value || '').trim().toUpperCase() === 'V'));
    const resolvedNumeric = isScoreAbsent ? null : resolveScoreNumericValue(score, act);

    if (s.type === 'mandatory') {
      mandatoryTotal++;
      if (isCompleted && isScoreAbsent) {
        mandatoryCompleted++;
        mandatoryScores.push({ slotKey: s.key, scorerId, scorerName: assigned.memberName || scorerId, value: null, displayValue: 'V', isAbsent: true });
      } else if (isCompleted && typeof resolvedNumeric === 'number' && !isNaN(resolvedNumeric)) {
        mandatoryCompleted++;
        mandatoryScores.push({ slotKey: s.key, scorerId, scorerName: assigned.memberName || scorerId, value: resolvedNumeric, displayValue: score.value });
      }
    } else if (s.type === 'guest') {
      if (isCompleted && isScoreAbsent) {
        const isIncluded = council.guestInclusion?.[studentId]?.[s.key] !== false;
        if (isIncluded) {
          includedGuestScores.push({ slotKey: s.key, scorerId, scorerName: assigned.memberName || scorerId, value: null, displayValue: 'V', isAbsent: true });
        } else {
          excludedGuestScores.push({ slotKey: s.key, scorerId, scorerName: assigned.memberName || scorerId, value: null, displayValue: 'V', isAbsent: true });
        }
      } else if (isCompleted && typeof resolvedNumeric === 'number' && !isNaN(resolvedNumeric)) {
        const isIncluded = council.guestInclusion?.[studentId]?.[s.key] !== false;
        if (isIncluded) {
          includedGuestScores.push({ slotKey: s.key, scorerId, scorerName: assigned.memberName || scorerId, value: resolvedNumeric, displayValue: score.value });
        } else {
          excludedGuestScores.push({ slotKey: s.key, scorerId, scorerName: assigned.memberName || scorerId, value: resolvedNumeric, displayValue: score.value });
        }
      }
    }
  }

  const mandatoryComplete = (mandatoryTotal > 0 && mandatoryCompleted === mandatoryTotal);
  const allIncludedEntries = [...mandatoryScores, ...includedGuestScores];
  const isAbsent = mandatoryScores.some(s => s.isAbsent)
    || (allIncludedEntries.length > 0 && allIncludedEntries.every(s => s.isAbsent));
  const councilIncludedValues = allIncludedEntries.filter(s => !s.isAbsent && typeof s.value === 'number').map(s => s.value);

  // Include GVHD score in the average for final defense councils (matches Excel: AVERAGE(GVHD, CT, UV, TK))
  const gvhdRawObj = round?.supervisorScores?.[studentId];
  const gvhdNum = (gvhdRawObj && gvhdRawObj.score !== '' && gvhdRawObj.score !== null && gvhdRawObj.score !== undefined && !isNaN(Number(gvhdRawObj.score)))
    ? Number(gvhdRawObj.score)
    : null;
  const includeGvhdInAvg = isFinalDefenseActivity(act) && gvhdNum !== null;
  const allIncluded = includeGvhdInAvg ? [gvhdNum, ...councilIncludedValues] : councilIncludedValues;

  // Retain full IEEE 754 precision!
  const rawAverage = (!isAbsent && allIncluded.length > 0)
    ? (allIncluded.reduce((a, b) => a + b, 0) / allIncluded.length)
    : null;

  const mode = act.scoringConfig?.mode || 'numeric';
  let letterGrade = null;
  let letterLabel = null;
  const hasLetterScores = mandatoryScores.some(s => typeof s.displayValue === 'string' && /[A-DF]/i.test(s.displayValue))
    || includedGuestScores.some(s => typeof s.displayValue === 'string' && /[A-DF]/i.test(s.displayValue));
  if (isAbsent) {
    letterGrade = 'V';
    letterLabel = 'Vắng';
  } else if ((mode === 'letter' || hasLetterScores) && rawAverage !== null) {
    const resolved = resolveNumericToLetter(rawAverage, act);
    if (resolved) {
      letterGrade = resolved.key;
      letterLabel = resolved.label;
    }
  }

  // formattedScore: absent students always show 'V'; in letter mode, official score displays letter grade;
  // in numeric/defense_rubric, displays 2 decimal places.
  let formattedScore = '--';
  if (isAbsent) {
    formattedScore = 'V';
  } else if (rawAverage !== null) {
    if (mode === 'letter' || hasLetterScores) {
      formattedScore = letterGrade || '--';
    } else {
      formattedScore = rawAverage.toFixed(2);
    }
  }

  return {
    studentId,
    mode,
    isAbsent,
    isComplete: mandatoryComplete,
    mandatoryTotal,
    mandatoryCompleted,
    mandatoryComplete,
    score: rawAverage,
    gvhdScore: gvhdNum,
    includesGvhdInAvg: includeGvhdInAvg,
    formattedScore,
    formattedNumericScore: rawAverage !== null ? rawAverage.toFixed(2) : '--',
    letterGrade,
    letterLabel,
    mandatoryScores,
    includedGuestScores,
    excludedGuestScores,
    allScoresCount: isAbsent ? allIncludedEntries.filter(s => s.isAbsent).length : allIncluded.length
  };
}

window.finalizeCouncilSession = async function() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council || !act) return;

  if (!auth.isAdmin && !auth.isChair) {
    showToast('Chỉ Chủ tịch Hội đồng hoặc Quản trị viên mới có quyền chốt điểm Hội đồng!', 'error');
    return;
  }

  // Verification: all mandatory scorers must have completed scores for all students
  const reqSlots = getRequiredScorers(council, act);
  const assignments = (act.councilStudentAssignments || []).filter(a => a.councilId === councilId);

  const missingStudents = [];
  for (const asgn of assignments) {
    const sId = asgn.studentId;
    let missingForStudent = false;
    for (const s of reqSlots) {
      const assignedMem = council.membersBySlot?.[s.key];
      const scorerId = getCouncilMemberScorerId(assignedMem);
      if (scorerId) {
        const k = `${activityId}_${councilId}_${sId}_${scorerId}`;
        const sc = state.councilScores?.[k] || targetRound?.councilScores?.[k];
        if (sc?.status !== 'completed') {
          missingForStudent = true;
          break;
        }
      } else {
        missingForStudent = true;
        break;
      }
    }
    if (missingForStudent) {
      missingStudents.push(sId);
    }
  }

  if (missingStudents.length > 0) {
    const confirmMissing = await showConfirm(
      'Chốt điểm Hội đồng',
      `Còn ${missingStudents.length} sinh viên chưa hoàn tất đủ phiếu chấm của tất cả thành viên bắt buộc (ví dụ có thành viên vắng mặt). Bạn có chắc chắn muốn khóa và chốt điểm chính thức cho toàn bộ ${assignments.length} sinh viên của Hội đồng "${council.name}" với các phiếu chấm hiện có?`,
      { confirmText: 'Xác nhận Khóa & Chốt điểm', danger: true }
    );
    if (!confirmMissing) return;
  } else {
    const confirmed = await showConfirm(
      'Chốt điểm Hội đồng',
      `Xác nhận khóa và chốt điểm chính thức cho toàn bộ ${assignments.length} sinh viên của Hội đồng "${council.name}"?`,
      { confirmText: 'Khóa & Chốt điểm', danger: false }
    );
    if (!confirmed) return;
  }

  council.finalDefenseScores = council.finalDefenseScores || {};
  for (const asgn of assignments) {
    const sId = asgn.studentId;
    const official = getOfficialDefenseScore(sId, council, act, targetRound);
    council.finalDefenseScores[sId] = {
      score: official.score,
      letterGrade: official.letterGrade,
      letterLabel: official.letterLabel,
      formattedScore: official.formattedScore,
      isAbsent: Boolean(official.isAbsent),
      completedScoresCount: official.allScoresCount,
      finalizedAt: new Date().toISOString()
    };
  }

  council.status = 'finalized';
  council.finalizedAt = new Date().toISOString();
  council.finalizedBy = getEffectiveActor().email || 'admin';

  // If this activity corresponds to a progress review (Duyệt 1/2/3), also sync to progressReviews map
  const actTitle = String(act.title || '');
  const progressMatch = actTitle.match(/(?:duyệt|duyet)\s*(?:đồ\s*án|do\s*an)?\s*(?:tốt\s*nghiệp|tot\s*nghiep)?\s*(?:đợt|dot)?\s*([1-3])/i);
  if (progressMatch) {
    const phase = progressMatch[1];
    targetRound.progressReviews = targetRound.progressReviews || {};
    targetRound.progressReviews['duyet_' + phase] = targetRound.progressReviews['duyet_' + phase] || {};
    for (const asgn of assignments) {
      const sId = asgn.studentId;
      const fin = council.finalDefenseScores[sId];
      if (fin && (fin.score !== null || fin.letterGrade !== null || fin.isAbsent)) {
        const isFinAbsent = Boolean(fin.isAbsent) || String(fin.letterGrade || '').trim().toUpperCase() === 'V';
        const isFinPassed = isFinAbsent
          ? false
          : (typeof window.isProgressReviewPassed === 'function'
            ? window.isProgressReviewPassed(fin.letterGrade, fin.score)
            : ((fin.score !== null && fin.score >= 7.0) || (fin.letterGrade && !['C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'V'].includes(String(fin.letterGrade).trim().toUpperCase()))));
        targetRound.progressReviews['duyet_' + phase][sId] = {
          roundId: targetRound.id,
          studentId: sId,
          phase,
          score: fin.score,
          letterGrade: fin.letterGrade,
          letterLabel: fin.letterLabel,
          isAbsent: isFinAbsent,
          status: isFinAbsent ? 'absent' : (isFinPassed ? 'passed' : 'failed'),
          councilId: council.id,
          councilName: council.name,
          finalizedAt: council.finalizedAt,
          updatedAt: council.finalizedAt
        };
      }
    }
  }

  await persistActivityCouncilChanges(targetRound);
  renderCouncilWorkspaceFull();
  showToast(`✓ Đã chốt điểm Hội đồng "${council.name}" thành công! Kết quả chính thức đã được ghi nhận.`, 'success');
};

window.openReopenCouncilModal = function() {
  const { auth } = state.activeCouncilWorkspace || {};
  if (!auth || !auth.isAdmin) {
    showToast('Chỉ Quản trị viên mới có quyền mở lại Hội đồng đã chốt điểm!', 'error');
    return;
  }
  document.getElementById('reopen-council-reason').value = '';
  document.getElementById('modal-reopen-council')?.classList.remove('hidden');
};

window.closeReopenCouncilModal = function() {
  document.getElementById('modal-reopen-council')?.classList.add('hidden');
};

window.confirmReopenCouncil = async function() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!auth || !auth.isAdmin) {
    showToast('Chỉ Quản trị viên mới có quyền mở lại Hội đồng!', 'error');
    return;
  }

  const reason = document.getElementById('reopen-council-reason')?.value?.trim();
  if (!reason) {
    showToast('Vui lòng nhập lý do mở lại Hội đồng!', 'warning');
    return;
  }

  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council) return;

  council.status = 'ended';
  council.auditLogs = council.auditLogs || [];
  council.auditLogs.unshift({
    id: 'audit_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    action: 'reopen_council',
    councilId,
    reason,
    adjustedById: state.user?.uid || state.user?.email,
    adjustedByName: state.user?.displayName || 'Quản trị viên',
    adjustedByRole: 'admin',
    createdAt: new Date().toISOString()
  });

  await persistActivityCouncilChanges(targetRound);
  closeReopenCouncilModal();
  renderCouncilWorkspaceFull();
  showToast(`Đã mở lại Hội đồng "${council.name}". Trạng thái: Đã kết thúc (chưa chốt).`, 'info');
};

window.renderPostCouncilSection = function() {
  const container = document.getElementById('cws-post-council-section');
  if (!container) return;

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council || !act) {
    container.classList.add('hidden');
    return;
  }

  const isAdmin = Boolean(auth?.isAdmin);
  const isChair = Boolean(auth?.isChair);
  const isSecretary = Boolean(auth?.isSecretary);
  const isEndedOrFinalized = (council.status === 'ended' || council.status === 'finalized' || council.status === 'completed');

  // Unified board is visible to Admin, Council Chair, and (once ended/finalized) Council Secretary
  if (!isAdmin && !isChair && !(isSecretary && isEndedOrFinalized)) {
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  const canCalibrate = Boolean(isAdmin || isChair);
  // Admin and Chair see raw/draft numbers at all times. Secretary sees raw numbers once session is ended/finalized.
  const canViewRawScores = isAdmin || isChair || isEndedOrFinalized;
  const mode = act.scoringConfig?.mode || 'numeric';
  const showDefenseExtraCols = isFinalDefenseActivity(act);

  const assignments = (act.councilStudentAssignments || [])
    .filter(a => a.councilId === councilId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const membersBySlot = council.membersBySlot || {};
  const slots = getCouncilMemberSlots(council, act).filter(s => {
    const assigned = membersBySlot[s.key];
    return assigned && (assigned.canScore !== undefined ? assigned.canScore !== false : s.canScore !== false);
  });

  const rowsHtml = assignments.map(asgn => {
    const sid = asgn.studentId;
    const sObj = findStudentInRound(sid);
    const sName = sObj?.fullName || sObj?.studentName || sid;
    const official = getOfficialDefenseScore(sid, council, act, targetRound);

    let totalCompletedVal = 0;
    let completedCount = 0;

    const cellsHtml = slots.map(s => {
      const assigned = membersBySlot[s.key];
      const scorerId = getCouncilMemberScorerId(assigned);
      const scoreKey = scorerId ? `${activityId}_${councilId}_${sid}_${scorerId}` : null;
      const emailKey = assigned?.memberEmail
        ? `${activityId}_${councilId}_${sid}_${String(assigned.memberEmail).toLowerCase().trim()}` : null;
      const memberIdKey = assigned?.memberId
        ? `${activityId}_${councilId}_${sid}_${String(assigned.memberId).trim()}` : null;
      let score = (scoreKey ? state.councilScores?.[scoreKey] : null)
        || (emailKey ? state.councilScores?.[emailKey] : null)
        || (memberIdKey ? state.councilScores?.[memberIdKey] : null)
        || (scoreKey ? targetRound?.councilScores?.[scoreKey] : null)
        || (emailKey ? targetRound?.councilScores?.[emailKey] : null)
        || (memberIdKey ? targetRound?.councilScores?.[memberIdKey] : null)
        || (scoreKey ? targetRound?.councilRubricScores?.[scoreKey] : null)
        || (emailKey ? targetRound?.councilRubricScores?.[emailKey] : null)
        || null;

      if (!score && state.councilScores) {
        score = Object.values(state.councilScores).find(item =>
          item && item.studentId === sid && item.councilId === councilId && (
            item.scorerId === scorerId ||
            (assigned?.memberEmail && String(item.scorerEmail || item.decidedBy || '').toLowerCase() === String(assigned.memberEmail).toLowerCase()) ||
            (assigned?.memberId && item.scorerId === assigned.memberId) ||
            item.slotKey === s.key
          )
        ) || null;
      }

      if (!assigned) {
        return '<td class="p-2 text-center text-slate-300 font-mono text-[11px]">—</td>';
      }

      if (score?.status === 'completed') {
        completedCount++;
        if (mode === 'numeric') {
          totalCompletedVal += Number(score.value || 0);
        } else {
          const numVal = resolveScoreNumericValue(score, act);
          if (typeof numVal === 'number' && !isNaN(numVal)) {
            totalCompletedVal += numVal;
          }
        }
      }

      // 1. PRIVACY PRESERVED: Chair during live active/preparing session
      if (!canViewRawScores) {
        if (score?.status === 'completed') {
          return '<td class="p-2 text-center"><span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">✓ Đã chấm</span></td>';
        } else if (score?.status === 'draft') {
          return '<td class="p-2 text-center"><span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">● Có điểm nháp</span></td>';
        }
        return '<td class="p-2 text-center text-slate-300 font-mono text-[11px]">Chưa chấm</td>';
      }

      // 2. DETAILED SCORES: Admin at all times OR Chair/Secretary when ended/finalized
      if (score?.status === 'completed') {
        const isGuest = (s.type === 'guest');
        const isIncluded = isGuest ? (council.guestInclusion?.[sid]?.[s.key] !== false) : true;
        const subText = (mode === 'letter') ? (() => {
          const numVal = resolveScoreNumericValue(score, act);
          return (typeof numVal === 'number' && !isNaN(numVal)) ? `<div class="text-[9px] text-slate-400 font-normal">(${numVal}đ)</div>` : '';
        })() : '';

        return `
          <td class="p-2 text-center">
            <div class="flex flex-col items-center gap-0.5">
              <span class="font-mono font-bold text-xs ${isGuest && !isIncluded ? 'line-through text-slate-400' : 'text-slate-900'}">
                ${score.value}${subText}
              </span>
              ${canCalibrate && isEndedOrFinalized && isGuest ? `
                <button type="button" onclick="toggleGuestInclusion('${sid}', '${s.key}', ${!isIncluded})" class="px-1.5 py-0.2 rounded text-[9px] font-black border transition-colors ${isIncluded ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-slate-100 text-slate-500 border-slate-300'}">
                  ${isIncluded ? 'LẤY' : 'BỎ'}
                </button>
              ` : ''}
              ${canCalibrate && isEndedOrFinalized ? `
                <button type="button" onclick="openScoreCalibrationModal('${sid}', '${scorerId}', '${s.key}')" class="text-[10px] text-indigo-600 hover:underline font-bold mt-0.5" title="Hiệu chỉnh điểm">
                  Hiệu chỉnh
                </button>
              ` : ''}
            </div>
          </td>
        `;
      } else if (score?.status === 'draft') {
        const canEnterForMissing = isAdmin || (canCalibrate && isEndedOrFinalized);
        return `
          <td class="p-2 text-center font-mono text-amber-600 text-[10px]">
            <div class="flex flex-col items-center gap-0.5">
              <span>● ${score.value !== '' && score.value !== undefined ? score.value : 'Nháp'} <span class="text-[9px]">(nháp)</span></span>
              ${canEnterForMissing && scorerId ? `
                <button type="button" onclick="openScoreCalibrationModal('${sid}', '${scorerId}', '${s.key}')" class="text-[10px] text-indigo-600 hover:underline font-bold mt-0.5" title="Nhập / chốt điểm thay GV">
                  Nhập điểm
                </button>
              ` : ''}
            </div>
          </td>
        `;
      }

      const canEnterForMissing = isAdmin || (canCalibrate && isEndedOrFinalized);
      if (canEnterForMissing && scorerId) {
        return `
          <td class="p-2 text-center">
            <div class="flex flex-col items-center gap-0.5">
              <span class="text-slate-400 font-mono text-[11px]">Chưa chấm</span>
              <button type="button" onclick="openScoreCalibrationModal('${sid}', '${scorerId}', '${s.key}')" class="text-[10px] text-indigo-600 hover:underline font-bold mt-0.5" title="Admin nhập điểm thay GV chưa chấm">
                Nhập điểm
              </button>
            </div>
          </td>
        `;
      }
      return '<td class="p-2 text-center text-slate-400 font-mono text-[11px]">Chưa chấm</td>';
    }).join('');

    // Summary / Official Column
    let summaryColumnHtml = '';
    if (isEndedOrFinalized) {
      if (official.isAbsent) {
        summaryColumnHtml = `
          <td class="p-2 text-center bg-rose-50/60">
            <div class="flex flex-col items-center">
              <span class="inline-flex items-center justify-center px-3 py-1 rounded-lg text-base font-black bg-rose-100 text-rose-800 border border-rose-300 shadow-xs">V</span>
              <span class="text-[10px] text-rose-600 font-semibold mt-0.5">Vắng</span>
            </div>
          </td>
        `;
      } else if (mode === 'letter') {
        const letterHtml = official.letterGrade
          ? `<div class="flex flex-col items-center">
               <span class="inline-flex items-center justify-center px-3 py-1 rounded-lg text-base font-black bg-indigo-100 text-indigo-900 border border-indigo-200 shadow-xs">
                 ${official.letterGrade}
               </span>
               <span class="text-[10px] text-slate-500 font-normal mt-0.5" title="Điểm trung bình quy đổi">
                 (Tham khảo: ${official.formattedNumericScore}đ)
               </span>
             </div>`
          : `<span class="text-slate-400 font-mono text-xs">--</span>`;
        summaryColumnHtml = `
          <td class="p-2 text-center ${official.isComplete ? 'bg-indigo-50/50' : 'bg-amber-50/50'}">
            ${letterHtml}
          </td>
        `;
      } else {
        summaryColumnHtml = `
          <td class="p-2 text-center font-mono font-black text-sm ${official.isComplete ? 'text-indigo-900 bg-indigo-50/50' : 'text-amber-700 bg-amber-50/50'}">
            ${official.formattedScore}
          </td>
        `;
      }
    } else {
      if (isAdmin) {
        let liveSummary = '--';
        if (completedCount > 0) {
          const rawAvg = totalCompletedVal / completedCount;
          if (mode === 'letter') {
            const liveResolved = resolveNumericToLetter(rawAvg, act);
            const liveLetter = liveResolved?.key || '--';
            liveSummary = `
              <div class="flex flex-col items-center">
                <span class="inline-flex items-center justify-center px-2 py-0.5 rounded text-sm font-black bg-indigo-50 text-indigo-800 border border-indigo-200">
                  ${liveLetter}
                </span>
                <span class="text-[10px] text-slate-400 font-normal mt-0.5">
                  (${rawAvg.toFixed(2)}đ · ${completedCount}/${slots.length})
                </span>
              </div>
            `;
          } else {
            const avg = rawAvg.toFixed(2);
            liveSummary = `<strong class="text-slate-900">${avg}</strong> <span class="text-[10px] text-slate-400">(${completedCount}/${slots.length})</span>`;
          }
        }
        summaryColumnHtml = `<td class="p-2 text-center font-mono font-semibold">${liveSummary}</td>`;
      } else {
        // Chair during active session
        summaryColumnHtml = `
          <td class="p-2 text-center">
            <span class="font-bold text-xs ${completedCount === slots.length && slots.length > 0 ? 'text-emerald-700 font-black' : 'text-slate-700'}">
              ${completedCount}/${slots.length} hoàn thành
            </span>
          </td>
        `;
      }
    }

    let extraDefenseCellsHtml = '';
    if (showDefenseExtraCols) {
      const gvhdVal = targetRound?.supervisorScores?.[sid]?.score;
      const tmHdVal = targetRound?.thesisScores?.[sid]?.hd?.score;
      const tmPbVal = targetRound?.thesisScores?.[sid]?.pb?.score;
      const fmtVal = (v) => (v !== undefined && v !== null && v !== '' && !isNaN(Number(v))) ? Number(v) : '';
      if (isAdmin) {
        extraDefenseCellsHtml = `
          <td class="p-1.5 text-center bg-emerald-50/40">
            <input type="number" min="0" max="10" step="0.1" value="${fmtVal(gvhdVal)}" placeholder="--"
              aria-label="Điểm GVHD (Thiết kế) của ${escapeHtml(sName)}"
              onchange="saveInlineAdminDefenseComponentScore('${roundId}', '${sid}', 'gvhd', this.value)"
              class="w-16 p-1 text-center font-mono font-bold text-xs border border-emerald-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500">
          </td>
          <td class="p-1.5 text-center bg-sky-50/40">
            <input type="number" min="0" max="10" step="0.1" value="${fmtVal(tmHdVal)}" placeholder="--"
              aria-label="Điểm TM GVHD của ${escapeHtml(sName)}"
              onchange="saveInlineAdminDefenseComponentScore('${roundId}', '${sid}', 'tm_hd', this.value)"
              class="w-16 p-1 text-center font-mono font-bold text-xs border border-sky-300 rounded-lg bg-white focus:ring-2 focus:ring-sky-500">
          </td>
          <td class="p-1.5 text-center bg-violet-50/40">
            <input type="number" min="0" max="10" step="0.1" value="${fmtVal(tmPbVal)}" placeholder="--"
              aria-label="Điểm TM GVPB của ${escapeHtml(sName)}"
              onchange="saveInlineAdminDefenseComponentScore('${roundId}', '${sid}', 'tm_pb', this.value)"
              class="w-16 p-1 text-center font-mono font-bold text-xs border border-violet-300 rounded-lg bg-white focus:ring-2 focus:ring-violet-500">
          </td>
        `;
      } else {
        extraDefenseCellsHtml = `
          <td class="p-2 text-center font-mono font-bold text-xs bg-emerald-50/30">${fmtVal(gvhdVal) !== '' ? fmtVal(gvhdVal) : '--'}</td>
          <td class="p-2 text-center font-mono font-bold text-xs bg-sky-50/30">${fmtVal(tmHdVal) !== '' ? fmtVal(tmHdVal) : '--'}</td>
          <td class="p-2 text-center font-mono font-bold text-xs bg-violet-50/30">${fmtVal(tmPbVal) !== '' ? fmtVal(tmPbVal) : '--'}</td>
        `;
      }
    }

    return `
      <tr class="hover:bg-amber-50/30 transition-colors">
        <td class="p-2 text-center font-mono font-bold text-slate-400">#${asgn.order || '--'}</td>
        <td class="p-2 font-mono font-bold text-slate-900 whitespace-nowrap">${sid}</td>
        <td class="p-2 font-bold text-slate-800 whitespace-nowrap">${sName}</td>
        ${showDefenseExtraCols ? extraDefenseCellsHtml : ''}
        ${cellsHtml}
        ${summaryColumnHtml}
      </tr>
    `;
  }).join('');

  // Title & Header info based on role & session state
  let boardTitle = canCalibrate
    ? '⚖️ Bảng Hiệu chỉnh & Tính điểm Bảo vệ Chính thức (Chủ tịch / Quản trị viên)'
    : '📋 Bảng Tổng hợp Điểm Bảo vệ Hội đồng (Thư ký)';
  let boardSubtitle = canCalibrate
    ? 'Chủ tịch có quyền hiệu chỉnh điểm, quyết định LẤY / BỎ điểm Khách mời và tải Excel bảng điểm.'
    : 'Thư ký xem bảng tổng hợp điểm các thành viên và tải Excel bảng điểm sau khi kết thúc hội đồng.';
  let badgeText = council.status === 'finalized' ? 'Đã chốt điểm' : 'Sẵn sàng chốt';
  let badgeClass = 'bg-amber-200 text-amber-900';

  if (!isEndedOrFinalized) {
    if (isAdmin) {
      boardTitle = '🛡️ Bảng Theo dõi Điểm & Trạng thái Hội đồng (Live Monitor)';
      boardSubtitle = 'Quản trị viên theo dõi live điểm thành viên nhập (bao gồm bản nháp) theo thời gian thực.';
      badgeText = '● Real-time Live';
      badgeClass = 'bg-indigo-600 text-white animate-pulse';
    } else {
      boardTitle = '⚖️ Bảng Theo dõi Tiến độ Chấm điểm Hội đồng (Chủ tịch)';
      boardSubtitle = 'Theo dõi tiến độ chấm (bao gồm điểm nháp) của thành viên. Điểm chi tiết hiển thị khi kết thúc hội đồng.';
      badgeText = '● Đang diễn ra';
      badgeClass = 'bg-emerald-600 text-white';
    }
  }

  const finalHeaderTitle = isEndedOrFinalized ? 'ĐIỂM CHÍNH THỨC' : (isAdmin ? 'TỔNG HỢP LIVE' : 'TIẾN ĐỘ CHẤM');
  const showExcelExportBtn = Boolean(isAdmin || (isEndedOrFinalized && (isChair || isSecretary)));

  container.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-2">
      <div>
        <h4 class="font-black text-xs text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
          ${boardTitle}
        </h4>
        <p class="text-[11px] text-amber-800 mt-0.5">${boardSubtitle}</p>
      </div>
      <div class="flex items-center gap-2">
        ${showExcelExportBtn ? `
          <button type="button" onclick="exportCouncilScoresExcel()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer" title="Tải file Excel bảng điểm Hội đồng">
            <span>📊 Tải Excel điểm</span>
          </button>
        ` : ''}
        <span class="badge ${badgeClass} font-bold text-[10px]">${badgeText}</span>
      </div>
    </div>

    <div class="overflow-x-auto">
      <table class="w-full text-xs text-left border-collapse bg-white rounded-xl overflow-hidden shadow-xs border border-amber-200">
        <thead class="bg-amber-100/70 text-amber-950 border-b border-amber-200 font-bold">
          <tr>
            <th class="p-2 text-center">#</th>
            <th class="p-2">MSSV</th>
            <th class="p-2">Họ và tên</th>
            ${showDefenseExtraCols ? `
              <th class="p-2 text-center whitespace-nowrap bg-emerald-100/70 text-emerald-950" title="Điểm Thiết kế của GVHD (tính TBC cùng Hội đồng)">GVHD (TK)</th>
              <th class="p-2 text-center whitespace-nowrap bg-sky-100/70 text-sky-950" title="Điểm cuốn Thuyết minh của GVHD">TM GVHD</th>
              <th class="p-2 text-center whitespace-nowrap bg-violet-100/70 text-violet-950" title="Điểm cuốn Thuyết minh của GVPB">TM GVPB</th>
            ` : ''}
            ${slots.map(s => `<th class="p-2 text-center whitespace-nowrap"><span class="block">${escapeHtml(s.label || s.name || s.key)} ${s.type === 'guest' ? '<span class="text-indigo-600 font-normal">(Khách)</span>' : ''}</span><span class="block text-[10px] font-medium text-slate-600">${escapeHtml(membersBySlot[s.key]?.memberName || membersBySlot[s.key]?.name || '')}</span></th>`).join('')}
            <th class="p-2 text-center whitespace-nowrap bg-indigo-100/80 text-indigo-950">${finalHeaderTitle}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
};

window.saveInlineAdminDefenseComponentScore = async function(roundId, studentId, field, rawVal) {
  if (!state.isAdmin) {
    showToast('Chỉ Quản trị viên mới có quyền nhập điểm GVHD / Thuyết minh!', 'error');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  if (!targetRound || !studentId) return;

  const trimmed = String(rawVal ?? '').trim();
  const isClear = trimmed === '';
  const numVal = isClear ? null : Number(trimmed);
  if (!isClear && (isNaN(numVal) || numVal < 0 || numVal > 10)) {
    showToast('Điểm phải nằm trong khoảng từ 0 đến 10!', 'warning');
    return;
  }

  const nowIso = new Date().toISOString();
  const actor = typeof getEffectiveActor === 'function' ? getEffectiveActor() : {};
  const scorerEmail = String(actor.email || '').toLowerCase().trim();
  const actorName = actor.displayName || 'Quản trị viên';
  const sObj = typeof findStudentInRound === 'function' ? findStudentInRound(studentId) : null;
  const officialGvhdName = (field === 'gvhd' || field === 'tm_hd') && typeof window.resolveStudentSupervisorName === 'function'
    ? await window.resolveStudentSupervisorName(roundId, studentId, sObj)
    : '';
  const scorerName = (field === 'gvhd' || field === 'tm_hd')
    ? (officialGvhdName || '')
    : actorName;

  let fieldPath = '';
  let payload = null;
  if (field === 'gvhd') {
    fieldPath = `supervisorScores.${studentId}`;
    payload = isClear ? null : {
      studentId,
      score: numVal,
      status: 'completed',
      scorerEmail,
      scorerName,
      enteredByAdmin: true,
      enteredByAdminEmail: scorerEmail,
      updatedAt: nowIso
    };
    targetRound.supervisorScores = targetRound.supervisorScores || {};
    if (isClear) delete targetRound.supervisorScores[studentId];
    else targetRound.supervisorScores[studentId] = payload;
  } else if (field === 'tm_hd' || field === 'tm_pb') {
    const subKey = field === 'tm_hd' ? 'hd' : 'pb';
    fieldPath = `thesisScores.${studentId}.${subKey}`;
    payload = isClear ? null : {
      studentId,
      score: numVal,
      status: 'completed',
      scorerEmail,
      scorerName,
      enteredByAdmin: true,
      enteredByAdminEmail: scorerEmail,
      updatedAt: nowIso
    };
    targetRound.thesisScores = targetRound.thesisScores || {};
    targetRound.thesisScores[studentId] = targetRound.thesisScores[studentId] || {};
    if (isClear) delete targetRound.thesisScores[studentId][subKey];
    else targetRound.thesisScores[studentId][subKey] = payload;
  } else {
    return;
  }

  try {
    const roundRef = doc(db, 'graduationRounds', roundId);
    await updateDoc(roundRef, { [fieldPath]: payload });
    const labelMap = { gvhd: 'GVHD (TK)', tm_hd: 'TM GVHD', tm_pb: 'TM GVPB' };
    showToast(`✓ Đã lưu ${labelMap[field]} cho ${studentId}${isClear ? ' (đã xóa)' : `: ${numVal}`}`, 'success');
    if (typeof window.renderPostCouncilSection === 'function') window.renderPostCouncilSection();
  } catch (err) {
    console.error('saveInlineAdminDefenseComponentScore error:', err);
    showToast('Không lưu được điểm: ' + (err?.message || err?.code || 'Lỗi không xác định'), 'error');
  }
};

window.toggleCalibrationAbsent = function(isAbsent) {
  const wrap = document.getElementById('calib-score-input-wrap');
  const numInput = document.getElementById('calib-new-val');
  const letterSelect = document.getElementById('calib-letter-select');
  if (wrap) wrap.classList.toggle('opacity-50', Boolean(isAbsent));
  if (numInput) numInput.disabled = Boolean(isAbsent);
  if (letterSelect) letterSelect.disabled = Boolean(isAbsent);
};

window.openScoreCalibrationModal = function(studentId, scorerId, slotKey) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council) return;

  if (!auth.isAdmin && !auth.isChair) {
    showToast('Chỉ Chủ tịch Hội đồng hoặc Quản trị viên mới có quyền hiệu chỉnh điểm!', 'error');
    return;
  }

  if (council.status === 'finalized' && !auth.isAdmin) {
    showToast('Hội đồng đã chốt điểm, chỉ Quản trị viên mới có thể điều chỉnh!', 'warning');
    return;
  }

  const sObj = findStudentInRound(studentId);
  const sName = sObj?.fullName || sObj?.studentName || studentId;
  const assigned = council.membersBySlot?.[slotKey];
  const scoreKey = `${activityId}_${councilId}_${studentId}_${scorerId}`;
  const emailKey = assigned?.memberEmail
    ? `${activityId}_${councilId}_${studentId}_${String(assigned.memberEmail).toLowerCase().trim()}` : null;
  const score = state.councilScores?.[scoreKey] || (emailKey ? state.councilScores?.[emailKey] : null) || null;
  const isExistingCompleted = score?.status === 'completed';
  const curVal = (score?.value !== undefined && score.value !== null) ? String(score.value).trim() : '';
  const isCurrentlyAbsent = curVal.toUpperCase() === 'V' || score?.isAbsent === true;
  const mode = act.scoringConfig?.mode || 'numeric';

  const titleEl = document.getElementById('calib-modal-title');
  if (titleEl) {
    titleEl.textContent = isExistingCompleted
      ? 'Hiệu chỉnh Điểm Sau Hội đồng'
      : 'Nhập Điểm Thay Thành Viên Hội đồng';
  }
  document.getElementById('calib-student-id').value = studentId;
  document.getElementById('calib-scorer-id').value = scorerId;
  document.getElementById('calib-slot-key').value = slotKey;
  document.getElementById('calib-student-meta').textContent = `Sinh viên: ${sName} (${studentId})`;
  document.getElementById('calib-scorer-info').textContent = `${assigned?.memberName || scorerId} (${assigned?.role || slotKey})`;
  document.getElementById('calib-current-val').textContent = isCurrentlyAbsent ? 'V (Vắng mặt)' : (curVal || 'Chưa chấm');

  const absentChk = document.getElementById('calib-is-absent');
  if (absentChk) absentChk.checked = isCurrentlyAbsent;

  const numWrap = document.getElementById('calib-numeric-wrap');
  const letterWrap = document.getElementById('calib-letter-wrap');
  const labelEl = document.getElementById('calib-new-val-label');
  const numInput = document.getElementById('calib-new-val');
  const letterSelect = document.getElementById('calib-letter-select');

  if (mode === 'letter') {
    if (numWrap) numWrap.classList.add('hidden');
    if (letterWrap) letterWrap.classList.remove('hidden');
    if (labelEl) labelEl.innerHTML = 'Điểm chữ mới <span class="text-rose-500">*</span>';
    if (letterSelect) {
      const rawOpts = (Array.isArray(act?.scoringConfig?.letterOptions) && act.scoringConfig.letterOptions.length > 0)
        ? act.scoringConfig.letterOptions
        : (typeof DEFAULT_LETTER_GRADE_SCALE !== 'undefined' ? DEFAULT_LETTER_GRADE_SCALE : (window.DEFAULT_LETTER_GRADE_SCALE || []));
      const filteredOpts = rawOpts.filter(o => String(o.key || o.code || '').trim().toUpperCase() !== 'V');
      letterSelect.innerHTML = `<option value="">-- Chọn điểm chữ --</option>` + filteredOpts.map(o => {
        const code = String(o.key || o.code || '').trim();
        const num = (typeof o.numericValue === 'number' && !isNaN(o.numericValue)) ? ` (${o.numericValue}đ)` : '';
        return `<option value="${escapeHtml(code)}">${escapeHtml(code)}${num}</option>`;
      }).join('');
      letterSelect.value = isCurrentlyAbsent ? '' : curVal;
    }
  } else {
    if (numWrap) numWrap.classList.remove('hidden');
    if (letterWrap) letterWrap.classList.add('hidden');
    if (labelEl) labelEl.innerHTML = 'Điểm mới sau hiệu chỉnh (0 – 10) <span class="text-rose-500">*</span>';
    if (numInput) numInput.value = isCurrentlyAbsent ? '' : curVal;
  }

  window.toggleCalibrationAbsent(isCurrentlyAbsent);
  const reasonEl = document.getElementById('calib-reason');
  if (reasonEl) {
    reasonEl.value = '';
    reasonEl.placeholder = isExistingCompleted
      ? 'Ghi rõ lý do điều chỉnh điểm sau thảo luận hội đồng...'
      : 'Ghi rõ lý do Admin nhập điểm thay (VD: GV chưa kịp chấm)...';
  }

  document.getElementById('modal-score-calibration')?.classList.remove('hidden');
};

window.closeScoreCalibrationModal = function() {
  document.getElementById('modal-score-calibration')?.classList.add('hidden');
};

window.saveScoreCalibration = async function() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council) return;

  if (!auth.isAdmin && !auth.isChair) {
    showToast('Chỉ Chủ tịch Hội đồng hoặc Quản trị viên mới có quyền hiệu chỉnh điểm!', 'error');
    return;
  }

  if (council.status === 'finalized' && !auth.isAdmin) {
    showToast('Hội đồng đã chốt điểm, chỉ Quản trị viên mới có thể điều chỉnh!', 'warning');
    return;
  }

  const studentId = document.getElementById('calib-student-id')?.value;
  const scorerId = document.getElementById('calib-scorer-id')?.value;
  const slotKey = document.getElementById('calib-slot-key')?.value;
  const isAbsentChecked = Boolean(document.getElementById('calib-is-absent')?.checked);
  const mode = act.scoringConfig?.mode || 'numeric';
  const newValStr = isAbsentChecked
    ? 'V'
    : (mode === 'letter'
      ? (document.getElementById('calib-letter-select')?.value ?? document.getElementById('calib-new-val')?.value)
      : document.getElementById('calib-new-val')?.value);
  const reason = document.getElementById('calib-reason')?.value?.trim();

  let newVal = newValStr;
  let numericVal = null;

  if (isAbsentChecked) {
    newVal = 'V';
    numericVal = null;
  } else if (mode === 'letter') {
    if (String(newValStr || '').trim().toUpperCase() === 'V') {
      newVal = 'V';
      numericVal = null;
    } else {
      const rawOpts = (Array.isArray(act?.scoringConfig?.letterOptions) && act.scoringConfig.letterOptions.length > 0)
        ? act.scoringConfig.letterOptions
        : (typeof DEFAULT_LETTER_GRADE_SCALE !== 'undefined' ? DEFAULT_LETTER_GRADE_SCALE : (window.DEFAULT_LETTER_GRADE_SCALE || []));
      const opt = rawOpts.find(o => String(o.key).trim().toUpperCase() === String(newValStr).trim().toUpperCase() || String(o.code).trim().toUpperCase() === String(newValStr).trim().toUpperCase());
      if (opt) {
        newVal = opt.key || opt.code;
        numericVal = opt.numericValue;
      } else if (!isNaN(Number(newValStr))) {
        const resolved = resolveNumericToLetter(Number(newValStr), act);
        if (resolved) {
          newVal = resolved.key;
          numericVal = resolved.numericValue;
        } else {
          showToast('Vui lòng nhập mức điểm chữ hợp lệ (ví dụ: A, B, C, V...)!', 'warning');
          return;
        }
      } else {
        showToast('Mức điểm chữ không hợp lệ trong thang điểm của đợt duyệt!', 'warning');
        return;
      }
    }
  } else {
    if (newValStr === '' || newValStr === null || isNaN(Number(newValStr))) {
      showToast('Vui lòng nhập điểm mới hợp lệ (0 – 10)!', 'warning');
      return;
    }
    newVal = Number(newValStr);
    numericVal = newVal;
    if (newVal < 0 || newVal > 10) {
      showToast('Điểm hiệu chỉnh phải từ 0 đến 10!', 'warning');
      return;
    }
  }

  if (!reason) {
    showToast('Vui lòng nhập lý do hiệu chỉnh điểm bắt buộc!', 'warning');
    return;
  }

  const scoreKey = `${activityId}_${councilId}_${studentId}_${scorerId}`;
  const existing = state.councilScores?.[scoreKey] || {};
  const oldVal = existing.value !== undefined ? existing.value : null;

  const assigned = council.membersBySlot?.[slotKey];
  const sObj = findStudentInRound(studentId);
  const sName = sObj?.fullName || sObj?.studentName || studentId;

  const isNewAbsent = isAbsentChecked || String(newVal || '').trim().toUpperCase() === 'V';
  // Update score record
  const updatedScore = {
    ...existing,
    roundId,
    activityId,
    councilId,
    studentId,
    scorerId,
    scorerEmail: existing.scorerEmail || (assigned?.memberEmail ? String(assigned.memberEmail).toLowerCase().trim() : ''),
    scorerName: existing.scorerName || assigned?.memberName || scorerId,
    slotKey,
    value: newVal,
    isAbsent: isNewAbsent,
    ...(mode === 'letter' ? { selectedLetterCode: newVal, selectedLetterNumericValue: numericVal, numericValue: numericVal } : { numericValue: numericVal }),
    status: 'completed',
    adjusted: true,
    enteredByAdmin: existing.enteredByAdmin || auth.isAdmin,
    adjustments: [
      ...(existing.adjustments || []),
      {
        originalValue: oldVal,
        newValue: newVal,
        adjustedById: getEffectiveActor().uid || getEffectiveActor().email,
        adjustedByName: getEffectiveActor().displayName || (auth.isAdmin ? 'Quản trị viên' : 'Chủ tịch HĐ'),
        reason,
        timestamp: new Date().toISOString()
      }
    ],
    updatedAt: new Date().toISOString()
  };

  state.councilScores[scoreKey] = updatedScore;

  // Append to council audit logs
  council.auditLogs = council.auditLogs || [];
  council.auditLogs.unshift({
    id: 'audit_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    roundId,
    activityId,
    councilId,
    studentId,
    studentName: sName,
    scorerId,
    scorerName: assigned?.memberName || scorerId,
    slotKey,
    field: 'defense_score',
    originalValue: oldVal,
    newValue: newVal,
    reason,
    adjustedById: state.user?.uid || state.user?.email,
    adjustedByName: state.user?.displayName || (auth.isAdmin ? 'Quản trị viên' : 'Chủ tịch HĐ'),
    adjustedByRole: auth.isAdmin ? 'admin' : 'chair',
    createdAt: new Date().toISOString()
  });

  // Persist to Firestore
  try {
    const decRef = doc(db, 'graduationRounds', roundId, 'reviewDecisions', scoreKey);
    await setDoc(decRef, updatedScore, { merge: true }).catch(() => {});

    const roundRef = doc(db, 'graduationRounds', roundId);
    if (state.isAdmin) {
      await updateDoc(roundRef, {
        activities: targetRound.activities,
        updatedAt: serverTimestamp()
      });
    } else {
      await persistActivityCouncilChanges(targetRound);
    }
  } catch (err) {
    console.warn('Persist score calibration notice:', err);
  }

  closeScoreCalibrationModal();
  renderCouncilWorkspaceFull();
  showToast(`✓ Đã hiệu chỉnh điểm cho ${sName} thành công và ghi nhận vào Audit Log!`, 'success');
};

window.toggleGuestInclusion = async function(studentId, slotKey, isIncluded) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council) return;

  if (!auth.isAdmin && !auth.isChair) {
    showToast('Chỉ Chủ tịch Hội đồng hoặc Quản trị viên mới có quyền chọn tính điểm Khách mời!', 'error');
    return;
  }

  if (council.status === 'finalized' && !auth.isAdmin) {
    showToast('Hội đồng đã chốt điểm, không thể thay đổi khách mời!', 'warning');
    return;
  }

  council.guestInclusion = council.guestInclusion || {};
  council.guestInclusion[studentId] = council.guestInclusion[studentId] || {};
  council.guestInclusion[studentId][slotKey] = Boolean(isIncluded);

  await persistActivityCouncilChanges(targetRound);
  renderCouncilWorkspaceFull();
  showToast(`Đã cập nhật tính điểm khách mời: ${isIncluded ? 'LẤY ĐIỂM' : 'KHÔNG LẤY'}.`, 'info');
};

window.renderAuditLogsSection = function() {
  const container = document.getElementById('cws-audit-logs-section');
  if (!container) return;

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council || (!auth.isAdmin && !auth.isChair)) {
    container.classList.add('hidden');
    return;
  }

  const logs = council.auditLogs || [];
  if (logs.length === 0) {
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  container.innerHTML = `
    <div class="flex items-center justify-between">
      <h4 class="font-black text-xs text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
        <span>📋</span> Nhật ký Kiểm toán (Audit Log) của Hội đồng
      </h4>
      <span class="text-[10px] text-slate-500 font-mono font-bold">${logs.length} bản ghi</span>
    </div>
    <div class="space-y-1.5 max-h-48 overflow-y-auto mt-2">
      ${logs.map(log => `
        <div class="p-2 bg-white rounded-lg border border-slate-200 text-xs flex items-start justify-between gap-2">
          <div>
            <div class="font-bold text-slate-900">
              ${log.action === 'reopen_council' ? '🔓 Mở lại Hội đồng' : `Hiệu chỉnh điểm: ${log.studentName || log.studentId} (${log.originalValue} ➔ ${log.newValue})`}
            </div>
            <p class="text-[11px] text-slate-600 mt-0.5">Lý do: <span class="italic font-semibold text-slate-800">"${escapeHtml(log.reason || '')}"</span></p>
            <span class="text-[10px] text-slate-400">Bởi: ${log.adjustedByName || log.adjustedById} (${log.adjustedByRole})</span>
          </div>
          <span class="text-[10px] text-slate-400 font-mono whitespace-nowrap">${fmt24h(log.createdAt)}</span>
        </div>
      `).join('')}
    </div>
  `;
};

// Section 37: Guest Passcode Blocker Notice & Placeholders
window.openGuestPasscodeModal = function() {
  console.warn('BLOCKER: Secure Guest Passcode requires trusted backend');
  document.getElementById('modal-guest-passcode-entry')?.classList.remove('hidden');
};

window.closeGuestPasscodeModal = function() {
  document.getElementById('modal-guest-passcode-entry')?.classList.add('hidden');
};

// Section 38: Export Council Scores / Student List Excel (Chair, Secretary, Admin)
window.exportCouncilScoresExcel = function(optRoundId = null, optActivityId = null, optCouncilId = null) {
  const isCardInvocation = Boolean(optRoundId && optActivityId && optCouncilId);
  const wsCtx = state.activeCouncilWorkspace || {};
  const roundId = optRoundId || wsCtx.roundId;
  const activityId = optActivityId || wsCtx.activityId;
  const councilId = optCouncilId || wsCtx.councilId;
  const auth = wsCtx.auth || {};

  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!targetRound || !act || !council) {
    showToast('Không tìm thấy thông tin Hội đồng để xuất Excel.', 'error');
    return;
  }

  const isEndedOrFinalized = (council.status === 'ended' || council.status === 'finalized' || council.status === 'completed');
  if (!isCardInvocation && !auth?.isAdmin && !(isEndedOrFinalized && (auth?.isChair || auth?.isSecretary))) {
    showToast('Chỉ Chủ tịch, Thư ký (sau khi kết thúc hội đồng) hoặc Quản trị viên mới có quyền tải Excel điểm.', 'warning');
    return;
  }

  if (!window.XLSX) {
    showToast('Thư viện xuất Excel (XLSX) chưa sẵn sàng. Vui lòng thử lại.', 'error');
    return;
  }

  const mode = act.scoringConfig?.mode || 'numeric';
  const assignments = (act.councilStudentAssignments || [])
    .filter(a => a.councilId === councilId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const membersBySlot = council.membersBySlot || {};
  const slots = getCouncilMemberSlots(council, act).filter(s => {
    const assigned = membersBySlot[s.key];
    return assigned && (assigned.canScore !== undefined ? assigned.canScore !== false : s.canScore !== false);
  });

  const roundStudents = Array.isArray(state.councilStudentsByRound?.[roundId])
    ? state.councilStudentsByRound[roundId]
    : (Array.isArray(targetRound.councilStudents) ? targetRound.councilStudents : []);

  const resolveStudentDetails = (sid) => {
    const upperSid = String(sid || '').trim().toUpperCase();
    const fromRound = roundStudents.find(s => String(s.mssv || s.studentId || '').trim().toUpperCase() === upperSid);
    const fromLookup = (typeof findStudentInRound === 'function') ? findStudentInRound(sid) : null;
    const sObj = fromRound || fromLookup || {};
    const name = sObj.fullName || sObj.studentName || sObj.name || sid;
    const className = sObj.className || sObj.studentClass || sObj.currentClass || '--';
    const officials = (typeof window.getOfficialSupervisors === 'function')
      ? window.getOfficialSupervisors(sObj)
      : (Array.isArray(sObj.officialSupervisors) ? sObj.officialSupervisors : []);
    const supNames = (Array.isArray(officials) && officials.length > 0)
      ? officials.map(o => o.supervisorName || o.name || '').filter(Boolean).join(', ')
      : (sObj.acceptedSupervisorName || sObj.supervisorName || sObj.finalSupervisorName || '--');
    const rawTopic = (typeof window.getOfficialApprovedTopicTitle === 'function')
      ? window.getOfficialApprovedTopicTitle(sObj, sObj.topicTitle || '')
      : (sObj.topicTitle || '');
    const topic = (rawTopic && rawTopic !== '--' && rawTopic !== 'Chưa đăng ký đề tài') ? rawTopic : '--';
    return { name, className, supNames: supNames || '--', topic };
  };

  let hasAnyScore = false;
  const studentRowsMeta = assignments.map((asgn, idx) => {
    const sid = asgn.studentId;
    const details = resolveStudentDetails(sid);
    const official = getOfficialDefenseScore(sid, council, act, targetRound);

    const memberCells = slots.map(s => {
      const assigned = membersBySlot[s.key];
      const scorerId = getCouncilMemberScorerId(assigned);
      const scoreKey = scorerId ? `${activityId}_${councilId}_${sid}_${scorerId}` : null;
      const emailKey = assigned?.memberEmail
        ? `${activityId}_${councilId}_${sid}_${String(assigned.memberEmail).toLowerCase().trim()}` : null;
      const memberIdKey = assigned?.memberId
        ? `${activityId}_${councilId}_${sid}_${String(assigned.memberId).trim()}` : null;
      let score = (scoreKey ? state.councilScores?.[scoreKey] : null)
        || (emailKey ? state.councilScores?.[emailKey] : null)
        || (memberIdKey ? state.councilScores?.[memberIdKey] : null)
        || (scoreKey ? targetRound?.councilScores?.[scoreKey] : null)
        || (emailKey ? targetRound?.councilScores?.[emailKey] : null)
        || (memberIdKey ? targetRound?.councilScores?.[memberIdKey] : null)
        || (scoreKey ? targetRound?.councilRubricScores?.[scoreKey] : null)
        || (emailKey ? targetRound?.councilRubricScores?.[emailKey] : null)
        || null;

      if (!score && state.councilScores) {
        score = Object.values(state.councilScores).find(item =>
          item && item.studentId === sid && item.councilId === councilId && (
            item.scorerId === scorerId ||
            (assigned?.memberEmail && String(item.scorerEmail || item.decidedBy || '').toLowerCase() === String(assigned.memberEmail).toLowerCase()) ||
            (assigned?.memberId && item.scorerId === assigned.memberId) ||
            item.slotKey === s.key
          )
        ) || null;
      }

      if (!score) return '';
      if (score.status === 'draft') {
        const v = (score.value !== '' && score.value !== undefined) ? score.value : '--';
        if (v !== '--') hasAnyScore = true;
        return `${v} (nháp)`;
      }
      hasAnyScore = true;
      const isGuest = (s.type === 'guest');
      const isIncluded = isGuest ? (council.guestInclusion?.[sid]?.[s.key] !== false) : true;
      if (isGuest && !isIncluded) return `${score.value} (Bỏ)`;
      return score.value ?? '';
    });

    const summaryCells = official.isAbsent
      ? (mode === 'letter' ? ['V', 'V'] : ['V'])
      : (mode === 'letter'
        ? [official.letterGrade || '--', official.formattedNumericScore || '--']
        : [official.formattedScore || '--']);

    return {
      order: asgn.order || (idx + 1),
      sid: String(sid),
      details,
      memberCells,
      summaryCells
    };
  });

  const baseHeaders = ['STT', 'MSSV', 'Họ và tên', 'Lớp', 'GV hướng dẫn', 'Tên đề tài'];
  const scoreHeaders = hasAnyScore
    ? [
      ...slots.map(s => {
        const mName = membersBySlot[s.key]?.memberName || membersBySlot[s.key]?.name || '';
        const label = s.label || s.name || s.key;
        return mName ? `${label} (${mName})` : label;
      }),
      ...(mode === 'letter' ? ['Điểm chữ chính thức', 'Điểm quy đổi (tham khảo)'] : ['Điểm tổng kết'])
    ]
    : [];

  const headers = [...baseHeaders, ...scoreHeaders];
  const dataRows = studentRowsMeta.map(r => [
    r.order,
    r.sid,
    r.details.name,
    r.details.className,
    r.details.supNames,
    r.details.topic,
    ...(hasAnyScore ? [...r.memberCells, ...r.summaryCells] : [])
  ]);

  const titlePrefix = hasAnyScore ? 'BẢNG TỔNG HỢP ĐIỂM ĐÁNH GIÁ HỘI ĐỒNG' : 'DANH SÁCH SINH VIÊN BÁO CÁO HỘI ĐỒNG';
  const metaLine = `Hội đồng: ${council.name || ''} | Phòng: ${council.room || '--'} | Ngày: ${council.date || '--'} (${council.startTime || '--'} - ${council.endTime || '--'})`;
  const aoa = [
    [`${titlePrefix} — ${targetRound.title || ''} — ${act.title || ''}`],
    [metaLine],
    [],
    headers,
    ...dataRows
  ];

  const wb = window.XLSX.utils.book_new();
  const ws = window.XLSX.utils.aoa_to_sheet(aoa);
  const totalCols = headers.length;
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(0, totalCols - 1) } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: Math.max(0, totalCols - 1) } }
  ];
  ws['!cols'] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 24 },
    { wch: 12 },
    { wch: 26 },
    { wch: 42 },
    ...(hasAnyScore ? [...slots.map(() => ({ wch: 22 })), ...(mode === 'letter' ? [{ wch: 18 }, { wch: 22 }] : [{ wch: 16 }])] : [])
  ];

  const sheetName = hasAnyScore ? 'BANG_DIEM_HOI_DONG' : 'DANH_SACH_SV_HD';
  const filePrefix = hasAnyScore ? 'Bang_diem' : 'Danh_sach';
  window.XLSX.utils.book_append_sheet(wb, ws, sheetName);

  // Sheet 2: Detailed per-member rubric score tables (matches Excel template "ĐIỂM CHI TIẾT HD1/2/3")
  if (hasAnyScore) {
    const rubric = (Array.isArray(act.scoringConfig?.rubric) && act.scoringConfig.rubric.length > 0)
      ? act.scoringConfig.rubric
      : [
          { key: 'idea', label: 'Ý tưởng', maxScore: 4 },
          { key: 'practicality', label: 'Tính ứng dụng', maxScore: 3 },
          { key: 'technique', label: 'Kỹ thuật thể hiện', maxScore: 2 },
          { key: 'presentation', label: 'Trình bày', maxScore: 1 }
        ];
    const showRubricCols = (mode === 'defense_rubric');
    const detailAoa = [];
    const detailMerges = [];
    const detailFormulas = []; // { r, c, f }

    const colLetter = (idx) => {
      let s = '';
      let n = idx;
      while (n >= 0) {
        s = String.fromCharCode((n % 26) + 65) + s;
        n = Math.floor(n / 26) - 1;
      }
      return s;
    };

    const resolveMemberScoreForDetail = (sid, s) => {
      const assigned = membersBySlot[s.key];
      const scorerId = getCouncilMemberScorerId(assigned);
      const scoreKey = scorerId ? `${activityId}_${councilId}_${sid}_${scorerId}` : null;
      const emailKey = assigned?.memberEmail
        ? `${activityId}_${councilId}_${sid}_${String(assigned.memberEmail).toLowerCase().trim()}` : null;
      const memberIdKey = assigned?.memberId
        ? `${activityId}_${councilId}_${sid}_${String(assigned.memberId).trim()}` : null;
      let score = (scoreKey ? state.councilScores?.[scoreKey] : null)
        || (emailKey ? state.councilScores?.[emailKey] : null)
        || (memberIdKey ? state.councilScores?.[memberIdKey] : null)
        || (scoreKey ? targetRound?.councilScores?.[scoreKey] : null)
        || (emailKey ? targetRound?.councilScores?.[emailKey] : null)
        || null;
      if (!score && state.councilScores) {
        score = Object.values(state.councilScores).find(item =>
          item && item.studentId === sid && item.councilId === councilId && (
            (scorerId && item.scorerId === scorerId) ||
            (assigned?.memberEmail && String(item.scorerEmail || item.decidedBy || '').toLowerCase() === String(assigned.memberEmail).toLowerCase()) ||
            (assigned?.memberId && item.scorerId === assigned.memberId) ||
            item.slotKey === s.key
          )
        ) || null;
      }
      return score;
    };

    const totalDetailCols = showRubricCols ? (5 + rubric.length + 2) : 7;
    slots.forEach((s, slotIdx) => {
      if (slotIdx > 0) detailAoa.push([]);
      const mName = membersBySlot[s.key]?.memberName || membersBySlot[s.key]?.name || 'Chưa phân công';
      const roleLabel = String(s.label || s.name || s.key).toUpperCase();
      const bannerRowIdx = detailAoa.length;
      detailAoa.push([`${roleLabel} - ${mName}`]);
      detailMerges.push({ s: { r: bannerRowIdx, c: 0 }, e: { r: bannerRowIdx, c: totalDetailCols - 1 } });

      const headerRow = showRubricCols
        ? ['STT', 'MSSV', 'Họ và tên', 'Đề tài', 'GVHD', ...rubric.map(c => `${c.label} (${c.maxScore} điểm)`), 'TỔNG ĐIỂM', 'Nhận xét']
        : ['STT', 'MSSV', 'Họ và tên', 'Đề tài', 'GVHD', 'Điểm', 'Nhận xét'];
      detailAoa.push(headerRow);

      assignments.forEach((asgn, idx) => {
        const sid = asgn.studentId;
        const details = resolveStudentDetails(sid);
        const sc = resolveMemberScoreForDetail(sid, s);
        const rowIdx = detailAoa.length;
        if (showRubricCols) {
          const compVals = rubric.map(c => {
            const v = sc?.components?.[c.key];
            return (v !== undefined && v !== null && v !== '' && !isNaN(Number(v))) ? Number(v) : '';
          });
          const hasAnyComp = compVals.some(v => v !== '');
          const totalVal = (sc?.value !== undefined && sc?.value !== null && sc?.value !== '' && !isNaN(Number(sc.value)))
            ? Number(sc.value)
            : (sc?.value ?? '');
          detailAoa.push([asgn.order || (idx + 1), String(sid), details.name, details.topic, details.supNames, ...compVals, totalVal, sc?.comment || '']);
          if (hasAnyComp) {
            const firstCol = colLetter(5);
            const lastCol = colLetter(5 + rubric.length - 1);
            detailFormulas.push({ r: rowIdx, c: 5 + rubric.length, f: `SUM(${firstCol}${rowIdx + 1}:${lastCol}${rowIdx + 1})` });
          }
        } else {
          const val = sc ? (sc.status === 'draft' ? `${sc.value ?? ''} (nháp)` : (sc.value ?? '')) : '';
          detailAoa.push([asgn.order || (idx + 1), String(sid), details.name, details.topic, details.supNames, val, sc?.comment || '']);
        }
      });
    });

    const wsDetail = window.XLSX.utils.aoa_to_sheet(detailAoa);
    detailFormulas.forEach(fm => {
      const addr = window.XLSX.utils.encode_cell({ r: fm.r, c: fm.c });
      wsDetail[addr] = { t: 'n', f: fm.f };
    });
    wsDetail['!merges'] = detailMerges;
    wsDetail['!cols'] = showRubricCols
      ? [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 40 }, { wch: 24 }, ...rubric.map(() => ({ wch: 16 })), { wch: 14 }, { wch: 30 }]
      : [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 40 }, { wch: 24 }, { wch: 14 }, { wch: 30 }];
    window.XLSX.utils.book_append_sheet(wb, wsDetail, 'DIEM_CHI_TIET');
  }

  const safeCouncil = String(council.name || councilId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeAct = String(act.slug || act.order || 'moc').replace(/[^a-zA-Z0-9_-]/g, '_');
  window.XLSX.writeFile(wb, `${filePrefix}_${safeCouncil}_${safeAct}.xlsx`);
  showToast(
    hasAnyScore ? '✓ Đã xuất file Excel bảng điểm Hội đồng!' : '✓ Đã xuất file Excel danh sách sinh viên Hội đồng!',
    'success'
  );
};

// --- SUBMODULE WINDOW BRIDGE ---
if (typeof window !== 'undefined') {
  if (typeof resolveScoreNumericValue !== 'undefined') window.resolveScoreNumericValue = resolveScoreNumericValue;
  if (typeof resolveNumericToLetter !== 'undefined') window.resolveNumericToLetter = resolveNumericToLetter;
  if (typeof getOfficialDefenseScore !== 'undefined') window.getOfficialDefenseScore = getOfficialDefenseScore;
  if (typeof window.exportCouncilScoresExcel === 'function') window.exportCouncilScoresExcel = window.exportCouncilScoresExcel;
}
