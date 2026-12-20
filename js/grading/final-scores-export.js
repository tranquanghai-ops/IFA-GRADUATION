import { getCouncilMemberScorerId, getCouncilMemberSlots } from './council-score-helpers.js';
import { computeRoundRanking, getStudentDefenseScore } from './final-scores-ranking.js';

// --- Module Bridges ---
const getOfficialSupervisors = (reg) => (typeof window !== 'undefined' && window.getOfficialSupervisors ? window.getOfficialSupervisors(reg) : []);
const findStudentInRound = (sid, roundId) => (typeof window !== 'undefined' && typeof window.findStudentInRound === 'function' ? window.findStudentInRound(sid, roundId) : null) || {};
const formatStudentSupervisorsForDisplay = (sObj) => {
  if (typeof window !== 'undefined' && typeof window.formatStudentSupervisorsForDisplay === 'function') {
    return window.formatStudentSupervisorsForDisplay(sObj);
  }
  const officials = getOfficialSupervisors(sObj) || [];
  if (officials.length > 0) return officials.map(o => o.supervisorName || o.name).filter(Boolean).join('; ');
  return sObj?.acceptedSupervisorName || sObj?.supervisorName || sObj?.finalSupervisorName || '';
};
const getPreliminarySummary = (sid, roundId) => (typeof window !== 'undefined' && typeof window.getPreliminarySummary === 'function'
  ? window.getPreliminarySummary(sid, roundId)
  : { average: null, count: 0, excludedScores: [] });
const getThesisFinalScore = (sid, roundId) => (typeof window !== 'undefined' && typeof window.getThesisFinalScore === 'function'
  ? window.getThesisFinalScore(sid, roundId)
  : null);
const safeFmtToday = () => {
  if (typeof window !== 'undefined' && typeof window.fmtToday === 'function') return window.fmtToday();
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const safeFmt24h = (v) => (typeof window !== 'undefined' && typeof window.fmt24h === 'function' ? window.fmt24h(v) : (v || ''));
/**
 * IFA+ Graduation — Final Scores & Councils Excel Export
 */
function sanitizeExcelCell(val) {
  if (typeof val === 'string') {
    // Formula Injection Protection
    if (/^[=+@-]/.test(val)) {
      return "'" + val;
    }
  }
  return val;
}

function sanitizeSheetName(name) {
  return String(name || 'Sheet').replace(/[\\/*?[\]:]/g, '_').substring(0, 31);
}

window.loadAdminExportTab = function(roundId) {
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  if (!targetRound) return;

  // Populate Activity select
  const acts = (targetRound.activities || []).filter(a => a.councilEnabled && Array.isArray(a.councils) && a.councils.length > 0);
  const actSel = document.getElementById('export-activity-select');
  const councilActSel = document.getElementById('export-council-activity-select');

  const optionsHtml = acts.length > 0
    ? acts.map(a => `<option value="${a.id}">${a.title} (${a.councils.length} Hội đồng)</option>`).join('')
    : '<option value="">-- Chưa có Mốc nào có Hội đồng --</option>';

  if (actSel) actSel.innerHTML = optionsHtml;
  if (councilActSel) {
    councilActSel.innerHTML = optionsHtml;
    if (acts.length > 0) onExportCouncilActivityChange(acts[0].id);
  }
};

window.onExportCouncilActivityChange = function(actId) {
  const roundId = document.getElementById('admin-scoring-round-select')?.value || state.selectedRoundId;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === actId);
  const councilSel = document.getElementById('export-single-council-select');
  if (!councilSel) return;

  const councils = act?.councils || [];
  if (councils.length === 0) {
    councilSel.innerHTML = '<option value="">-- Chưa có Hội đồng --</option>';
    return;
  }
  councilSel.innerHTML = councils.map(c => `<option value="${c.id}">${c.name} (${c.room || 'Chưa xếp phòng'})</option>`).join('');
};

window.exportRoundSummaryToExcel = async function() {
  const xlsxLib = (typeof window !== 'undefined' && window.XLSX) ? window.XLSX : (typeof XLSX !== 'undefined' ? XLSX : null);
  if (!xlsxLib) {
    showToast('Lỗi: Thư viện SheetJS chưa sẵn sàng!', 'error');
    return;
  }

  try {
    const roundId = document.getElementById('admin-scoring-round-select')?.value || state.selectedRoundId || state.activeRound?.id;
    const targetRound = (state.rounds || []).find(r => r.id === roundId);
    if (!targetRound) {
      showToast('Không tìm thấy đợt tốt nghiệp để xuất Excel!', 'warning');
      return;
    }

    // Hydrate reviewDecisions, officialAssignments & assignmentDrafts so council scores and GVHD names are always current from Firestore
    const sysGvhdMap = new Map();
    const recordSysGvhd = (sid, docData) => {
      if (!sid || !docData) return;
      const key = String(sid).trim().toUpperCase();
      const officials = getOfficialSupervisors(docData) || [];
      let name = '';
      if (officials.length > 0) {
        name = officials.map(o => o.supervisorName || o.name || o.fullName).filter(Boolean).join('; ');
      }
      if (!name) {
        name = docData.acceptedSupervisorName || docData.assignedSupervisorName || docData.supervisorName || docData.finalSupervisorName || '';
      }
      if (!name && docData.officialSupervisor) {
        name = docData.officialSupervisor.supervisorName || docData.officialSupervisor.name || docData.officialSupervisor.fullName || '';
      }
      const cleaned = String(name || '').replace(/^GVHD:\s*/i, '').trim();
      if (cleaned && !/chưa phân công/i.test(cleaned) && !sysGvhdMap.has(key)) {
        sysGvhdMap.set(key, cleaned);
      }
    };
    try {
      state.councilScores = state.councilScores || {};
      const [decSnap, offSnap, draftSnap] = await Promise.all([
        getDocs(collection(db, 'graduationRounds', roundId, 'reviewDecisions')),
        getDocs(collection(db, 'graduationRounds', roundId, 'officialAssignments')).catch(() => null),
        getDocs(collection(db, 'graduationRounds', roundId, 'assignmentDrafts')).catch(() => null)
      ]);
      if (decSnap && !decSnap.empty) {
        decSnap.docs.forEach(d => {
          const data = d.data();
          if (!data || !data.activityId || !data.councilId || !data.studentId) return;
          const resolvedScorer = data.scorerId || data.scorerEmail || data.decidedBy || d.id;
          state.councilScores[`${data.activityId}_${data.councilId}_${data.studentId}_${resolvedScorer}`] = data;
        });
      }
      if (offSnap && !offSnap.empty) {
        offSnap.docs.forEach(d => recordSysGvhd(d.data()?.studentId || d.data()?.mssv || d.id, d.data()));
      }
      if (draftSnap && !draftSnap.empty) {
        draftSnap.docs.forEach(d => recordSysGvhd(d.data()?.studentId || d.data()?.mssv || d.id, d.data()));
      }
    } catch (e) {
      console.warn('[exportRoundSummaryToExcel] Could not hydrate Firestore subcollections:', e?.message || e);
    }

    const mode = document.querySelector('input[name="export_scores_mode"]:checked')?.value || 'selected';
    const wb = xlsxLib.utils.book_new();

  // Helper styling utilities (xlsx-js-style)
  const thinBorder = {
    top: { style: 'thin', color: { rgb: '334155' } },
    bottom: { style: 'thin', color: { rgb: '334155' } },
    left: { style: 'thin', color: { rgb: '334155' } },
    right: { style: 'thin', color: { rgb: '334155' } }
  };
  const makeStyle = ({ bold = false, size = 10, fill = null, align = 'left', valign = 'center', wrap = true, numFmt = null, border = true, color = '000000' } = {}) => ({
    font: { name: 'Times New Roman', sz: size, bold, color: { rgb: color } },
    alignment: { horizontal: align, vertical: valign, wrapText: wrap },
    ...(fill ? { fill: { patternType: 'solid', fgColor: { rgb: fill } } } : {}),
    ...(border ? { border: thinBorder } : {}),
    ...(numFmt ? { numFmt } : {})
  });
  const ensureCell = (ws, r, c) => {
    const addr = xlsxLib.utils.encode_cell({ r, c });
    if (!ws[addr]) ws[addr] = { t: 's', v: '' };
    return ws[addr];
  };
  const styleRange = (ws, r1, c1, r2, c2, styleObj) => {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = ensureCell(ws, r, c);
        cell.s = styleObj;
        if (styleObj.numFmt && (cell.t === 'n' || cell.f)) cell.z = styleObj.numFmt;
      }
    }
  };
  const cleanGvhdName = (rawName, tmHdObj, studentId = null) => {
    if (studentId) {
      const fromSys = sysGvhdMap.get(String(studentId).trim().toUpperCase());
      if (fromSys) return fromSys;
    }
    const cleaned = String(rawName || '').replace(/^GVHD:\s*/i, '').trim();
    if (!cleaned || /chưa phân công/i.test(cleaned)) {
      return String(tmHdObj?.submittedByName || tmHdObj?.scorerName || '').trim();
    }
    return cleaned;
  };

  // Build force-stopped student set so stopped students never appear in any Excel sheet
  const forceStoppedIds = new Set();
  [
    ...(Array.isArray(targetRound.eligibleStudents) ? targetRound.eligibleStudents : []),
    ...(Array.isArray(targetRound.registrations) ? targetRound.registrations : []),
    ...(Array.isArray(state.councilStudentsByRound?.[roundId]) ? state.councilStudentsByRound[roundId] : []),
    ...((state.adminReviewData?.roundId === roundId && Array.isArray(state.adminReviewData?.registrations)) ? state.adminReviewData.registrations : [])
  ].forEach(s => {
    if (s && s.forceStopped === true) {
      const k = String(s.mssv || s.studentId || s.id || '').trim().toUpperCase();
      if (k) forceStoppedIds.add(k);
    }
  });
  const isNotStopped = (sid) => !forceStoppedIds.has(String(sid || '').trim().toUpperCase());

  // 0. DIEM_TONG_KET_TM SHEET (matches Excel template "ĐIỂM TỔNG + TM" with live Excel formulas & full borders/fills)
  const ranking = computeRoundRanking(roundId);
  const allExportStudents = ranking.rankedStudents.concat(ranking.incompleteStudents).filter(st => isNotStopped(st.studentId));
  const defenseActs = (targetRound.activities || []).filter(a => {
    if (!a.councilEnabled || !Array.isArray(a.councils) || a.councils.length === 0) return false;
    const text = `${a.title || ''} ${a.name || ''} ${a.slug || ''}`.toLowerCase();
    return a.scoringConfig?.mode === 'defense_rubric' || ((a.activityType === 'defense' || text.includes('bảo vệ') || text.includes('bao ve')) && !text.includes('sơ khảo') && !text.includes('so khao') && !text.includes('duyệt') && !text.includes('duyet'));
  });
  const finalDefenseAct = defenseActs[defenseActs.length - 1] || null;

  const lookupDefenseMembers = (sid) => {
    if (!finalDefenseAct) return { councilName: '', chair: '', member: '', secretary: '' };
    const asgn = (finalDefenseAct.councilStudentAssignments || []).find(a => String(a.studentId) === String(sid));
    if (!asgn) return { councilName: '', chair: '', member: '', secretary: '' };
    const council = (finalDefenseAct.councils || []).find(c => c.id === asgn.councilId);
    if (!council) return { councilName: '', chair: '', member: '', secretary: '' };
    const membersBySlot = council.membersBySlot || {};
    const slots = getCouncilMemberSlots(council, finalDefenseAct);
    const getScoreForRole = (roleKeys) => {
      const slot = slots.find(s => roleKeys.includes(String(s.key || '').toLowerCase()) || roleKeys.includes(String(membersBySlot[s.key]?.role || '').toLowerCase()));
      if (!slot) return '';
      const assigned = membersBySlot[slot.key];
      const scorerId = getCouncilMemberScorerId(assigned);
      const key1 = scorerId ? `${finalDefenseAct.id}_${council.id}_${sid}_${scorerId}` : null;
      const key2 = assigned?.memberEmail ? `${finalDefenseAct.id}_${council.id}_${sid}_${String(assigned.memberEmail).toLowerCase().trim()}` : null;
      let sc = (key1 ? state.councilScores?.[key1] : null) || (key2 ? state.councilScores?.[key2] : null) || (key1 ? targetRound?.councilScores?.[key1] : null) || null;
      if (!sc && state.councilScores) {
        sc = Object.values(state.councilScores).find(item =>
          item && String(item.studentId) === String(sid) && item.councilId === council.id && (
            (scorerId && item.scorerId === scorerId) ||
            (assigned?.memberEmail && String(item.scorerEmail || item.decidedBy || '').toLowerCase() === String(assigned.memberEmail).toLowerCase()) ||
            item.slotKey === slot.key
          )
        ) || null;
      }
      const v = sc?.value;
      return (v !== undefined && v !== null && v !== '' && !isNaN(Number(v))) ? Number(v) : (v ?? '');
    };
    return {
      councilName: council.name || '',
      chair: getScoreForRole(['chair', 'chu_tich', 'chủ tịch']),
      member: getScoreForRole(['member', 'member_1', 'uy_vien', 'ủy viên']),
      secretary: getScoreForRole(['secretary', 'thu_ky', 'thư ký'])
    };
  };

  const tkTmAoa = [
    ['TRƯỜNG ĐẠI HỌC TÔN ĐỨC THẮNG\nKHOA MỸ THUẬT CÔNG NGHIỆP'],
    [`TỔNG KẾT ĐIỂM HỘI ĐỒNG BẢO VỆ ĐỒ ÁN TỐT NGHIỆP/ĐỒ ÁN TỔNG HỢP - ${targetRound.title || targetRound.id}`],
    ['TT', 'MSSV', 'HỌ VÀ TÊN', 'ĐỀ TÀI', 'PHẦN LÝ LUẬN', '', '', '', '', 'HỘI ĐỒNG', 'PHẦN THIẾT KẾ', '', '', '', '', 'NCKH', 'TỔNG KẾT ĐIỂM'],
    ['', '', '', '', 'GIẢNG VIÊN\nHƯỚNG DẪN', 'ĐIỂM TM\nGVHD', 'GIẢNG VIÊN\nPHẢN BIỆN', 'ĐIỂM TM\nGVPB', 'TBC ĐIỂM\nLÝ LUẬN', '', 'GVHD\n(TK)', 'CHỦ TỊCH\nHĐ', 'ỦY VIÊN\nHĐ', 'THƯ KÝ\nHĐ', 'TBC ĐIỂM\nTHIẾT KẾ', '', '']
  ];
  const tkTmFormulas = [];
  allExportStudents.forEach((st, idx) => {
    const sObj = findStudentInRound(st.studentId) || {};
    const topicTitle = (typeof window.getOfficialApprovedTopicTitle === 'function')
      ? window.getOfficialApprovedTopicTitle(sObj, sObj.topicTitle || '')
      : (sObj.topicTitle || '');
    const tmHdObj = targetRound.thesisScores?.[st.studentId]?.hd;
    const tmPbObj = targetRound.thesisScores?.[st.studentId]?.pb;
    const gvhdName = cleanGvhdName(formatStudentSupervisorsForDisplay(sObj), tmHdObj, st.studentId);
    const tmHd = tmHdObj?.score;
    const tmPb = tmPbObj?.score;
    const gvpbName = tmPbObj?.reviewerName || tmPbObj?.submittedByName || tmPbObj?.scorerName || sObj.reviewerName || '';
    const gvhdTk = targetRound.supervisorScores?.[st.studentId]?.score;
    const def = lookupDefenseMembers(st.studentId);
    const nckhVal = sObj.nckhBonus ?? targetRound.nckhScores?.[st.studentId] ?? '';
    const excelRow = idx + 5; // 1-indexed Excel row
    tkTmAoa.push([
      idx + 1,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(topicTitle || ''),
      sanitizeExcelCell(gvhdName || ''),
      (tmHd !== undefined && tmHd !== null && tmHd !== '' && !isNaN(Number(tmHd))) ? Number(tmHd) : '',
      sanitizeExcelCell(gvpbName || ''),
      (tmPb !== undefined && tmPb !== null && tmPb !== '' && !isNaN(Number(tmPb))) ? Number(tmPb) : '',
      '', // I: TBC Lý luận (formula below)
      sanitizeExcelCell(def.councilName || ''),
      (gvhdTk !== undefined && gvhdTk !== null && gvhdTk !== '' && !isNaN(Number(gvhdTk))) ? Number(gvhdTk) : '',
      def.chair,
      def.member,
      def.secretary,
      '', // O: TBC Thiết kế (formula below)
      (nckhVal !== '' && !isNaN(Number(nckhVal))) ? Number(nckhVal) : '',
      ''  // Q: Tổng kết điểm (formula below)
    ]);
    tkTmFormulas.push({ r: excelRow - 1, c: 8, f: `IF(COUNT(F${excelRow},H${excelRow})>0,AVERAGE(F${excelRow},H${excelRow}),"")` });
    tkTmFormulas.push({ r: excelRow - 1, c: 14, f: `IF(COUNT(K${excelRow}:N${excelRow})>0,AVERAGE(K${excelRow}:N${excelRow}),"")` });
    tkTmFormulas.push({ r: excelRow - 1, c: 16, f: `IF(AND(I${excelRow}<>"",O${excelRow}<>""),(((O${excelRow}*2)+I${excelRow})/3)+IF(ISNUMBER(P${excelRow}),P${excelRow},0),"")` });
  });
  const wsTkTm = xlsxLib.utils.aoa_to_sheet(tkTmAoa);
  tkTmFormulas.forEach(fm => {
    const addr = xlsxLib.utils.encode_cell({ r: fm.r, c: fm.c });
    wsTkTm[addr] = { t: 'n', f: fm.f, z: '0.0' };
  });
  wsTkTm['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 16 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 16 } },
    { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } },
    { s: { r: 2, c: 1 }, e: { r: 3, c: 1 } },
    { s: { r: 2, c: 2 }, e: { r: 3, c: 2 } },
    { s: { r: 2, c: 3 }, e: { r: 3, c: 3 } },
    { s: { r: 2, c: 4 }, e: { r: 2, c: 8 } },
    { s: { r: 2, c: 9 }, e: { r: 3, c: 9 } },
    { s: { r: 2, c: 10 }, e: { r: 2, c: 14 } },
    { s: { r: 2, c: 15 }, e: { r: 3, c: 15 } },
    { s: { r: 2, c: 16 }, e: { r: 3, c: 16 } }
  ];
  wsTkTm['!cols'] = [
    { wch: 5 }, { wch: 12 }, { wch: 24 }, { wch: 40 },
    { wch: 24 }, { wch: 11 }, { wch: 24 }, { wch: 11 }, { wch: 12 },
    { wch: 11 },
    { wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 12 },
    { wch: 8 }, { wch: 13 }
  ];
  const lastTkRow = Math.max(4, tkTmAoa.length - 1);
  wsTkTm['!rows'] = [{ hpt: 34 }, { hpt: 24 }, { hpt: 24 }, { hpt: 32 }];
  // Title styling
  styleRange(wsTkTm, 0, 0, 0, 16, makeStyle({ bold: true, size: 12, align: 'center', border: false }));
  styleRange(wsTkTm, 1, 0, 1, 16, makeStyle({ bold: true, size: 12, align: 'center', border: false }));
  // Header styling matching template
  styleRange(wsTkTm, 2, 0, 3, 16, makeStyle({ bold: true, size: 10, fill: 'D9E6FC', align: 'center' }));
  styleRange(wsTkTm, 2, 4, 3, 8, makeStyle({ bold: true, size: 10, fill: 'FCE4D6', align: 'center' }));
  styleRange(wsTkTm, 2, 10, 3, 14, makeStyle({ bold: true, size: 10, fill: 'D2F1DA', align: 'center' }));
  styleRange(wsTkTm, 2, 16, 3, 16, makeStyle({ bold: true, size: 10, fill: '92D050', align: 'center' }));
  // Body styling
  if (lastTkRow >= 4) {
    styleRange(wsTkTm, 4, 0, lastTkRow, 16, makeStyle({ size: 10, align: 'left' }));
    styleRange(wsTkTm, 4, 0, lastTkRow, 1, makeStyle({ size: 10, align: 'center' }));
    styleRange(wsTkTm, 4, 9, lastTkRow, 9, makeStyle({ size: 10, align: 'center' }));
    [5, 7, 10, 11, 12, 13, 15].forEach(c => {
      styleRange(wsTkTm, 4, c, lastTkRow, c, makeStyle({ size: 10, align: 'center', numFmt: '0.0' }));
    });
    // TBC Lý luận (I=8), TBC Thiết kế (O=14) yellow highlight
    styleRange(wsTkTm, 4, 8, lastTkRow, 8, makeStyle({ bold: true, size: 10, fill: 'FFFF00', align: 'center', numFmt: '0.0' }));
    styleRange(wsTkTm, 4, 14, lastTkRow, 14, makeStyle({ bold: true, size: 10, fill: 'FFFF00', align: 'center', numFmt: '0.0' }));
    // Tổng kết điểm (Q=16) green highlight
    styleRange(wsTkTm, 4, 16, lastTkRow, 16, makeStyle({ bold: true, size: 10, fill: '92D050', align: 'center', numFmt: '0.0' }));
  }
  xlsxLib.utils.book_append_sheet(wb, wsTkTm, 'DIEM_TONG_KET_TM');

  // 0b. DIEM_CHI_TIET_<COUNCIL> SHEETS (one sheet per council in final defense activity, matching Excel template)
  if (finalDefenseAct && Array.isArray(finalDefenseAct.councils)) {
    const colLetter = (idx) => {
      let s = '';
      let n = idx;
      while (n >= 0) {
        s = String.fromCharCode((n % 26) + 65) + s;
        n = Math.floor(n / 26) - 1;
      }
      return s;
    };
    const rubric = (Array.isArray(finalDefenseAct.scoringConfig?.rubric) && finalDefenseAct.scoringConfig.rubric.length > 0)
      ? finalDefenseAct.scoringConfig.rubric
      : [
          { key: 'idea', label: 'Ý tưởng', maxScore: 4 },
          { key: 'practicality', label: 'Tính ứng dụng', maxScore: 3 },
          { key: 'technique', label: 'Kỹ thuật thể hiện', maxScore: 2 },
          { key: 'presentation', label: 'Trình bày', maxScore: 1 }
        ];
    const isRubric = (finalDefenseAct.scoringConfig?.mode || 'defense_rubric') === 'defense_rubric';
    const totalDetailCols = isRubric ? (5 + rubric.length + 2) : 7;

    finalDefenseAct.councils.forEach((council) => {
      const membersBySlot = council.membersBySlot || {};
      const slots = getCouncilMemberSlots(council, finalDefenseAct).filter(s => {
        const assigned = membersBySlot[s.key];
        return assigned && (assigned.canScore !== undefined ? assigned.canScore !== false : s.canScore !== false);
      });
      const cAssignments = (finalDefenseAct.councilStudentAssignments || [])
        .filter(a => a.councilId === council.id && isNotStopped(a.studentId))
        .sort((a, b) => (a.order || 0) - (b.order || 0));
      if (slots.length === 0 || cAssignments.length === 0) return;

      const dAoa = [];
      const dMerges = [];
      const dFormulas = [];
      const dBannerRows = [];
      const dHeaderRows = [];

      slots.forEach((s, slotIdx) => {
        if (slotIdx > 0) dAoa.push([]);
        const assigned = membersBySlot[s.key];
        const mName = assigned?.memberName || assigned?.name || 'Chưa phân công';
        const roleLabel = String(s.label || s.name || s.key).toUpperCase();
        const bannerRow = dAoa.length;
        dBannerRows.push(bannerRow);
        dAoa.push([`${roleLabel} - ${mName}`]);
        dMerges.push({ s: { r: bannerRow, c: 0 }, e: { r: bannerRow, c: totalDetailCols - 1 } });

        dHeaderRows.push(dAoa.length);
        dAoa.push(isRubric
          ? ['STT', 'MSSV', 'Họ và tên', 'Đề tài', 'GVHD', ...rubric.map(c => `${c.label}\n(${c.maxScore} điểm)`), 'TỔNG ĐIỂM', 'Nhận xét']
          : ['STT', 'MSSV', 'Họ và tên', 'Đề tài', 'GVHD', 'Điểm', 'Nhận xét']
        );

        const scorerId = getCouncilMemberScorerId(assigned);
        cAssignments.forEach((asgn, idx) => {
          const sid = String(asgn.studentId);
          const sObj = findStudentInRound(sid) || {};
          const sName = sObj.fullName || sObj.studentName || sObj.name || sid;
          const topic = (typeof window.getOfficialApprovedTopicTitle === 'function')
            ? window.getOfficialApprovedTopicTitle(sObj, sObj.topicTitle || '')
            : (sObj.topicTitle || '');
          const gvhd = cleanGvhdName(formatStudentSupervisorsForDisplay(sObj), targetRound.thesisScores?.[sid]?.hd, sid);

          const key1 = scorerId ? `${finalDefenseAct.id}_${council.id}_${sid}_${scorerId}` : null;
          const key2 = assigned?.memberEmail ? `${finalDefenseAct.id}_${council.id}_${sid}_${String(assigned.memberEmail).toLowerCase().trim()}` : null;
          let sc = (key1 ? state.councilScores?.[key1] : null) || (key2 ? state.councilScores?.[key2] : null) || null;
          if (!sc && state.councilScores) {
            sc = Object.values(state.councilScores).find(item =>
              item && String(item.studentId) === sid && item.councilId === council.id && (
                (scorerId && item.scorerId === scorerId) ||
                (assigned?.memberEmail && String(item.scorerEmail || item.decidedBy || '').toLowerCase() === String(assigned.memberEmail).toLowerCase()) ||
                item.slotKey === s.key
              )
            ) || null;
          }

          const rowIdx = dAoa.length;
          if (isRubric) {
            const compVals = rubric.map(c => {
              const v = sc?.components?.[c.key];
              return (v !== undefined && v !== null && v !== '' && !isNaN(Number(v))) ? Number(v) : '';
            });
            const hasAnyComp = compVals.some(v => v !== '');
            const totalVal = (sc?.value !== undefined && sc?.value !== null && sc?.value !== '' && !isNaN(Number(sc.value)))
              ? Number(sc.value) : (sc?.value ?? '');
            dAoa.push([asgn.order || (idx + 1), sanitizeExcelCell(sid), sanitizeExcelCell(sName), sanitizeExcelCell(topic || ''), sanitizeExcelCell(gvhd || ''), ...compVals, totalVal, sanitizeExcelCell(sc?.comment || '')]);
            if (hasAnyComp) {
              dFormulas.push({ r: rowIdx, c: 5 + rubric.length, f: `SUM(${colLetter(5)}${rowIdx + 1}:${colLetter(5 + rubric.length - 1)}${rowIdx + 1})` });
            }
          } else {
            const val = sc ? (sc.status === 'draft' ? `${sc.value ?? ''} (nháp)` : (sc.value ?? '')) : '';
            dAoa.push([asgn.order || (idx + 1), sanitizeExcelCell(sid), sanitizeExcelCell(sName), sanitizeExcelCell(topic || ''), sanitizeExcelCell(gvhd || ''), val, sanitizeExcelCell(sc?.comment || '')]);
          }
        });
      });

      const wsD = xlsxLib.utils.aoa_to_sheet(dAoa);
      dFormulas.forEach(fm => {
        const addr = xlsxLib.utils.encode_cell({ r: fm.r, c: fm.c });
        wsD[addr] = { t: 'n', f: fm.f, z: '0.0' };
      });
      wsD['!merges'] = dMerges;
      wsD['!cols'] = isRubric
        ? [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 40 }, { wch: 24 }, ...rubric.map(() => ({ wch: 14 })), { wch: 12 }, { wch: 28 }]
        : [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 40 }, { wch: 24 }, { wch: 12 }, { wch: 28 }];
      wsD['!rows'] = [];
      for (let r = 0; r < dAoa.length; r++) {
        if (!dAoa[r] || dAoa[r].length === 0) {
          wsD['!rows'][r] = { hpt: 12 };
          continue;
        }
        if (dBannerRows.includes(r)) {
          wsD['!rows'][r] = { hpt: 24 };
          styleRange(wsD, r, 0, r, totalDetailCols - 1, makeStyle({ bold: true, size: 11, fill: 'FFC000', align: 'left' }));
        } else if (dHeaderRows.includes(r)) {
          wsD['!rows'][r] = { hpt: 30 };
          styleRange(wsD, r, 0, r, totalDetailCols - 1, makeStyle({ bold: true, size: 10, fill: 'E2E8F0', align: 'center' }));
        } else {
          wsD['!rows'][r] = { hpt: 22 };
          styleRange(wsD, r, 0, r, totalDetailCols - 1, makeStyle({ size: 10, align: 'left' }));
          styleRange(wsD, r, 0, r, 1, makeStyle({ size: 10, align: 'center' }));
          const numStart = 5;
          const numEnd = isRubric ? (5 + rubric.length) : 5;
          for (let c = numStart; c <= numEnd; c++) {
            styleRange(wsD, r, c, r, c, makeStyle({ bold: c === numEnd, size: 10, align: 'center', numFmt: '0.0' }));
          }
          // Keep comment column single-line/compact (click cell to read full text)
          styleRange(wsD, r, totalDetailCols - 1, r, totalDetailCols - 1, makeStyle({ size: 10, align: 'left', wrap: false }));
        }
      }
      const safeSheet = sanitizeSheetName(`CT_${council.name || council.id}`);
      xlsxLib.utils.book_append_sheet(wb, wsD, safeSheet);
    });
  }

  // 1. TONG_KET SHEET
  const tongKetData = [
    ['STT', 'MSSV', 'Họ và tên', 'GVHD', 'Điểm GVHD', 'TM HD', 'TM PB', 'TM Final', 'Điểm Bảo vệ', 'NCKH', 'Điểm Tổng kết', 'Hạng', 'Danh hiệu']
  ];

  let stt = 1;
  ranking.rankedStudents.filter(st => isNotStopped(st.studentId)).forEach(st => {
    const sObj = findStudentInRound(st.studentId) || {};
    const tmHdObj = targetRound.thesisScores?.[st.studentId]?.hd;
    tongKetData.push([
      stt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(cleanGvhdName(formatStudentSupervisorsForDisplay(sObj), tmHdObj, st.studentId)),
      st.components?.gvhd?.raw ?? '',
      tmHdObj?.score ?? '',
      targetRound.thesisScores?.[st.studentId]?.pb?.score ?? '',
      st.components?.tm?.raw ?? '',
      st.components?.defense?.raw ?? '',
      st.components?.nckh?.raw ?? 0,
      st.rawScore ?? '',
      st.rank,
      sanitizeExcelCell(st.title || '')
    ]);
  });

  ranking.incompleteStudents.filter(st => isNotStopped(st.studentId)).forEach(st => {
    const sObj = findStudentInRound(st.studentId) || {};
    const tmHdObj = targetRound.thesisScores?.[st.studentId]?.hd;
    tongKetData.push([
      stt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(cleanGvhdName(formatStudentSupervisorsForDisplay(sObj), tmHdObj, st.studentId)),
      st.components?.gvhd?.raw ?? '',
      tmHdObj?.score ?? '',
      targetRound.thesisScores?.[st.studentId]?.pb?.score ?? '',
      st.components?.tm?.raw ?? '',
      st.components?.defense?.raw ?? '',
      st.components?.nckh?.raw ?? 0,
      'Chưa đủ',
      '--',
      '--'
    ]);
  });

  const wsTongKet = xlsxLib.utils.aoa_to_sheet(tongKetData);
  wsTongKet['!cols'] = [{ wch: 5 }, { wch: 12 }, { wch: 24 }, { wch: 24 }, { wch: 11 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 8 }, { wch: 13 }, { wch: 8 }, { wch: 16 }];
  styleRange(wsTongKet, 0, 0, 0, 12, makeStyle({ bold: true, size: 10, fill: 'D9E6FC', align: 'center' }));
  if (tongKetData.length > 1) {
    styleRange(wsTongKet, 1, 0, tongKetData.length - 1, 12, makeStyle({ size: 10, align: 'left' }));
    styleRange(wsTongKet, 1, 0, tongKetData.length - 1, 1, makeStyle({ size: 10, align: 'center' }));
    [4, 5, 6, 7, 8, 9, 10].forEach(c => styleRange(wsTongKet, 1, c, tongKetData.length - 1, c, makeStyle({ bold: c === 10, size: 10, align: 'center', numFmt: '0.0' })));
    styleRange(wsTongKet, 1, 11, tongKetData.length - 1, 11, makeStyle({ size: 10, align: 'center' }));
  }
  xlsxLib.utils.book_append_sheet(wb, wsTongKet, 'TONG_KET');

  // 2. XEP_HANG SHEET (ranked strictly by Defense Score BV = TBC(GVHD + HĐ), excluding TM and NCKH)
  const xepHangData = [
    ['Hạng', 'MSSV', 'Họ và tên', 'Điểm Bảo vệ (Xếp hạng)', 'Điểm Bảo vệ (Raw)', 'Danh hiệu', 'Ghi chú đồng điểm']
  ];
  ranking.rankedStudents.filter(st => isNotStopped(st.studentId)).forEach(st => {
    const bvRaw = st.defenseScore ?? st.components?.defense?.raw ?? null;
    xepHangData.push([
      st.rank,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      bvRaw !== null && bvRaw !== undefined ? Number(Number(bvRaw).toFixed(1)) : '',
      bvRaw !== null && bvRaw !== undefined ? bvRaw : '',
      sanitizeExcelCell(st.title || ''),
      st.isTie ? 'Đồng điểm' : ''
    ]);
  });
  const wsXepHang = xlsxLib.utils.aoa_to_sheet(xepHangData);
  wsXepHang['!cols'] = [{ wch: 7 }, { wch: 12 }, { wch: 24 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 16 }];
  styleRange(wsXepHang, 0, 0, 0, 6, makeStyle({ bold: true, size: 10, fill: 'D9E6FC', align: 'center' }));
  if (xepHangData.length > 1) {
    styleRange(wsXepHang, 1, 0, xepHangData.length - 1, 6, makeStyle({ size: 10, align: 'left' }));
    styleRange(wsXepHang, 1, 0, xepHangData.length - 1, 1, makeStyle({ size: 10, align: 'center' }));
    styleRange(wsXepHang, 1, 3, xepHangData.length - 1, 3, makeStyle({ bold: true, size: 10, align: 'center', numFmt: '0.0' }));
    styleRange(wsXepHang, 1, 4, xepHangData.length - 1, 4, makeStyle({ size: 10, align: 'center', numFmt: '0.00' }));
  }
  xlsxLib.utils.book_append_sheet(wb, wsXepHang, 'XEP_HANG');

  // 3. SO_KHAO SHEET
  const soKhaoData = [
    ['STT', 'MSSV', 'Họ và tên', 'Điểm Sơ khảo TB', 'Số lượt chấm hợp lệ', 'Ghi chú']
  ];
  let skStt = 1;
  allExportStudents.forEach(st => {
    const sk = getPreliminarySummary(st.studentId, roundId);
    soKhaoData.push([
      skStt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sk.average !== null ? sk.average : '',
      sk.count,
      sk.excludedScores?.length > 0 ? `Đã loại ${sk.excludedScores.length} điểm GVHD` : ''
    ]);
  });
  const wsSoKhao = xlsxLib.utils.aoa_to_sheet(soKhaoData);
  wsSoKhao['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 15 }, { wch: 16 }, { wch: 24 }];
  styleRange(wsSoKhao, 0, 0, 0, 5, makeStyle({ bold: true, size: 10, fill: 'FEF1CC', align: 'center' }));
  if (soKhaoData.length > 1) {
    styleRange(wsSoKhao, 1, 0, soKhaoData.length - 1, 5, makeStyle({ size: 10, align: 'left' }));
    styleRange(wsSoKhao, 1, 0, soKhaoData.length - 1, 1, makeStyle({ size: 10, align: 'center' }));
    styleRange(wsSoKhao, 1, 3, soKhaoData.length - 1, 3, makeStyle({ size: 10, align: 'center', numFmt: '0.0' }));
    styleRange(wsSoKhao, 1, 4, soKhaoData.length - 1, 4, makeStyle({ size: 10, align: 'center' }));
  }
  xlsxLib.utils.book_append_sheet(wb, wsSoKhao, 'SO_KHAO');

  // 4. GVHD SHEET
  const gvhdData = [
    ['STT', 'MSSV', 'Họ và tên', 'GVHD chính', 'GVHD 2', 'Điểm GVHD', 'Người nhập điểm']
  ];
  let gvStt = 1;
  allExportStudents.forEach(st => {
    const sc = targetRound.supervisorScores?.[st.studentId];
    const sObj = findStudentInRound(st.studentId);
    const tmHdObj = targetRound.thesisScores?.[st.studentId]?.hd;
    const officials = getOfficialSupervisors(sObj) || [];
    const primary = officials.find(o => o.role === 'primary')?.supervisorName || officials[0]?.supervisorName || cleanGvhdName('', tmHdObj, st.studentId);
    const support = officials.filter(o => o.role === 'support').map(o => o.supervisorName).join(', ');
    gvhdData.push([
      gvStt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(primary),
      sanitizeExcelCell(support),
      (sc && sc.status === 'completed') ? Number(sc.score) : '',
      sanitizeExcelCell(sc?.submittedByName || sc?.scorerName || '')
    ]);
  });
  const wsGvhd = xlsxLib.utils.aoa_to_sheet(gvhdData);
  wsGvhd['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 24 }, { wch: 20 }, { wch: 12 }, { wch: 20 }];
  styleRange(wsGvhd, 0, 0, 0, 6, makeStyle({ bold: true, size: 10, fill: 'D2F1DA', align: 'center' }));
  if (gvhdData.length > 1) {
    styleRange(wsGvhd, 1, 0, gvhdData.length - 1, 6, makeStyle({ size: 10, align: 'left' }));
    styleRange(wsGvhd, 1, 0, gvhdData.length - 1, 1, makeStyle({ size: 10, align: 'center' }));
    styleRange(wsGvhd, 1, 5, gvhdData.length - 1, 5, makeStyle({ bold: true, size: 10, align: 'center', numFmt: '0.0' }));
  }
  xlsxLib.utils.book_append_sheet(wb, wsGvhd, 'GVHD');

  // 5. TM SHEET
  const tmData = [
    ['STT', 'MSSV', 'Họ và tên', 'GVHD', 'GVPB', 'TM HD', 'TM PB', 'TM Final']
  ];
  let tmStt = 1;
  const tmFormulas = [];
  allExportStudents.forEach((st, idx) => {
    const tm = targetRound.thesisScores?.[st.studentId];
    const sObj = findStudentInRound(st.studentId) || {};
    const excelRow = idx + 2;
    tmData.push([
      tmStt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(cleanGvhdName(formatStudentSupervisorsForDisplay(sObj), tm?.hd, st.studentId)),
      sanitizeExcelCell(tm?.pb?.reviewerName || tm?.pb?.submittedByName || tm?.pb?.scorerName || ''),
      (tm?.hd?.status === 'completed') ? Number(tm.hd.score) : '',
      (tm?.pb?.status === 'completed') ? Number(tm.pb.score) : '',
      ''
    ]);
    tmFormulas.push({ r: excelRow - 1, c: 7, f: `IF(COUNT(F${excelRow},G${excelRow})>0,AVERAGE(F${excelRow},G${excelRow}),"")` });
  });
  const wsTm = xlsxLib.utils.aoa_to_sheet(tmData);
  tmFormulas.forEach(fm => { wsTm[xlsxLib.utils.encode_cell({ r: fm.r, c: fm.c })] = { t: 'n', f: fm.f, z: '0.0' }; });
  wsTm['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 10 }, { wch: 10 }, { wch: 12 }];
  styleRange(wsTm, 0, 0, 0, 7, makeStyle({ bold: true, size: 10, fill: 'FCE4D6', align: 'center' }));
  if (tmData.length > 1) {
    styleRange(wsTm, 1, 0, tmData.length - 1, 7, makeStyle({ size: 10, align: 'left' }));
    styleRange(wsTm, 1, 0, tmData.length - 1, 1, makeStyle({ size: 10, align: 'center' }));
    [5, 6, 7].forEach(c => styleRange(wsTm, 1, c, tmData.length - 1, c, makeStyle({ bold: c === 7, size: 10, align: 'center', fill: c === 7 ? 'FFFF00' : null, numFmt: '0.0' })));
  }
  xlsxLib.utils.book_append_sheet(wb, wsTm, 'TM');

  // 6. BAO_VE SHEET (populates council name, GVHD (TK), CT, UV, TK and live AVERAGE formula!)
  const bvData = [
    ['STT', 'MSSV', 'Họ và tên', 'Hội đồng', 'GVHD (TK)', 'Chủ tịch', 'Ủy viên', 'Thư ký', 'Điểm Bảo vệ chính thức']
  ];
  let bvStt = 1;
  const bvFormulas = [];
  allExportStudents.forEach((st, idx) => {
    const def = lookupDefenseMembers(st.studentId);
    const gvhdTk = targetRound.supervisorScores?.[st.studentId]?.score;
    const excelRow = idx + 2;
    bvData.push([
      bvStt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(def.councilName || '--'),
      (gvhdTk !== undefined && gvhdTk !== null && gvhdTk !== '' && !isNaN(Number(gvhdTk))) ? Number(gvhdTk) : '',
      def.chair,
      def.member,
      def.secretary,
      ''
    ]);
    bvFormulas.push({ r: excelRow - 1, c: 8, f: `IF(COUNT(E${excelRow}:H${excelRow})>0,AVERAGE(E${excelRow}:H${excelRow}),"")` });
  });
  const wsBv = xlsxLib.utils.aoa_to_sheet(bvData);
  bvFormulas.forEach(fm => { wsBv[xlsxLib.utils.encode_cell({ r: fm.r, c: fm.c })] = { t: 'n', f: fm.f, z: '0.0' }; });
  wsBv['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 18 }];
  styleRange(wsBv, 0, 0, 0, 8, makeStyle({ bold: true, size: 10, fill: 'D2F1DA', align: 'center' }));
  if (bvData.length > 1) {
    styleRange(wsBv, 1, 0, bvData.length - 1, 8, makeStyle({ size: 10, align: 'left' }));
    styleRange(wsBv, 1, 0, bvData.length - 1, 1, makeStyle({ size: 10, align: 'center' }));
    styleRange(wsBv, 1, 3, bvData.length - 1, 3, makeStyle({ size: 10, align: 'center' }));
    [4, 5, 6, 7, 8].forEach(c => styleRange(wsBv, 1, c, bvData.length - 1, c, makeStyle({ bold: c === 8, size: 10, align: 'center', fill: c === 8 ? 'FFFF00' : null, numFmt: '0.0' })));
  }
  xlsxLib.utils.book_append_sheet(wb, wsBv, 'BAO_VE');

  // Reorder sheets: Council details -> SO_KHAO -> GVHD -> TM -> BAO_VE -> XEP_HANG -> TONG_KET -> DIEM_TONG_KET_TM (no AUDIT sheet)
  const ctSheets = wb.SheetNames.filter(n => n.startsWith('CT_'));
  const orderedNames = [
    ...ctSheets,
    'SO_KHAO',
    'GVHD',
    'TM',
    'BAO_VE',
    'XEP_HANG',
    'TONG_KET',
    'DIEM_TONG_KET_TM'
  ].filter(n => wb.SheetNames.includes(n));
  wb.SheetNames = orderedNames;

  const safeRoundSlug = (targetRound.slug || targetRound.id || 'Round').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Tong-ket_${safeRoundSlug}_${safeFmtToday()}.xlsx`;
  xlsxLib.writeFile(wb, filename);
  showToast(`✓ Đã xuất thành công file: ${filename}`, 'success');
  } catch (err) {
    console.error('[exportRoundSummaryToExcel] Failed:', err);
    showToast('Lỗi xuất Excel: ' + (err?.message || err), 'error');
  }
};

window.exportActivityCouncilsToExcel = function() {
  if (typeof XLSX === 'undefined') {
    showToast('Lỗi: Thư viện SheetJS chưa sẵn sàng!', 'error');
    return;
  }

  const actId = document.getElementById('export-activity-select')?.value;
  const roundId = document.getElementById('admin-scoring-round-select')?.value || state.selectedRoundId;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === actId);
  if (!act || !act.councils || act.councils.length === 0) {
    showToast('Vui lòng chọn mốc kế hoạch có Hội đồng hợp lệ!', 'warning');
    return;
  }

  const mode = document.querySelector('input[name="export_scores_mode"]:checked')?.value || 'selected';
  const wb = XLSX.utils.book_new();

  act.councils.forEach(council => {
    const isLetterMode = (act.scoringConfig?.mode === 'letter');
    const slots = getCouncilMemberSlots(council, act);
    const headerRow = ['STT', 'MSSV', 'Họ và tên'];
    slots.forEach(s => headerRow.push(`${s.label || s.name}${s.type === 'guest' ? ' (Khách)' : ''}`));
    if (isLetterMode) {
      headerRow.push('Kết quả chính thức', 'Điểm tham khảo');
    } else {
      headerRow.push('Điểm chính thức');
    }
    const cSheetName = sanitizeSheetName(council.name || council.id);
    const asgns = (act.councilStudentAssignments || [])
      .filter(a => a.councilId === council.id)
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    const sheetRows = [headerRow];
    let stt = 1;

    asgns.forEach(asgn => {
      const sid = asgn.studentId;
      const sObj = findStudentInRound(sid);
      const sName = sObj?.fullName || sObj?.studentName || sid;
      const official = getOfficialDefenseScore(sid, council, act, targetRound);

      const row = [stt++, sanitizeExcelCell(sid), sanitizeExcelCell(sName)];

      slots.forEach(s => {
        const assigned = council.membersBySlot?.[s.key];
        const scorerId = getCouncilMemberScorerId(assigned);
        const scoreKey = scorerId ? `${act.id}_${council.id}_${sid}_${scorerId}` : null;
        const score = scoreKey ? state.councilScores?.[scoreKey] : null;

        if (!assigned) {
          row.push('Chưa phân công');
        } else if (!score || score.status !== 'completed') {
          row.push('Chưa xong');
        } else {
          const isGuest = (s.type === 'guest');
          const isInc = isGuest ? (council.guestInclusion?.[sid]?.[s.key] !== false) : true;
          if (mode === 'all' && isGuest) {
            row.push(`${score.value} (${isInc ? 'LẤY' : 'BỎ'})`);
          } else {
            row.push(score.value);
          }
        }
      });

      if (isLetterMode) {
        row.push(official.isComplete && official.letterGrade ? official.letterGrade : '');
        row.push(official.isComplete && official.score !== null ? Number(official.score.toFixed(2)) : '');
      } else {
        row.push(official.isComplete && official.score !== null ? official.score : '');
      }
      sheetRows.push(row);
    });

    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, cSheetName);
  });

  const actSlug = (act.slug || act.id || 'Activity').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${actSlug}_Toan-bo-Hoi-dong_${fmtToday()}.xlsx`;
  XLSX.writeFile(wb, filename);
  showToast(`✓ Đã xuất thành công: ${filename}`, 'success');
};

window.exportSingleCouncilToExcel = function() {
  if (typeof XLSX === 'undefined') {
    showToast('Lỗi: Thư viện SheetJS chưa sẵn sàng!', 'error');
    return;
  }

  const actId = document.getElementById('export-council-activity-select')?.value;
  const councilId = document.getElementById('export-single-council-select')?.value;
  const roundId = document.getElementById('admin-scoring-round-select')?.value || state.selectedRoundId;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === actId);
  const council = (act?.councils || []).find(c => c.id === councilId);

  if (!act || !council) {
    showToast('Vui lòng chọn Mốc và Hội đồng hợp lệ!', 'warning');
    return;
  }

  const mode = document.querySelector('input[name="export_scores_mode"]:checked')?.value || 'selected';
  const wb = XLSX.utils.book_new();

  const isLetterMode = (act.scoringConfig?.mode === 'letter');
  const slots = getCouncilMemberSlots(council, act);
  const headerRow = ['STT', 'MSSV', 'Họ và tên'];
  slots.forEach(s => {
    headerRow.push(`${s.label || s.name}${s.type === 'guest' ? ' (Khách)' : ''}`);
  });
  if (isLetterMode) {
    headerRow.push('Kết quả chính thức', 'Điểm tham khảo');
  } else {
    headerRow.push('Điểm chính thức');
  }

  const asgns = (act.councilStudentAssignments || [])
    .filter(a => a.councilId === council.id)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const sheetRows = [headerRow];
  let stt = 1;

  asgns.forEach(asgn => {
    const sid = asgn.studentId;
    const sObj = findStudentInRound(sid);
    const sName = sObj?.fullName || sObj?.studentName || sid;
    const official = getOfficialDefenseScore(sid, council, act, targetRound);

    const row = [stt++, sanitizeExcelCell(sid), sanitizeExcelCell(sName)];

    slots.forEach(s => {
      const assigned = council.membersBySlot?.[s.key];
      const scorerId = getCouncilMemberScorerId(assigned);
      const scoreKey = scorerId ? `${act.id}_${council.id}_${sid}_${scorerId}` : null;
      const score = scoreKey ? state.councilScores?.[scoreKey] : null;

      if (!assigned) {
        row.push('Chưa phân công');
      } else if (!score || score.status !== 'completed') {
        row.push('Chưa xong');
      } else {
        const isGuest = (s.type === 'guest');
        const isInc = isGuest ? (council.guestInclusion?.[sid]?.[s.key] !== false) : true;
        if (mode === 'all' && isGuest) {
          row.push(`${score.value} (${isInc ? 'LẤY' : 'BỎ'})`);
        } else {
          row.push(score.value);
        }
      }
    });

    if (isLetterMode) {
      row.push(official.isComplete && official.letterGrade ? official.letterGrade : '');
      row.push(official.isComplete && official.score !== null ? Number(official.score.toFixed(2)) : '');
    } else {
      row.push(official.isComplete && official.score !== null ? official.score : '');
    }
    sheetRows.push(row);
  });

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  const cSheetName = sanitizeSheetName(council.name || 'Hoi_Dong');
  XLSX.utils.book_append_sheet(wb, ws, cSheetName);

  const actSlug = (act.slug || act.id || 'Bao-ve').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cSlug = (council.slug || council.name || 'HD').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${actSlug}_${cSlug}_${fmtToday()}.xlsx`;
  XLSX.writeFile(wb, filename);
  showToast(`✓ Đã xuất thành công: ${filename}`, 'success');
};

window.exportAuditLogsToExcel = function() {
  if (typeof XLSX === 'undefined') {
    showToast('Lỗi: Thư viện SheetJS chưa sẵn sàng!', 'error');
    return;
  }

  const roundId = document.getElementById('admin-scoring-round-select')?.value || state.selectedRoundId;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  if (!targetRound) return;

  const wb = XLSX.utils.book_new();
  const logs = targetRound.auditLogs || [];

  const auditData = [
    ['Thời gian', 'Hành động', 'Mã Đợt / Hội đồng', 'Sinh viên', 'Người chấm', 'Điểm cũ', 'Điểm mới', 'Người thực hiện', 'Vai trò', 'Lý do']
  ];

  logs.forEach(l => {
    auditData.push([
      fmt24h(l.createdAt),
      sanitizeExcelCell(l.action || 'calibration'),
      sanitizeExcelCell(l.councilId || l.roundId || ''),
      sanitizeExcelCell(l.studentName || l.studentId || ''),
      sanitizeExcelCell(l.scorerName || ''),
      l.originalValue ?? '',
      l.newValue ?? '',
      sanitizeExcelCell(l.adjustedByName || l.adjustedById || ''),
      sanitizeExcelCell(l.adjustedByRole || ''),
      sanitizeExcelCell(l.reason || '')
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(auditData);
  XLSX.utils.book_append_sheet(wb, ws, 'AUDIT_LOGS');

  const filename = `Audit_Logs_${fmtToday()}.xlsx`;
  XLSX.writeFile(wb, filename);
  showToast(`✓ Đã xuất nhật ký kiểm toán: ${filename}`, 'success');
};

function fmtToday() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}
