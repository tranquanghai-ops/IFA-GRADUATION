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

    // Hydrate reviewDecisions for this round so council member scores are always present in Excel export
    try {
      state.councilScores = state.councilScores || {};
      const decSnap = await getDocs(collection(db, 'graduationRounds', roundId, 'reviewDecisions'));
      if (decSnap && !decSnap.empty) {
        decSnap.docs.forEach(d => {
          const data = d.data();
          if (!data || !data.activityId || !data.councilId || !data.studentId) return;
          const resolvedScorer = data.scorerId || data.scorerEmail || data.decidedBy || d.id;
          state.councilScores[`${data.activityId}_${data.councilId}_${data.studentId}_${resolvedScorer}`] = data;
        });
      }
    } catch (e) {
      console.warn('[exportRoundSummaryToExcel] Could not hydrate reviewDecisions:', e?.message || e);
    }

    const mode = document.querySelector('input[name="export_scores_mode"]:checked')?.value || 'selected';
    const wb = xlsxLib.utils.book_new();

  // 0. DIEM_TONG_KET_TM SHEET (matches Excel template "ĐIỂM TỔNG + TM" with live Excel formulas)
  const ranking = computeRoundRanking(roundId);
  const allExportStudents = ranking.rankedStudents.concat(ranking.incompleteStudents);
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
    [`TỔNG KẾT ĐIỂM HỘI ĐỒNG BẢO VỆ ĐỒ ÁN TỐT NGHIỆP — ${targetRound.title || targetRound.id}`],
    [],
    ['TT', 'MSSV', 'HỌ VÀ TÊN', 'ĐỀ TÀI', 'PHẦN LÝ LUẬN', '', '', '', '', 'HỘI ĐỒNG', 'PHẦN THIẾT KẾ', '', '', '', '', 'NCKH', 'TỔNG KẾT ĐIỂM'],
    ['', '', '', '', 'GVHD', 'ĐIỂM TM GVHD', 'GVPB', 'ĐIỂM TM GVPB', 'TBC ĐIỂM LÝ LUẬN', '', 'ĐIỂM GVHD (TK)', 'CHỦ TỊCH HĐ', 'ỦY VIÊN HĐ', 'THƯ KÝ HĐ', 'TBC ĐIỂM THIẾT KẾ', '', '']
  ];
  const tkTmFormulas = [];
  allExportStudents.forEach((st, idx) => {
    const sObj = findStudentInRound(st.studentId) || {};
    const topicTitle = (typeof window.getOfficialApprovedTopicTitle === 'function')
      ? window.getOfficialApprovedTopicTitle(sObj, sObj.topicTitle || '')
      : (sObj.topicTitle || '');
    const gvhdName = formatStudentSupervisorsForDisplay(sObj);
    const tmHd = targetRound.thesisScores?.[st.studentId]?.hd?.score;
    const tmPb = targetRound.thesisScores?.[st.studentId]?.pb?.score;
    const gvpbName = targetRound.thesisScores?.[st.studentId]?.pb?.scorerName || sObj.reviewerName || '';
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
  const wsTkTm = XLSX.utils.aoa_to_sheet(tkTmAoa);
  tkTmFormulas.forEach(fm => {
    const addr = XLSX.utils.encode_cell({ r: fm.r, c: fm.c });
    wsTkTm[addr] = { t: 'n', f: fm.f };
  });
  wsTkTm['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 16 } },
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
    { wch: 24 }, { wch: 13 }, { wch: 24 }, { wch: 13 }, { wch: 14 },
    { wch: 10 },
    { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 14 },
    { wch: 8 }, { wch: 14 }
  ];
  XLSX.utils.book_append_sheet(wb, wsTkTm, 'DIEM_TONG_KET_TM');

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
        .filter(a => a.councilId === council.id)
        .sort((a, b) => (a.order || 0) - (b.order || 0));
      if (slots.length === 0 || cAssignments.length === 0) return;

      const dAoa = [];
      const dMerges = [];
      const dFormulas = [];

      slots.forEach((s, slotIdx) => {
        if (slotIdx > 0) dAoa.push([]);
        const assigned = membersBySlot[s.key];
        const mName = assigned?.memberName || assigned?.name || 'Chưa phân công';
        const roleLabel = String(s.label || s.name || s.key).toUpperCase();
        const bannerRow = dAoa.length;
        dAoa.push([`${roleLabel} - ${mName}`]);
        dMerges.push({ s: { r: bannerRow, c: 0 }, e: { r: bannerRow, c: totalDetailCols - 1 } });

        dAoa.push(isRubric
          ? ['STT', 'MSSV', 'Họ và tên', 'Đề tài', 'GVHD', ...rubric.map(c => `${c.label} (${c.maxScore} điểm)`), 'TỔNG ĐIỂM', 'Nhận xét']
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
          const gvhd = formatStudentSupervisorsForDisplay(sObj);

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

      const wsD = XLSX.utils.aoa_to_sheet(dAoa);
      dFormulas.forEach(fm => {
        const addr = XLSX.utils.encode_cell({ r: fm.r, c: fm.c });
        wsD[addr] = { t: 'n', f: fm.f };
      });
      wsD['!merges'] = dMerges;
      wsD['!cols'] = isRubric
        ? [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 40 }, { wch: 24 }, ...rubric.map(() => ({ wch: 16 })), { wch: 14 }, { wch: 30 }]
        : [{ wch: 6 }, { wch: 12 }, { wch: 24 }, { wch: 40 }, { wch: 24 }, { wch: 14 }, { wch: 30 }];
      const safeSheet = sanitizeSheetName(`CT_${council.name || council.id}`);
      XLSX.utils.book_append_sheet(wb, wsD, safeSheet);
    });
  }

  // 1. TONG_KET SHEET
  const tongKetData = [
    ['STT', 'MSSV', 'Họ và tên', 'GVHD', 'Điểm GVHD', 'TM HD', 'TM PB', 'TM Final', 'Điểm Bảo vệ', 'Điểm Tổng kết', 'Hạng', 'Danh hiệu']
  ];

  let stt = 1;
  ranking.rankedStudents.forEach(st => {
    tongKetData.push([
      stt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(formatStudentSupervisorsForDisplay(findStudentInRound(st.studentId))),
      st.components?.gvhd?.raw ?? '',
      targetRound.thesisScores?.[st.studentId]?.hd?.score ?? '',
      targetRound.thesisScores?.[st.studentId]?.pb?.score ?? '',
      st.components?.tm?.raw ?? '',
      st.components?.defense?.raw ?? '',
      st.rawScore ?? '',
      st.rank,
      sanitizeExcelCell(st.title || '')
    ]);
  });

  ranking.incompleteStudents.forEach(st => {
    tongKetData.push([
      stt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(formatStudentSupervisorsForDisplay(findStudentInRound(st.studentId))),
      st.components?.gvhd?.raw ?? '',
      targetRound.thesisScores?.[st.studentId]?.hd?.score ?? '',
      targetRound.thesisScores?.[st.studentId]?.pb?.score ?? '',
      st.components?.tm?.raw ?? '',
      st.components?.defense?.raw ?? '',
      'Chưa đủ',
      '--',
      '--'
    ]);
  });

  const wsTongKet = XLSX.utils.aoa_to_sheet(tongKetData);
  XLSX.utils.book_append_sheet(wb, wsTongKet, 'TONG_KET');

  // 2. XEP_HANG SHEET
  const xepHangData = [
    ['Hạng', 'MSSV', 'Họ và tên', 'Điểm hiển thị', 'Điểm chi tiết (Raw)', 'Danh hiệu', 'Ghi chú đồng điểm']
  ];
  ranking.rankedStudents.forEach(st => {
    xepHangData.push([
      st.rank,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      st.displayScore,
      st.rawScore,
      sanitizeExcelCell(st.title || ''),
      st.isTie ? 'Đồng điểm' : ''
    ]);
  });
  const wsXepHang = XLSX.utils.aoa_to_sheet(xepHangData);
  XLSX.utils.book_append_sheet(wb, wsXepHang, 'XEP_HANG');

  // 3. SO_KHAO SHEET
  const soKhaoData = [
    ['STT', 'MSSV', 'Họ và tên', 'Điểm Sơ khảo TB', 'Số lượt chấm hợp lệ', 'Ghi chú']
  ];
  let skStt = 1;
  ranking.rankedStudents.concat(ranking.incompleteStudents).forEach(st => {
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
  const wsSoKhao = XLSX.utils.aoa_to_sheet(soKhaoData);
  XLSX.utils.book_append_sheet(wb, wsSoKhao, 'SO_KHAO');

  // 4. GVHD SHEET
  const gvhdData = [
    ['STT', 'MSSV', 'Họ và tên', 'GVHD chính', 'GVHD 2', 'Điểm GVHD', 'Người nhập điểm']
  ];
  let gvStt = 1;
  ranking.rankedStudents.concat(ranking.incompleteStudents).forEach(st => {
    const sc = targetRound.supervisorScores?.[st.studentId];
    const sObj = findStudentInRound(st.studentId);
    const officials = getOfficialSupervisors(sObj) || [];
    const primary = officials.find(o => o.role === 'primary')?.supervisorName || officials[0]?.supervisorName || '';
    const support = officials.filter(o => o.role === 'support').map(o => o.supervisorName).join(', ');
    gvhdData.push([
      gvStt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(primary),
      sanitizeExcelCell(support),
      (sc && sc.status === 'completed') ? sc.score : '',
      sanitizeExcelCell(sc?.scorerName || '')
    ]);
  });
  const wsGvhd = XLSX.utils.aoa_to_sheet(gvhdData);
  XLSX.utils.book_append_sheet(wb, wsGvhd, 'GVHD');

  // 5. TM SHEET
  const tmData = [
    ['STT', 'MSSV', 'Họ và tên', 'GVHD', 'GVPB', 'TM HD', 'TM PB', 'TM Final']
  ];
  let tmStt = 1;
  ranking.rankedStudents.concat(ranking.incompleteStudents).forEach(st => {
    const tm = targetRound.thesisScores?.[st.studentId];
    tmData.push([
      tmStt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      sanitizeExcelCell(tm?.hd?.scorerName || ''),
      sanitizeExcelCell(tm?.pb?.scorerName || ''),
      (tm?.hd?.status === 'completed') ? tm.hd.score : '',
      (tm?.pb?.status === 'completed') ? tm.pb.score : '',
      getThesisFinalScore(st.studentId, roundId) ?? ''
    ]);
  });
  const wsTm = XLSX.utils.aoa_to_sheet(tmData);
  XLSX.utils.book_append_sheet(wb, wsTm, 'TM');

  // 6. BAO_VE SHEET
  const bvData = [
    ['STT', 'MSSV', 'Họ và tên', 'Hội đồng', 'CT', 'UV', 'TK', 'Điểm Bảo vệ chính thức']
  ];
  let bvStt = 1;
  ranking.rankedStudents.concat(ranking.incompleteStudents).forEach(st => {
    const dScore = getStudentDefenseScore(st.studentId, roundId);
    bvData.push([
      bvStt++,
      sanitizeExcelCell(st.studentId),
      sanitizeExcelCell(st.fullName),
      '--',
      '',
      '',
      '',
      dScore !== null ? dScore : ''
    ]);
  });
  const wsBv = XLSX.utils.aoa_to_sheet(bvData);
  XLSX.utils.book_append_sheet(wb, wsBv, 'BAO_VE');

  // 7. AUDIT SHEET
  const logs = targetRound.auditLogs || [];
  const auditData = [
    ['Thời gian', 'Hành động', 'Mã Đợt / Hội đồng', 'Sinh viên', 'Người chấm', 'Điểm cũ', 'Điểm mới', 'Người thực hiện', 'Lý do']
  ];
  logs.forEach(l => {
    auditData.push([
      safeFmt24h(l.createdAt),
      sanitizeExcelCell(l.action || 'calibration'),
      sanitizeExcelCell(l.councilId || l.roundId || ''),
      sanitizeExcelCell(l.studentName || l.studentId || ''),
      sanitizeExcelCell(l.scorerName || ''),
      l.originalValue ?? '',
      l.newValue ?? '',
      sanitizeExcelCell(l.adjustedByName || l.adjustedById || ''),
      sanitizeExcelCell(l.reason || '')
    ]);
  });
  const wsAudit = xlsxLib.utils.aoa_to_sheet(auditData);
  xlsxLib.utils.book_append_sheet(wb, wsAudit, 'AUDIT');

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
