/**
 * IFA+ Graduation — Council Live Scoring & Admin Monitor Submodule
 */
import { DEFAULT_LETTER_GRADE_SCALE, normalizeLetterGradeOptions } from '../planning/activities-manager.js';
import { getCouncilMemberScorerId, getCouncilMemberSlots } from './council-score-helpers.js';
import { normalizeBoundedScoreInput } from './council-score-input.js';

function getActiveCouncilScorerId() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const round = (state.rounds || []).find(r => r.id === roundId);
  const activity = (round?.activities || []).find(a => a.id === activityId);
  const council = (activity?.councils || []).find(c => c.id === councilId);
  return window.resolveCouncilScorerId(council, auth, getEffectiveActor());
}
const findStudentInRound = (sid, roundId) => {
  if (typeof window !== 'undefined' && typeof window.getStudentFullProfile === 'function') {
    const r = (state.rounds || []).find(rd => rd.id === (roundId || state.activeCouncilWorkspace?.roundId || state.selectedAssessmentRoundId || state.selectedRoundId)) || state.activeRound;
    const act = (r?.activities || []).find(a => a.id === state.activeCouncilWorkspace?.activityId);
    const council = (act?.councils || []).find(c => c.id === state.activeCouncilWorkspace?.councilId);
    return window.getStudentFullProfile(sid, act, council, r);
  }
  if (typeof window !== 'undefined' && typeof window.findStudentInRound === 'function') {
    return window.findStudentInRound(sid, roundId);
  }
  const r = (state.rounds || []).find(rd => rd.id === (roundId || state.activeCouncilWorkspace?.roundId || state.selectedAssessmentRoundId || state.selectedRoundId)) || state.activeRound;
  const all = (state.adminReviewData?.registrations && state.adminReviewData.registrations.length > 0)
    ? state.adminReviewData.registrations
    : (r?.eligibleStudents || r?.registrations || []);
  const found = all.find(s => (s.mssv || s.studentId) === sid);
  return found || { studentId: sid, mssv: sid };
};
function renderScoringSection() {
  const container = document.getElementById('cws-scoring-section');
  if (!container) return;

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);

  const scoringEnabled = Boolean(act?.scoringConfig?.enabled !== false && (act?.councilEnabled || act?.scoringConfig?.enabled));
  if (!scoringEnabled || auth?.canScore === false) {
    if (auth?.canScore === false) {
      container.classList.remove('hidden');
      const roleName = auth?.roleName || 'Hỗ trợ Hội đồng';
      container.innerHTML = `
        <div class="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-1.5 my-2">
          <div class="inline-flex p-2 bg-slate-100 rounded-full text-slate-500 text-lg">📝🚫</div>
          <h4 class="font-bold text-slate-700 text-xs sm:text-sm">Vị trí không tham gia chấm điểm</h4>
          <p class="text-[11px] text-slate-500 max-w-md mx-auto">Tài khoản này được phân công vai trò <strong>${typeof escapeHtml === 'function' ? escapeHtml(roleName) : roleName}</strong> (chỉ theo dõi thứ tự, thời gian và sinh viên đang trình bày, không có quyền chấm điểm).</p>
        </div>
      `;
      return;
    }
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  const sid = state.activeCouncilSelectedStudentId;
  const myScorerId = getActiveCouncilScorerId();
  const scoreKey = `${activityId}_${councilId}_${sid}_${myScorerId}`;
  const savedScore = state.councilScores?.[scoreKey];
  if (savedScore?.status === 'completed') {
    delete state.councilLocalDrafts?.[sid];
    clearCouncilDraftFromStorage(roundId, activityId, councilId, myScorerId, sid);
  } else {
    hydrateCouncilDraftFromStorage(roundId, activityId, councilId, myScorerId, sid, savedScore);
  }
  const draft = state.councilLocalDrafts?.[sid];

  // Resolve current working values
  const currentVal = draft?.value !== undefined ? draft.value : (savedScore?.value ?? '');
  const currentComment = draft?.comment !== undefined ? draft.comment : (savedScore?.comment ?? '');
  const isCompleted = savedScore?.status === 'completed';
  const councilEnded = (council.status === 'ended' || council.status === 'completed');

  // Count draft scores across all students assigned to this council for current scorer
  const assignments = (act?.councilStudentAssignments || []).filter(a => a.councilId === councilId);
  let councilDraftsCount = 0;
  assignments.forEach(asgn => {
    const k = `${activityId}_${councilId}_${asgn.studentId}_${myScorerId}`;
    const sc = state.councilScores?.[k];
    const hasLocalDraft = Boolean((state.councilLocalDrafts?.[asgn.studentId]?.value !== undefined && state.councilLocalDrafts?.[asgn.studentId]?.value !== '') || state.councilLocalDrafts?.[asgn.studentId]?.components);
    if (sc?.status === 'draft' || (sc?.status !== 'completed' && hasLocalDraft)) {
      councilDraftsCount++;
    }
  });

  const batchFinalizeBtnHtml = councilDraftsCount > 0 ? `
    <button type="button" onclick="batchFinalizeAllCouncilScores()" class="cws-score-action w-full sm:w-auto px-3.5 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5" title="Hoàn tất và nộp tất cả ${councilDraftsCount} phiếu điểm đang lưu tạm trong hội đồng này">
      <span>✓ Hoàn tất chấm tất cả</span>
      <span class="px-1.5 py-0.2 bg-white/20 rounded-full text-[10px] font-mono">${councilDraftsCount}</span>
    </button>
  ` : '';

  const scoringConfig = act.scoringConfig || { enabled: true, mode: 'defense_rubric' };
  const mode = scoringConfig.mode || 'defense_rubric';

  let inputHtml = '';
  if (mode === 'letter') {
    const rawOpts = (act.scoringConfig.letterOptions && act.scoringConfig.letterOptions.length > 0)
      ? act.scoringConfig.letterOptions
      : (typeof DEFAULT_LETTER_GRADE_SCALE !== 'undefined' ? DEFAULT_LETTER_GRADE_SCALE : []);
    const opts = normalizeLetterGradeOptions(rawOpts);

    // Helper for rendering a single letter button
    const renderLetterBtn = (o) => {
      if (!o) return '';
      const isSelected = Boolean(currentVal) && (String(currentVal).trim().toUpperCase() === String(o.key || o.code).trim().toUpperCase());
      const standardLabel = DEFAULT_LETTER_GRADE_SCALE.find(item => item.key === String(o.key || o.code))?.label;
      return `
        <button type="button" ${isCompleted ? 'disabled' : ''} onclick="onSelectLetterScore('${o.key}')" class="p-2 sm:p-2.5 rounded-xl border text-center transition-all ${isSelected ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500 font-black text-emerald-950 shadow-xs' : 'bg-white border-slate-200 hover:border-slate-300 font-semibold text-slate-700 hover:bg-slate-50'} ${isCompleted ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'}">
          <span class="text-sm sm:text-base block font-mono font-black text-emerald-700">${o.key}</span>
          <span class="text-[10px] sm:text-[11px] block mt-0.5 text-slate-600 truncate">${standardLabel || o.label || o.description || ''}</span>
        </button>
      `;
    };

    // Group A tier (ordered: A-, A, A+)
    const aOrder = ['A-', 'A', 'A+'];
    const aOpts = aOrder.map(k => opts.find(o => o.key === k || o.code === k)).filter(Boolean);
    // If standard keys not found, fallback to any A
    const allA = opts.filter(o => String(o.key).startsWith('A') || String(o.code).startsWith('A'));
    const finalAOpts = aOpts.length > 0 ? aOpts : allA;

    // Group B tier (ordered: B-, B, B+)
    const bOrder = ['B-', 'B', 'B+'];
    const bOpts = bOrder.map(k => opts.find(o => o.key === k || o.code === k)).filter(Boolean);
    const allB = opts.filter(o => String(o.key).startsWith('B') || String(o.code).startsWith('B'));
    const finalBOpts = bOpts.length > 0 ? bOpts : allB;

    // Group C tier (ordered: C-, C, C+)
    const cOrder = ['C-', 'C', 'C+'];
    const cOpts = cOrder.map(k => opts.find(o => o.key === k || o.code === k)).filter(Boolean);
    const allC = opts.filter(o => String(o.key).startsWith('C') || String(o.code).startsWith('C'));
    const finalCOpts = cOpts.length > 0 ? cOpts : allC;

    // Any other tiers (D, F, etc.) — exclude special absent marker 'V' (rendered separately below)
    const usedSet = new Set([...finalAOpts, ...finalBOpts, ...finalCOpts].filter(Boolean));
    const otherOpts = opts.filter(o => !usedSet.has(o) && String(o.key || o.code).trim().toUpperCase() !== 'V').sort((a, b) => {
      const order = ['D-', 'D', 'D+'];
      return order.indexOf(String(a.key || a.code)) - order.indexOf(String(b.key || b.code));
    });
    const isAbsentSelected = Boolean(currentVal) && String(currentVal).trim().toUpperCase() === 'V';

    inputHtml = `
      <div class="space-y-2">
        <label class="font-bold text-slate-800 text-xs block mb-1">Mức điểm / Đánh giá (*):</label>

        <!-- A-, A, A+ (3 COLUMNS) -->
        ${finalAOpts.length > 0 ? `
          <div class="grid grid-cols-3 gap-2">
            ${finalAOpts.map(o => renderLetterBtn(o)).join('')}
          </div>
        ` : ''}

        <!-- ROW 3: B-, B, B+ (3 COLUMNS) -->
        ${finalBOpts.length > 0 ? `
          <div class="grid grid-cols-3 gap-2">
            ${finalBOpts.map(o => renderLetterBtn(o)).join('')}
          </div>
        ` : ''}

        <!-- ROW 4: C-, C, C+ (3 COLUMNS) -->
        ${finalCOpts.length > 0 ? `
          <div class="grid grid-cols-3 gap-2">
            ${finalCOpts.map(o => renderLetterBtn(o)).join('')}
          </div>
        ` : ''}

        <!-- OTHER ROWS (D, F, etc.) -->
        ${otherOpts.length > 0 ? `
          <div class="grid grid-cols-3 gap-2">
            ${otherOpts.map(o => renderLetterBtn(o)).join('')}
          </div>
        ` : ''}

        <!-- ABSENT OPTION (V - Vắng) -->
        <div class="pt-1">
          <button type="button" ${isCompleted ? 'disabled' : ''} onclick="onSelectLetterScore('V')" class="w-full p-2 sm:p-2.5 rounded-xl border text-center transition-all flex items-center justify-center gap-2 ${isAbsentSelected ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500 font-black text-rose-900 shadow-xs' : 'bg-white border-dashed border-rose-300 hover:border-rose-400 hover:bg-rose-50/40 font-semibold text-rose-700'} ${isCompleted ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'}">
            <span class="text-sm sm:text-base font-mono font-black">V</span>
            <span class="text-xs sm:text-sm">— Vắng mặt (Không trình bày)</span>
          </button>
        </div>

        <input type="hidden" id="cws-score-input-letter" value="${currentVal}">
      </div>
    `;
  } else if (mode === 'defense_rubric') {
    const rubric = act.scoringConfig.rubric || [
      { id: 'crit_idea', key: 'idea', label: 'Ý tưởng', maxScore: 4, order: 1 },
      { id: 'crit_prac', key: 'practicality', label: 'Tính ứng dụng', maxScore: 3, order: 2 },
      { id: 'crit_tech', key: 'technique', label: 'Kỹ thuật thể hiện', maxScore: 2, order: 3 },
      { id: 'crit_pres', key: 'presentation', label: 'Trình bày', maxScore: 1, order: 4 }
    ];
    const components = { ...(savedScore?.components || {}), ...(draft?.components || {}) };

    let compSum = 0;
    const compRows = rubric.map(crit => {
      const cVal = components[crit.key] !== undefined ? components[crit.key] : '';
      if (cVal !== '' && !isNaN(Number(cVal))) {
        compSum += Number(cVal);
      }
      return `
        <div class="cws-rubric-row p-3 bg-slate-50 border border-slate-200 rounded-xl">
          <div class="min-w-0">
            <label for="cws-rubric-input-${crit.key}" class="font-bold text-slate-800 text-sm">${crit.label}</label>
            ${crit.description ? `<p class="text-xs text-slate-600 mt-1">${crit.description}</p>` : ''}
          </div>
          <div class="cws-rubric-entry">
            <input type="number" id="cws-rubric-input-${crit.key}" data-crit-key="${crit.key}" data-max-score="${crit.maxScore}" value="${cVal}" min="0" max="${crit.maxScore}" step="0.1" ${isCompleted ? 'disabled' : ''} oninput="onRubricComponentChange('${crit.key}', this.value)" placeholder="0 – ${crit.maxScore}" class="w-full min-w-0 p-2 border border-slate-300 rounded-lg text-sm font-mono font-bold text-right ${isCompleted ? 'bg-slate-100' : 'bg-white focus:ring-2 focus:ring-indigo-500'}">
            <span class="text-xs text-slate-600 font-mono font-bold whitespace-nowrap">/${crit.maxScore} điểm</span>
          </div>
        </div>
      `;
    }).join('');

    const totalValNum = currentVal !== '' && !isNaN(Number(currentVal)) ? Number(currentVal) : null;
    const hasMismatch = (totalValNum !== null && Math.abs(compSum - totalValNum) >= 0.000001);

    inputHtml = `
      <div class="space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-1">
          <label class="font-bold text-slate-800 text-sm">Chấm điểm theo Rubric Bảo vệ (Defense Rubric):</label>
          <button type="button" ${isCompleted ? 'disabled' : ''} onclick="syncRubricSumToTotal()" class="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold border border-indigo-200 transition-colors">
            ∑ Cộng tiêu chí vào Điểm tổng
          </button>
        </div>

        <div class="space-y-2">
          ${compRows}
        </div>

        <div class="cws-rubric-row p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl">
          <div class="min-w-0">
            <label for="cws-score-input-numeric" class="font-bold text-indigo-950 text-sm block">Điểm Tổng kết Bảo vệ (*):</label>
            <span class="text-xs text-indigo-700">Tổng các tiêu chí: <strong id="cws-rubric-comp-sum">${compSum.toFixed(2)}</strong></span>
          </div>
          <div class="cws-rubric-entry">
            <input type="number" id="cws-score-input-numeric" value="${currentVal}" min="0" max="10" step="0.1" oninput="onScoreInputChange(this.value)" ${isCompleted ? 'disabled' : ''} placeholder="0 – 10" class="w-full min-w-0 p-2 border border-rose-200 rounded-xl font-mono text-base font-black text-rose-700 text-right ${isCompleted ? 'bg-slate-100' : 'bg-white focus:ring-2 focus:ring-rose-500'}">
            <span class="text-xs text-slate-600 font-mono font-bold whitespace-nowrap">/10 điểm</span>
          </div>
        </div>

          <div id="cws-rubric-mismatch-warning" class="${hasMismatch ? '' : 'hidden'} p-2.5 bg-amber-100/70 border border-amber-300 rounded-xl text-amber-900 text-sm font-semibold flex items-center gap-2">
            <span>⚠️</span>
            <span id="cws-rubric-mismatch-text">Tổng tiêu chí (${compSum.toFixed(2)}) chưa khớp với Điểm tổng (${totalValNum})! Vui lòng bấm "Cộng tiêu chí vào Điểm tổng" hoặc điều chỉnh trước khi hoàn tất.</span>
          </div>
      </div>
    `;
  } else {
    const nCfg = act.scoringConfig.numericConfig || { min: 0, max: 10, step: 0.1 };
    inputHtml = `
      <div>
        <div class="flex items-center justify-between mb-1">
          <label for="cws-score-input-numeric" class="font-bold text-slate-800 text-sm">Điểm đánh giá (*) [Thang điểm ${nCfg.min} – ${nCfg.max}]:</label>
          <span class="text-xs text-slate-500 font-mono">Bước điểm: ${nCfg.step}</span>
        </div>
        <div class="flex items-center gap-3">
          <input type="number" id="cws-score-input-numeric" value="${currentVal}" min="${nCfg.min}" max="${nCfg.max}" step="${nCfg.step}" oninput="onScoreInputChange(this.value)" ${isCompleted ? 'disabled' : ''} placeholder="${nCfg.min} – ${nCfg.max}" class="w-36 p-2 border border-rose-200 rounded-xl font-mono text-base font-black text-rose-700 ${isCompleted ? 'bg-slate-100' : 'bg-white focus:ring-2 focus:ring-rose-500'}">
          <span class="text-sm text-slate-600 font-semibold">/ ${nCfg.max} điểm</span>
        </div>
      </div>
    `;
  }

  // Action buttons
  let actionsHtml = '';
  if (isCompleted) {
    actionsHtml = `
      <div class="flex items-center justify-between gap-2 p-3 bg-emerald-50/60 border border-emerald-200 rounded-xl flex-wrap">
        <span class="font-bold text-emerald-800 text-xs flex items-center gap-1.5">
          <span>✓</span> Bạn đã hoàn tất chấm lúc ${fmt24h(savedScore.completedAt || savedScore.updatedAt)}
        </span>
        <div class="flex items-center justify-center gap-2 flex-wrap w-full sm:w-auto">
          ${batchFinalizeBtnHtml}
          ${!councilEnded ? `
            <button type="button" onclick="reopenCurrentScore()" class="px-3 py-1.5 bg-white hover:bg-slate-100 border border-emerald-300 text-emerald-800 rounded-lg text-xs font-bold shadow-xs cursor-pointer">
              ✏️ Mở lại để sửa
            </button>
          ` : ''}
        </div>
      </div>
    `;
  } else {
    actionsHtml = `
      <div class="flex flex-col items-center gap-2 pt-2 border-t border-slate-100">
        <button type="button" onclick="saveCurrentScore(true)" class="cws-score-action w-full sm:w-auto px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer">
          <span>✓</span> <span>Hoàn tất chấm SV này</span>
        </button>
        ${batchFinalizeBtnHtml}
      </div>
    `;
  }

  container.innerHTML = `
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <h3 class="font-black text-base text-slate-900 tracking-tight flex items-center gap-1.5">
        <span>📝</span> PHIẾU CHẤM ĐIỂM CỦA BẠN
      </h3>
    </div>

    ${inputHtml}

    <div>
      <label class="font-bold text-slate-800 text-sm block mb-1">Nhận xét chuyên môn (không bắt buộc):</label>
      <textarea id="cws-score-comment" rows="4" ${isCompleted ? 'disabled' : ''} oninput="onScoreCommentChange(this.value)" placeholder="Góp ý chuyên môn, ưu khuyết điểm cho sinh viên..." class="w-full p-3 border border-slate-300 rounded-xl text-sm resize-y min-h-[100px] ${isCompleted ? 'bg-slate-100 text-slate-600' : 'bg-white focus:ring-2 focus:ring-blue-500'}" style="resize: vertical; min-height: 100px;">${escapeHtml(currentComment)}</textarea>
    </div>

    ${actionsHtml}

    <p class="text-[10px] text-slate-400 italic">🔒 Điểm và nhận xét của bạn được bảo mật riêng tư, các thành viên khác trong Hội đồng và Sinh viên không thể xem chi tiết điểm này.</p>
  `;
}

window.onSelectLetterScore = function(key) {
  const sid = state.activeCouncilSelectedStudentId;
  const draft = state.councilLocalDrafts?.[sid];
  const { activityId, councilId } = state.activeCouncilWorkspace || {};
  const myScorerId = getActiveCouncilScorerId();
  const scoreKey = (activityId && councilId && sid && myScorerId) ? `${activityId}_${councilId}_${sid}_${myScorerId}` : null;
  const savedScore = scoreKey ? state.councilScores?.[scoreKey] : null;
  const currentVal = draft?.value !== undefined ? draft.value : (savedScore?.value ?? '');

  // Toggle off: If clicking the currently selected letter, unselect it (set to '')
  const isAlreadySelected = Boolean(currentVal) && String(currentVal).trim().toUpperCase() === String(key).trim().toUpperCase();
  const nextVal = isAlreadySelected ? '' : key;

  const input = document.getElementById('cws-score-input-letter');
  if (input) input.value = nextVal;
  onScoreInputChange(nextVal);
  renderScoringSection();
};

const _councilDraftTimers = new Map();

function getCouncilDraftStorageKey(roundId, activityId, councilId, scorerId, sid) {
  return `ifa_cws_draft_${roundId}_${activityId}_${councilId}_${scorerId}_${sid}`;
}

function clearCouncilDraftFromStorage(roundId, activityId, councilId, scorerId, sid) {
  try {
    if (typeof localStorage === 'undefined' || !roundId || !activityId || !councilId || !scorerId || !sid) return;
    localStorage.removeItem(getCouncilDraftStorageKey(roundId, activityId, councilId, scorerId, sid));
  } catch (e) {}
}

function persistCouncilDraftToStorage(sid) {
  try {
    if (typeof localStorage === 'undefined' || !sid) return;
    const { roundId, activityId, councilId } = state.activeCouncilWorkspace || {};
    const scorerId = getActiveCouncilScorerId();
    if (!roundId || !activityId || !councilId || !scorerId) return;
    const draft = state.councilLocalDrafts?.[sid];
    if (!draft) return;
    const scoreKey = `${activityId}_${councilId}_${sid}_${scorerId}`;
    const existing = state.councilScores?.[scoreKey] || {};
    const mergedComponents = (draft.components && Object.keys(draft.components).length > 0)
      ? { ...(existing.components || {}), ...draft.components }
      : { ...(existing.components || {}) };
    const payload = {
      value: draft.value ?? '',
      comment: draft.comment ?? '',
      components: mergedComponents,
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem(getCouncilDraftStorageKey(roundId, activityId, councilId, scorerId, sid), JSON.stringify(payload));
  } catch (e) {}
}

function hydrateCouncilDraftFromStorage(roundId, activityId, councilId, scorerId, sid, savedScore) {
  try {
    if (typeof localStorage === 'undefined' || !roundId || !activityId || !councilId || !scorerId || !sid) return;
    if (state.councilLocalDrafts?.[sid]) return;
    const raw = localStorage.getItem(getCouncilDraftStorageKey(roundId, activityId, councilId, scorerId, sid));
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    const localMs = parsed.updatedAt ? new Date(parsed.updatedAt).getTime() : 0;
    const savedMs = savedScore?.updatedAt ? new Date(savedScore.updatedAt).getTime() : 0;
    if (savedScore && savedMs >= localMs) {
      localStorage.removeItem(getCouncilDraftStorageKey(roundId, activityId, councilId, scorerId, sid));
      return;
    }
    state.councilLocalDrafts = state.councilLocalDrafts || {};
    state.councilLocalDrafts[sid] = {
      value: parsed.value ?? '',
      comment: parsed.comment ?? '',
      components: parsed.components || {}
    };
  } catch (e) {}
}

function setDraftSyncIndicator() {
  // Silent background auto-save: no UI banner/toast clutter.
}

async function persistCouncilDraftToFirestore(sid) {
  if (!sid) return;
  if (state.impersonation) return;
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!roundId || !activityId || !councilId || auth?.canScore === false) return;

  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act || !council) return;
  if (council.status === 'finalized' || council.status === 'completed') return;

  const scorerId = getActiveCouncilScorerId();
  const scoreKey = `${activityId}_${councilId}_${sid}_${scorerId}`;
  const existing = state.councilScores?.[scoreKey] || {};
  if (existing.status === 'completed') return;

  const draft = state.councilLocalDrafts?.[sid];
  if (!draft) return;

  const mode = act.scoringConfig?.mode || 'numeric';
  const rawVal = draft.value !== undefined ? draft.value : (existing.value ?? '');
  const rawComment = draft.comment !== undefined ? draft.comment : (existing.comment ?? '');
  const components = (draft.components && Object.keys(draft.components).length > 0)
    ? { ...(existing.components || {}), ...draft.components }
    : { ...(existing.components || {}) };
  const hasVal = rawVal !== '' && rawVal !== null && rawVal !== undefined;
  const hasComp = Object.keys(components).length > 0;
  const hasComment = String(rawComment || '').trim().length > 0;

  if (!hasVal && !hasComp && !hasComment) return;

  let value = hasVal ? ((mode === 'numeric' || mode === 'defense_rubric') ? parseFloat(rawVal) : String(rawVal)) : '';
  if ((mode === 'numeric' || mode === 'defense_rubric') && hasVal && isNaN(value)) {
    value = '';
  }

  let selectedLetterCode = null;
  let selectedLetterNumericValue = null;
  const isDraftAbsent = mode === 'letter' && String(value || '').trim().toUpperCase() === 'V';
  if (mode === 'letter' && value) {
    if (isDraftAbsent) {
      selectedLetterCode = 'V';
    } else {
      const scale = normalizeLetterGradeOptions(act?.scoringConfig?.letterScale || DEFAULT_LETTER_GRADE_SCALE);
      const matched = scale.find(opt => String(opt.key).trim().toUpperCase() === String(value).trim().toUpperCase());
      if (matched) {
        selectedLetterCode = matched.key;
        selectedLetterNumericValue = Number(matched.numericValue);
      }
    }
  }

  const effectiveScorer = getEffectiveActor();
  const scorerEmail = (effectiveScorer.email || '').toLowerCase().trim();
  const scorerName = effectiveScorer.displayName || auth?.roleName || 'Thành viên Hội đồng';
  const nowIso = new Date().toISOString();

  const draftRecord = {
    roundId,
    activityId,
    councilId,
    studentId: sid,
    scorerId,
    scorerEmail,
    scorerName,
    decidedBy: scorerEmail,
    supervisorEmail: scorerEmail,
    slotKey: auth?.slotKey || 'admin',
    role: auth?.role || 'member',
    mode,
    value,
    ...(isDraftAbsent ? { isAbsent: true } : { isAbsent: false }),
    ...(selectedLetterCode ? { selectedLetterCode } : {}),
    ...(typeof selectedLetterNumericValue === 'number' ? { selectedLetterNumericValue, numericValue: selectedLetterNumericValue } : {}),
    ...((mode === 'numeric' || mode === 'defense_rubric') && typeof value === 'number' ? { numericValue: value } : {}),
    ...(mode === 'defense_rubric' ? { components } : {}),
    comment: String(rawComment || '').trim(),
    status: 'draft',
    createdAt: existing.createdAt || nowIso,
    updatedAt: nowIso,
    completedAt: null
  };

  setDraftSyncIndicator('⏳ Đang lưu nháp...', 'saving');
  try {
    const decRef = doc(db, 'graduationRounds', roundId, 'reviewDecisions', scoreKey);
    await setDoc(decRef, draftRecord, { merge: true });
    state.councilScores = state.councilScores || {};
    state.councilScores[scoreKey] = draftRecord;
    clearCouncilDraftFromStorage(roundId, activityId, councilId, scorerId, sid);
    setDraftSyncIndicator('✓ Đã lưu nháp lên hệ thống', 'saved');
    renderCouncilStudentList();
    renderScorersProgress();
    if (typeof window.renderPostCouncilSection === 'function') {
      window.renderPostCouncilSection();
    }
  } catch (err) {
    console.warn('Auto-save council draft notice:', err?.code || err?.message || err);
    setDraftSyncIndicator('⚠️ Đã lưu tạm trên máy (chờ đồng bộ)', 'error');
  }
}

window.scheduleCouncilDraftAutoSave = function(sid) {
  if (!sid) return;
  persistCouncilDraftToStorage(sid);
  setDraftSyncIndicator('⏳ Đang lưu nháp...', 'saving');
  if (_councilDraftTimers.has(sid)) {
    clearTimeout(_councilDraftTimers.get(sid));
  }
  const timer = setTimeout(() => {
    _councilDraftTimers.delete(sid);
    persistCouncilDraftToFirestore(sid);
  }, 600);
  _councilDraftTimers.set(sid, timer);
};

window.onScoreInputChange = function(val) {
  const sid = state.activeCouncilSelectedStudentId;
  if (!sid) return;
  const numericInput = document.getElementById('cws-score-input-numeric');
  if (numericInput) {
    const minScore = Number(numericInput.min);
    const maxScore = Number(numericInput.max);
    const bounded = normalizeBoundedScoreInput(val, minScore, maxScore);
    if (bounded !== val) numericInput.value = bounded;
    val = numericInput.value;
  }
  state.councilLocalDrafts = state.councilLocalDrafts || {};
  state.councilLocalDrafts[sid] = state.councilLocalDrafts[sid] || {};
  state.councilLocalDrafts[sid].value = val;
  window.updateCouncilRubricScoreFeedback?.();
  renderCouncilStudentList();
  window.scheduleCouncilDraftAutoSave(sid);
};

window.onScoreCommentChange = function(comm) {
  const sid = state.activeCouncilSelectedStudentId;
  if (!sid) return;
  state.councilLocalDrafts = state.councilLocalDrafts || {};
  state.councilLocalDrafts[sid] = state.councilLocalDrafts[sid] || {};
  state.councilLocalDrafts[sid].comment = comm;
  window.scheduleCouncilDraftAutoSave(sid);
};

// 11. SAVE & REOPEN SCORE (CONCURRENCY & PRIVACY)
window.saveCurrentScore = async function(isCompleted) {
  if (!checkImpersonationWriteGuard('Lưu điểm thành viên hội đồng')) return;

  const sid = state.activeCouncilSelectedStudentId;
  if (!sid) return;

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace;
  if (auth?.canScore === false) {
    showToast('Vai trò của bạn không có quyền chấm điểm trong hội đồng này.', 'warning');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act || !council) return;

  const effectiveScorer = getEffectiveActor();
  const scorerId = getActiveCouncilScorerId();
  const scorerEmail = (effectiveScorer.email || '').toLowerCase().trim();
  const scorerName = effectiveScorer.displayName || auth?.roleName || 'Thành viên Hội đồng';
  const scoreKey = `${activityId}_${councilId}_${sid}_${scorerId}`;

  const mode = act.scoringConfig?.mode || 'numeric';
  let val = '';
  let components = {};

  if (mode === 'letter') {
    val = document.getElementById('cws-score-input-letter')?.value || state.councilLocalDrafts?.[sid]?.value || '';
  } else if (mode === 'defense_rubric') {
    val = document.getElementById('cws-score-input-numeric')?.value ?? state.councilLocalDrafts?.[sid]?.value ?? '';
    const rubric = act.scoringConfig.rubric || [
      { id: 'crit_idea', key: 'idea', label: 'Ý tưởng', maxScore: 4 },
      { id: 'crit_prac', key: 'practicality', label: 'Tính ứng dụng', maxScore: 3 },
      { id: 'crit_tech', key: 'technique', label: 'Kỹ thuật thể hiện', maxScore: 2 },
      { id: 'crit_pres', key: 'presentation', label: 'Trình bày', maxScore: 1 }
    ];

    // Read current components (preserve existing saved components on reopen/edit)
    components = { ...(state.councilScores?.[scoreKey]?.components || {}), ...(state.councilLocalDrafts?.[sid]?.components || {}) };
    rubric.forEach(crit => {
      const inp = document.getElementById(`cws-rubric-input-${crit.key}`);
      if (inp && inp.value !== '' && !isNaN(Number(inp.value))) {
        components[crit.key] = Number(inp.value);
      }
    });

    if (isCompleted) {
      if (val === '' || val === null || val === undefined || isNaN(Number(val))) {
        showToast('Vui lòng nhập điểm tổng trước khi hoàn tất chấm!', 'warning');
        return;
      }
      const totalNum = Number(val);
      if (totalNum < 0 || totalNum > 10) {
        showToast('Điểm tổng kết bảo vệ phải từ 0 đến 10!', 'warning');
        return;
      }

      let compSum = 0;
      for (const crit of rubric) {
        const cVal = components[crit.key];
        if (cVal === undefined || cVal === null || cVal === '' || isNaN(Number(cVal))) {
          showToast(`Vui lòng chấm tiêu chí "${crit.label}"!`, 'warning');
          return;
        }
        const nVal = Number(cVal);
        if (nVal < 0 || nVal > crit.maxScore) {
          showToast(`Tiêu chí "${crit.label}" phải từ 0 đến ${crit.maxScore}!`, 'warning');
          return;
        }
        compSum += nVal;
      }

      if (Math.abs(compSum - totalNum) >= 0.000001) {
        showToast(`Tổng tiêu chí (${compSum.toFixed(2)}) chưa khớp với Điểm tổng (${totalNum})! Vui lòng bấm "Cộng tiêu chí vào Điểm tổng".`, 'warning');
        return;
      }
    }
  } else {
    val = document.getElementById('cws-score-input-numeric')?.value || state.councilLocalDrafts?.[sid]?.value || '';
  }
  const comment = document.getElementById('cws-score-comment')?.value || state.councilLocalDrafts?.[sid]?.comment || '';

  if (isCompleted) {
    if (val === '' || val === null || val === undefined) {
      showToast('Vui lòng chọn hoặc nhập điểm trước khi hoàn tất chấm!', 'warning');
      return;
    }
    if (mode === 'numeric') {
      const num = parseFloat(val);
      const min = act.scoringConfig.numericConfig?.min ?? 0;
      const max = act.scoringConfig.numericConfig?.max ?? 10;
      if (isNaN(num) || num < min || num > max) {
        showToast(`Điểm phải nằm trong thang điểm từ ${min} đến ${max}!`, 'warning');
        return;
      }
    }

    const sObj = findStudentInRound(sid);
    const sName = sObj?.fullName || sObj?.studentName || sid;
    const confirmed = await showConfirm(
      'Xác nhận hoàn tất chấm',
      `Xác nhận hoàn tất chấm sinh viên "${sName}" (${sid}) với kết quả: ${val}?`,
      { confirmText: 'Hoàn tất chấm', danger: false }
    );
    if (!confirmed) return;
  }

  let selectedLetterCode = undefined;
  let selectedLetterNumericValue = undefined;
  const isAbsentVal = mode === 'letter' && String(val).trim().toUpperCase() === 'V';
  if (mode === 'letter') {
    selectedLetterCode = isAbsentVal ? 'V' : String(val);
    if (!isAbsentVal) {
      const letterOpt = (act.scoringConfig?.letterOptions || []).find(o => String(o.key) === selectedLetterCode || String(o.code) === selectedLetterCode);
      if (letterOpt && typeof letterOpt.numericValue === 'number') {
        selectedLetterNumericValue = Math.min(letterOpt.numericValue, 9.5);
      }
    }
  }

  const existing = state.councilScores?.[scoreKey] || {};
  const scoreRecord = {
    activityId,
    councilId,
    studentId: sid,
    scorerId,
    scorerEmail,
    scorerName,
    decidedBy: scorerEmail,
    supervisorEmail: scorerEmail,
    slotKey: auth.slotKey || 'admin',
    role: auth.role || 'member',
    mode,
    value: (mode === 'numeric' || mode === 'defense_rubric') ? parseFloat(val) : (isAbsentVal ? 'V' : String(val)),
    ...(isAbsentVal ? { isAbsent: true } : { isAbsent: false }),
    ...(mode === 'letter' ? { selectedLetterCode } : {}),
    ...(typeof selectedLetterNumericValue === 'number' ? { selectedLetterNumericValue } : {}),
    ...((mode === 'numeric' || mode === 'defense_rubric')
      ? { numericValue: parseFloat(val) }
      : (typeof selectedLetterNumericValue === 'number' ? { numericValue: selectedLetterNumericValue } : {})),
    ...(mode === 'defense_rubric' ? { components } : {}),
    comment: String(comment || '').trim(),
    status: isCompleted ? 'completed' : 'draft',
    createdAt: existing.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: isCompleted ? (existing.completedAt || new Date().toISOString()) : null
  };

  // The review decision is the authoritative score. A legacy admin cache
  // failure must never be reported as a failed score write.
  try {
    const decRef = doc(db, 'graduationRounds', roundId, 'reviewDecisions', scoreKey);
    await setDoc(decRef, scoreRecord, { merge: true });
  } catch (err) {
    console.error('Persist council score failed:', err);
    const reason = err?.code === 'permission-denied'
      ? 'Tài khoản hiện tại không có quyền ghi điểm cho hội đồng này.'
      : err?.code === 'unavailable'
        ? 'Không kết nối được Firestore. Vui lòng kiểm tra mạng.'
        : err?.code === 'invalid-argument'
          ? `Dữ liệu điểm không hợp lệ: ${err.message || err.code}`
          : `Chi tiết: ${err?.code || err?.message || 'Không xác định'}`;
    showToast(`Không lưu được điểm; kết quả chưa được ghi nhận. ${reason}`, 'error', 9000);
    return;
  }

  // Migration note: legacy cache used new window.FieldPath('councilScores', scoreKey);
  // Authoritative storage is now isolated in subcollection reviewDecisions to prevent public round data leaks.
  state.councilScores[scoreKey] = scoreRecord;
  delete state.councilLocalDrafts[sid];
  clearCouncilDraftFromStorage(roundId, activityId, councilId, scorerId, sid);
  if (_councilDraftTimers.has(sid)) {
    clearTimeout(_councilDraftTimers.get(sid));
    _councilDraftTimers.delete(sid);
  }

  // Refresh Views
  renderCouncilStudentList();
  renderScoringSection();
  renderScorersProgress();
  renderAdminMonitor();

  if (typeof window.renderAssessmentDefenseList === 'function' && state.currentView === 'assessment') {
    window.renderAssessmentDefenseList();
  }
  if (typeof window.renderAssessmentHeroCard === 'function' && state.currentView === 'assessment') {
    window.renderAssessmentHeroCard();
  }

  const sObj = findStudentInRound(sid);
  const sName = sObj?.fullName || sObj?.studentName || sid;
  if (isCompleted) {
    showToast(`✓ Đã hoàn tất chấm điểm sinh viên ${sName}!`, 'success');
  } else {
    showToast(`Đã lưu tạm điểm cho sinh viên ${sName}.`, 'info');
  }
};

window.reopenCurrentScore = async function() {
  const sid = state.activeCouncilSelectedStudentId;
  if (!sid) return;

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace;
  const scorerId = getActiveCouncilScorerId();
  const scoreKey = `${activityId}_${councilId}_${sid}_${scorerId}`;

  const existing = state.councilScores?.[scoreKey];
  if (!existing) return;

  const draftScore = {
    ...existing,
    components: existing.components ? { ...existing.components } : undefined,
    status: 'draft',
    updatedAt: new Date().toISOString()
  };

  try {
    const decRef = doc(db, 'graduationRounds', roundId, 'reviewDecisions', scoreKey);
    await setDoc(decRef, draftScore, { merge: true });
  } catch (err) {
    console.error('Reopen council score failed:', err);
    showToast('Không mở lại được phiếu điểm. Vui lòng thử lại.', 'error');
    return;
  }
  state.councilScores[scoreKey] = draftScore;
  state.councilLocalDrafts = state.councilLocalDrafts || {};
  state.councilLocalDrafts[sid] = {
    value: draftScore.value ?? '',
    comment: draftScore.comment ?? '',
    components: draftScore.components ? { ...draftScore.components } : {}
  };
  persistCouncilDraftToStorage(sid);

  renderCouncilStudentList();
  renderScoringSection();
  renderScorersProgress();
  renderAdminMonitor();
  showToast('Đã mở lại phiếu chấm. Bạn có thể chỉnh sửa và hoàn tất lại.', 'info');
};

window.batchFinalizeAllCouncilScores = async function() {
  if (!checkImpersonationWriteGuard('Hoàn tất chấm tất cả sinh viên')) return;

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (auth?.canScore === false) {
    showToast('Vai trò của bạn không có quyền chấm điểm trong hội đồng này.', 'warning');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act || !council) return;

  const effectiveScorer = getEffectiveActor();
  const scorerId = getActiveCouncilScorerId();
  const scorerEmail = (effectiveScorer.email || '').toLowerCase().trim();
  const scorerName = effectiveScorer.displayName || auth?.roleName || 'Thành viên Hội đồng';

  const assignments = (act.councilStudentAssignments || []).filter(a => a.councilId === councilId);
  if (assignments.length === 0) {
    showToast('Hội đồng chưa có sinh viên nào.', 'warning');
    return;
  }

  const mode = act.scoringConfig?.mode || 'defense_rubric';
  const rubric = act.scoringConfig?.rubric || [
    { id: 'crit_idea', key: 'idea', label: 'Ý tưởng', maxScore: 4 },
    { id: 'crit_prac', key: 'practicality', label: 'Tính ứng dụng', maxScore: 3 },
    { id: 'crit_tech', key: 'technique', label: 'Kỹ thuật thể hiện', maxScore: 2 },
    { id: 'crit_pres', key: 'presentation', label: 'Trình bày', maxScore: 1 }
  ];

  // Save current student input first to drafts if present in DOM
  const curSid = state.activeCouncilSelectedStudentId;
  if (curSid) {
    const valInput = document.getElementById('cws-score-input-numeric') || document.getElementById('cws-score-input-letter');
    const commInput = document.getElementById('cws-score-comment');
    if (valInput) {
      state.councilLocalDrafts = state.councilLocalDrafts || {};
      state.councilLocalDrafts[curSid] = state.councilLocalDrafts[curSid] || {};
      state.councilLocalDrafts[curSid].value = valInput.value;
      if (commInput) state.councilLocalDrafts[curSid].comment = commInput.value;

      if (mode === 'defense_rubric') {
        const rubricInputs = document.querySelectorAll('input[data-crit-key]');
        const components = {};
        rubricInputs.forEach(inp => {
          if (inp.value !== '' && !isNaN(Number(inp.value))) components[inp.dataset.critKey] = Number(inp.value);
        });
        state.councilLocalDrafts[curSid].components = components;
      }
    }
  }

  const candidates = [];
  const uncompletedList = [];

  assignments.forEach(asgn => {
    const sid = asgn.studentId;
    const scoreKey = `${activityId}_${councilId}_${sid}_${scorerId}`;
    const saved = state.councilScores?.[scoreKey];
    const draft = state.councilLocalDrafts?.[sid];

    const val = draft?.value !== undefined ? draft.value : saved?.value;
    const comm = draft?.comment !== undefined ? draft.comment : (saved?.comment || '');
    const comp = draft?.components !== undefined ? draft.components : (saved?.components || {});
    const isAlreadyCompleted = (saved?.status === 'completed' && !draft);

    if (val !== undefined && val !== null && val !== '') {
      candidates.push({
        sid,
        asgn,
        scoreKey,
        value: val,
        comment: comm,
        components: comp,
        isAlreadyCompleted,
        existing: saved
      });
    } else {
      uncompletedList.push(sid);
    }
  });

  if (candidates.length === 0) {
    showToast('Bạn chưa nhập điểm hoặc lưu tạm điểm cho sinh viên nào trong Hội đồng này!', 'warning');
    return;
  }

  const draftCandidates = candidates.filter(c => !c.isAlreadyCompleted);
  if (draftCandidates.length === 0) {
    showToast('Tất cả các phiếu chấm của bạn trong Hội đồng đã được hoàn tất trước đó!', 'info');
    return;
  }

  let confirmMsg = `Bạn đang có ${draftCandidates.length} phiếu chấm lưu tạm/đang soạn thảo. Xác nhận HOÀN TẤT CHẤM toàn bộ ${draftCandidates.length} sinh viên này?`;
  if (uncompletedList.length > 0) {
    confirmMsg += `\n(Lưu ý: Có ${uncompletedList.length} sinh viên chưa nhập điểm sẽ được giữ nguyên để chấm sau).`;
  }

  const confirmed = await showConfirm('Hoàn tất chấm tất cả', confirmMsg, { confirmText: '✓ Xác nhận hoàn tất tất cả', danger: false });
  if (!confirmed) return;

  // Process and batch save
  let successCount = 0;
  const now = new Date().toISOString();
  const roundRef = doc(db, 'graduationRounds', roundId);
  const batchUpdates = [];

  for (const item of draftCandidates) {
    let selectedLetterCode = undefined;
    let selectedLetterNumericValue = undefined;
    const isItemAbsent = mode === 'letter' && String(item.value).trim().toUpperCase() === 'V';
    if (mode === 'letter') {
      selectedLetterCode = isItemAbsent ? 'V' : String(item.value);
      if (!isItemAbsent) {
        const letterOpt = (act.scoringConfig?.letterOptions || []).find(o => String(o.key) === selectedLetterCode || String(o.code) === selectedLetterCode);
        if (letterOpt && typeof letterOpt.numericValue === 'number') {
          selectedLetterNumericValue = Math.min(letterOpt.numericValue, 9.5);
        }
      }
    }

    const scoreRecord = {
      activityId,
      councilId,
      studentId: item.sid,
      scorerId,
      scorerEmail,
      scorerName,
      decidedBy: scorerEmail,
      supervisorEmail: scorerEmail,
      slotKey: auth?.slotKey || 'admin',
      role: auth?.role || 'member',
      mode,
      value: (mode === 'numeric' || mode === 'defense_rubric') ? parseFloat(item.value) : (isItemAbsent ? 'V' : String(item.value)),
      ...(isItemAbsent ? { isAbsent: true } : { isAbsent: false }),
      ...(mode === 'letter' ? { selectedLetterCode } : {}),
      ...(typeof selectedLetterNumericValue === 'number' ? { selectedLetterNumericValue } : {}),
      ...((mode === 'numeric' || mode === 'defense_rubric')
        ? { numericValue: parseFloat(item.value) }
        : (typeof selectedLetterNumericValue === 'number' ? { numericValue: selectedLetterNumericValue } : {})),
      ...(mode === 'defense_rubric' ? { components: item.components || {} } : {}),
      comment: String(item.comment || '').trim(),
      status: 'completed',
      createdAt: item.existing?.createdAt || now,
      updatedAt: now,
      completedAt: now
    };

    try {
      const decRef = doc(db, 'graduationRounds', roundId, 'reviewDecisions', item.scoreKey);
      await setDoc(decRef, scoreRecord, { merge: true });
      state.councilScores = state.councilScores || {};
      state.councilScores[item.scoreKey] = scoreRecord;
      if (state.councilLocalDrafts) delete state.councilLocalDrafts[item.sid];
      successCount++;
    } catch (err) {
      console.warn('Council batch score failed:', err);
    }
  }

  renderCouncilStudentList();
  renderScoringSection();
  renderScorersProgress();
  renderAdminMonitor();

  if (typeof window.renderAssessmentDefenseList === 'function' && state.currentView === 'assessment') {
    window.renderAssessmentDefenseList();
  }
  if (typeof window.renderAssessmentHeroCard === 'function' && state.currentView === 'assessment') {
    window.renderAssessmentHeroCard();
  }

  showToast(successCount ? `✓ Đã hoàn tất chấm điểm cho ${successCount} sinh viên!` : 'Không lưu được điểm. Vui lòng thử lại.', successCount ? 'success' : 'error');
};

// 12. PROGRESS OF SCORERS IN COUNCIL (PRIVACY PRESERVED)
function renderScorersProgress() {
  const container = document.getElementById('cws-scorers-progress-section');
  if (!container) return;

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  const sid = state.activeCouncilSelectedStudentId;
  const scoringEnabled = Boolean(act?.scoringConfig?.enabled !== false && (act?.councilEnabled || act?.scoringConfig?.enabled));
  const isCouncilEnded = (council?.status === 'ended' || council?.status === 'finalized' || council?.status === 'completed');
  const isChairAdminOrEndedSecretary = Boolean(auth?.isAdmin || auth?.isChair || (isCouncilEnded && auth?.isSecretary));
  if (!scoringEnabled || !sid || !council || !isChairAdminOrEndedSecretary) {
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  const slots = getCouncilMemberSlots(council, act);
  const membersBySlot = council.membersBySlot || {};
  const myUserId = getActiveCouncilScorerId();

  const reqSlots = getRequiredScorers(council, act);
  const guestSlots = getGuestScorers(council, act);

  let reqCompleted = 0;
  let reqTotal = 0;
  let guestCompleted = 0;
  let guestTotal = 0;

  const itemsHtml = slots.map(s => {
    const assigned = membersBySlot[s.key];
    const isAssigned = Boolean(assigned && (assigned.memberId || assigned.memberName));
    const memberCanScore = (assigned?.canScore !== undefined) ? Boolean(assigned.canScore) : (s.canScore !== false);
    const scorerId = getCouncilMemberScorerId(assigned);
    const scoreKey = scorerId ? `${activityId}_${councilId}_${sid}_${scorerId}` : null;
    const scoreKeyEmail = assigned?.memberEmail ? `${activityId}_${councilId}_${sid}_${String(assigned.memberEmail).toLowerCase().trim()}` : null;
    const scoreKeyMemberId = assigned?.memberId ? `${activityId}_${councilId}_${sid}_${String(assigned.memberId).trim()}` : null;
    let score = (scoreKey ? state.councilScores?.[scoreKey] : null)
      || (scoreKeyEmail ? state.councilScores?.[scoreKeyEmail] : null)
      || (scoreKeyMemberId ? state.councilScores?.[scoreKeyMemberId] : null)
      || (scoreKey ? targetRound?.councilScores?.[scoreKey] : null)
      || (scoreKeyEmail ? targetRound?.councilScores?.[scoreKeyEmail] : null)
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

    const isMandatory = (s.type === 'mandatory');
    if (memberCanScore && isMandatory && isAssigned) {
      reqTotal++;
      if (score?.status === 'completed') reqCompleted++;
    } else if (memberCanScore && !isMandatory && isAssigned) {
      guestTotal++;
      if (score?.status === 'completed') guestCompleted++;
    }

    // PRIVACY CHECK (v2.0.0-beta.1):
    // Before 'ended': Only see score value if Admin or own score. Chair CANNOT see others.
    // Once 'ended' or 'finalized': Chair AND Secretary see all scores in their own council!
    const isOwnScore = (scorerId && (scorerId === myUserId || (assigned?.memberEmail && assigned.memberEmail.toLowerCase() === (getEffectiveActor().email || '').toLowerCase())));
    const canSeeValue = (auth.isAdmin || auth.isChair || isOwnScore || (isCouncilEnded && auth.isSecretary));

    let statusPill = '<span class="text-slate-400 font-mono text-xs">— Chưa chấm</span>';
    if (!memberCanScore) {
      statusPill = '<span class="text-slate-400 italic text-[11px]">Không chấm điểm</span>';
    } else if (!isAssigned) {
      statusPill = '<span class="text-slate-300 italic text-[11px]">Chưa phân công</span>';
    } else if (score?.status === 'completed') {
      if (canSeeValue) {
        statusPill = `<span class="badge bg-emerald-100 text-emerald-800 font-bold text-xs">✓ Đã chấm (${score.value})</span>`;
      } else {
        statusPill = '<span class="badge bg-emerald-100 text-emerald-800 font-bold text-xs">✓ Đã hoàn tất</span>';
      }
    } else if (score?.status === 'draft') {
      if (canSeeValue) {
        statusPill = `<span class="badge bg-amber-100 text-amber-800 font-bold text-xs">● Có điểm nháp (${score.value !== '' && score.value !== undefined ? score.value : '--'})</span>`;
      } else {
        statusPill = '<span class="badge bg-amber-100 text-amber-800 font-bold text-xs">● Có điểm nháp</span>';
      }
    }

    return `
      <div class="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-200 text-xs">
        <div>
          <span class="font-bold text-slate-800">${assigned?.role || s.name || s.label}</span>
          <span class="text-slate-500 font-normal ml-1">(${assigned?.memberName || 'Chưa phân công'})</span>
          ${(isMandatory && memberCanScore) ? '<span class="text-rose-500 font-bold ml-1">*</span>' : ''}
        </div>
        <div>${statusPill}</div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="flex items-center justify-between">
      <h4 class="font-black text-xs text-slate-800 uppercase tracking-wider">Tiến độ chấm điểm của Hội đồng cho SV này</h4>
      <div class="text-[11px] font-bold text-slate-600 space-x-2">
        <span>Bắt buộc: <strong class="${reqCompleted === reqTotal && reqTotal > 0 ? 'text-emerald-700' : 'text-amber-700'}">${reqCompleted}/${reqTotal}</strong></span>
        ${guestTotal > 0 ? `<span>• Khách mời: <strong>${guestCompleted}/${guestTotal}</strong></span>` : ''}
      </div>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
      ${itemsHtml}
    </div>
  `;
}

// 13. ADMIN REAL-TIME MONITOR (ONLY FOR ADMIN)
function renderAdminMonitor() {
  const container = document.getElementById('cws-admin-monitor-section');
  if (container) {
    container.classList.add('hidden');
  }
  if (typeof window.renderPostCouncilSection === 'function') {
    window.renderPostCouncilSection();
  }
}

// 14. URL DIRECT NAVIGATION LISTENER (?hd= or ?x=&a=&c=)
window.addEventListener('load', () => {
  setTimeout(() => {
    try {
      if (typeof window.checkAndHandlePendingCouncilDirectLink === 'function') {
        window.checkAndHandlePendingCouncilDirectLink();
      }

      const params = new URLSearchParams(window.location.search);
      const hdCode = params.get('hd');
      const xCode = params.get('x') || params.get('round');
      const aCode = params.get('a');
      const cCode = params.get('c');

      if (!hdCode && xCode && aCode && cCode && state.rounds && state.rounds.length > 0) {
        const targetRound = state.rounds.find(r => !r.deleted && (r.shortCode === xCode || r.roundName === xCode || r.id === xCode || r.slug === xCode));
        if (targetRound) {
          const act = (targetRound.activities || []).find(a => a.id === aCode || a.slug === aCode);
          if (act) {
            const council = (act.councils || []).find(c => c.id === cCode || c.slug === cCode);
            if (council) {
              openCouncilWorkspace(targetRound.id, act.id, council.id);
            }
          }
        }
      }
    } catch (e) {
      console.warn('URL council direct navigation notice:', e);
    }
  }, 1200);
});

// --- SUBMODULE WINDOW BRIDGE ---
if (typeof window !== 'undefined') {
  if (typeof checkCouncilAuthorization !== 'undefined') window.checkCouncilAuthorization = checkCouncilAuthorization;
  if (typeof getRequiredScorers !== 'undefined') window.getRequiredScorers = getRequiredScorers;
  if (typeof getGuestScorers !== 'undefined') window.getGuestScorers = getGuestScorers;
  if (typeof setupCouncilRealtimeSync !== 'undefined') window.setupCouncilRealtimeSync = setupCouncilRealtimeSync;
  if (typeof loadCouncilScores !== 'undefined') window.loadCouncilScores = loadCouncilScores;
  if (typeof renderCouncilWorkspaceFull !== 'undefined') window.renderCouncilWorkspaceFull = renderCouncilWorkspaceFull;
  if (typeof renderCouncilWorkspacePartialSync !== 'undefined') window.renderCouncilWorkspacePartialSync = renderCouncilWorkspacePartialSync;
  if (typeof renderCouncilStudentList !== 'undefined') window.renderCouncilStudentList = renderCouncilStudentList;
  if (typeof renderCouncilSelectedStudentDetails !== 'undefined') window.renderCouncilSelectedStudentDetails = renderCouncilSelectedStudentDetails;
  if (typeof formatStudentSupervisorsForDisplay !== 'undefined') window.formatStudentSupervisorsForDisplay = formatStudentSupervisorsForDisplay;
  if (typeof renderPresentingBanner !== 'undefined') window.renderPresentingBanner = renderPresentingBanner;
  if (typeof renderSecretaryControls !== 'undefined') window.renderSecretaryControls = renderSecretaryControls;
  if (typeof renderScoringSection !== 'undefined') window.renderScoringSection = renderScoringSection;
  if (typeof renderScorersProgress !== 'undefined') window.renderScorersProgress = renderScorersProgress;
  if (typeof renderAdminMonitor !== 'undefined') window.renderAdminMonitor = renderAdminMonitor;
  if (typeof batchFinalizeAllCouncilScores !== 'undefined') window.batchFinalizeAllCouncilScores = batchFinalizeAllCouncilScores;
}
