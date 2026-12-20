
// --- Module Bridges ---
const getOfficialSupervisors = (reg) => (typeof window !== 'undefined' && window.getOfficialSupervisors ? window.getOfficialSupervisors(reg) : (reg?.officialSupervisors || []));

function getStudentFullProfile(sid, targetRound) {
  const round = targetRound || (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  if (!round) return { studentId: sid, mssv: sid };

  const officialAsgn = (round.officialAssignments || []).find(a => (a.studentId || a.id || a.mssv) === sid);
  const reg = (round.registrations || []).find(r => (r.studentId || r.mssv || r.id) === sid);
  const adminReg = (state.adminReviewData?.registrations || []).find(r => (r.studentId || r.mssv || r.id) === sid);
  const eligible = (round.eligibleStudents || []).find(e => (e.studentId || e.mssv || e.id) === sid);
  const fac = (typeof window.getFacultyStudent === 'function') ? window.getFacultyStudent(sid) : null;

  const base = {
    studentId: sid,
    mssv: sid,
    ...(eligible || {}),
    ...(adminReg || {}),
    ...(reg || {}),
    ...(officialAsgn || {})
  };

  if (fac && !fac.isMissing) {
    base.fullName = base.fullName || base.name || fac.fullName || fac.name;
    base.name = base.name || base.fullName;
    base.studentClass = base.studentClass || base.className || fac.studentClass || fac.className;
    base.className = base.studentClass;
    base.major = base.major || fac.major;
  }

  if (!base.officialSupervisors || base.officialSupervisors.length === 0) {
    if (typeof window.getOfficialSupervisors === 'function') {
      base.officialSupervisors = window.getOfficialSupervisors(base);
    }
  }

  return base;
}

function formatStudentSupervisorsForDisplay(reg, hideSupervisor = false) {
  if (hideSupervisor) return '<span class="text-slate-400 italic font-medium">(Đã ẩn theo cài đặt Hội đồng)</span>';
  if (!reg) return '<span class="text-slate-400 font-medium">Chưa phân công</span>';
  const officials = (typeof getOfficialSupervisors === 'function') ? getOfficialSupervisors(reg) : (reg.officialSupervisors || []);
  if (Array.isArray(officials) && officials.length > 0) {
    if (officials.length === 1) {
      const name = officials[0].supervisorName || officials[0].name || reg.acceptedSupervisorName || reg.supervisorName;
      return name ? `<span class="font-bold text-slate-800">${escapeHtml(name)}</span>` : '<span class="text-slate-400 font-medium">Chưa phân công</span>';
    }
    return officials.map(s => {
      const role = (s.role === 'primary') ? 'GVHD chính' : 'GVHD 2';
      const name = s.supervisorName || s.name || '';
      return `<div class="font-bold text-slate-800">${escapeHtml(name)} <span class="text-purple-600 font-mono text-[10px]">(${role})</span></div>`;
    }).join('');
  }
  const legacy = reg.acceptedSupervisorName || reg.supervisorName || reg.finalSupervisorName;
  if (legacy) {
    return `<span class="font-bold text-slate-800">${escapeHtml(legacy)}</span>`;
  }
  return '<span class="text-slate-400 font-medium">Chưa phân công</span>';
}
// ============================================================================
// PHASE 4: ASSESSMENT PORTAL ENGINE
// ============================================================================

state.assessmentTab = 'duyet-1';
state.assessmentFilter = 'all';
state.assessmentSearchQuery = '';
state.selectedAssessmentRoundId = null;
state.selectedAssessmentCouncilId = null;
state.assessmentAdminScope = 'mine'; // 'mine' (default) or 'all'

export function isUserMatchingCouncilMember(m, userEmail, userId) {
  if (!m) return false;
  const memEmail = String(m.memberEmail || m.email || '').toLowerCase().trim();
  const targetEmail = String(userEmail || '').toLowerCase().trim();
  if (memEmail && targetEmail && memEmail === targetEmail) return true;

  const memId = String(m.memberId || m.id || '').trim();
  const targetId = String(userId || '').trim();
  if (memId && targetId && memId === targetId) return true;
  if (memId && targetEmail && memId.toLowerCase() === targetEmail) return true;

  if (state.supervisorsMaster && state.supervisorsMaster.length > 0) {
    const curSup = state.supervisorsMaster.find(s =>
      (s.email && s.email.toLowerCase().trim() === targetEmail) || s.id === targetId
    );
    if (curSup) {
      if (m.memberId === curSup.id) return true;
      if (m.memberEmail && m.memberEmail.toLowerCase().trim() === (curSup.email || '').toLowerCase().trim()) return true;
    }
  }
  return false;
}
window.isUserMatchingCouncilMember = isUserMatchingCouncilMember;

export function checkUserAssessmentCapabilities(round, userEmail = null, userId = null) {
  const actor = getEffectiveActor();
  const uEmail = (userEmail || actor.email || '').toLowerCase().trim();
  const uId = userId || actor.uid || actor.email;

  if (!round) {
    return {
      isRoundAdmin: Boolean(actor.isAdmin),
      canDuyet1: false,
      canDuyet2: false,
      canDuyet3: false,
      canThesis: false,
      canPreliminary: false,
      canDefense: false,
      canSummary: false,
      hasAnyCapability: false
    };
  }

  // Check official supervised students
  const allRegs = (state.adminReviewData?.roundId === round.id && state.adminReviewData?.registrations && state.adminReviewData.registrations.length > 0)
    ? state.adminReviewData.registrations
    : (round.registrations && round.registrations.length > 0 ? round.registrations : (round.eligibleStudents || []));
  const officialSources = [
    ...(Array.isArray(round.officialAssignments) ? round.officialAssignments.filter(a => !a.assignmentStatus || a.assignmentStatus === 'published') : []),
    ...allRegs
  ];

  const hasSupervisedStudents = officialSources.some(s => {
    const officials = (typeof getOfficialSupervisors === 'function') ? getOfficialSupervisors(s) : [];
    if (officials.some(sup => sup.supervisorId === uId || (sup.supervisorEmail && sup.supervisorEmail.toLowerCase().trim() === uEmail) || (sup.email && sup.email.toLowerCase().trim() === uEmail))) return true;
    if (Array.isArray(s.supervisorEmails) && uEmail && s.supervisorEmails.some(e => String(e || '').toLowerCase().trim() === uEmail)) return true;
    if (Array.isArray(s.supervisorIds) && uId && s.supervisorIds.some(id => String(id || '').trim() === String(uId).trim())) return true;
    return false;
  });

  // Check reviewer assignments
  const reviewerAssignments = round.reviewerAssignments || {};
  const hasReviewerAssignments = allRegs.some(s => {
    const sid = s.mssv || s.studentId;
    return reviewerAssignments[sid] === uId || (reviewerAssignments[sid] && reviewerAssignments[sid].toLowerCase().trim() === uEmail);
  });

  // Check preliminary scores / assignments
  const hasPreliminaryDuty = Object.keys(round.preliminaryScores || {}).some(k => k.includes(`_${uId}`) || (uEmail && k.includes(`_${uEmail}`)));

  // Check council membership in any activity
  const actsWithCouncils = (round.activities || []).filter(a => a.councilEnabled && Array.isArray(a.councils));
  let hasDefenseDuty = false;
  for (const act of actsWithCouncils) {
    for (const c of (act.councils || [])) {
      const members = Object.values(c.membersBySlot || {});
      if (members.some(m => isUserMatchingCouncilMember(m, uEmail, uId))) {
        hasDefenseDuty = true;
        break;
      }
    }
    if (hasDefenseDuty) break;
  }

  const isAdmin = Boolean(actor.isAdmin);
  const isViewAll = (state.assessmentAdminScope === 'all' && isAdmin);

  const canDuyet1 = isViewAll ? true : hasSupervisedStudents;
  const canDuyet2 = isViewAll ? true : hasSupervisedStudents;
  const canDuyet3 = isViewAll ? true : hasSupervisedStudents;
  const canThesis = isViewAll ? true : (hasSupervisedStudents || hasReviewerAssignments);
  const canPreliminary = isViewAll ? true : hasPreliminaryDuty;
  const canDefense = isViewAll ? true : hasDefenseDuty;
  const canSummary = isAdmin;

  const hasAnyCapability = isAdmin || canDuyet1 || canDuyet2 || canDuyet3 || canThesis || canPreliminary || canDefense || canSummary;

  return {
    isRoundAdmin: isAdmin,
    canDuyet1,
    canDuyet2,
    canDuyet3,
    canThesis,
    canPreliminary,
    canDefense,
    canSummary,
    hasAnyCapability
  };
}
window.checkUserAssessmentCapabilities = checkUserAssessmentCapabilities;

window.setAssessmentAdminScope = function(scope) {
  state.assessmentAdminScope = scope;
  const btnMine = document.getElementById('btn-ascope-mine');
  const btnAll = document.getElementById('btn-ascope-all');
  if (btnMine && btnAll) {
    if (scope === 'all') {
      btnAll.className = 'px-3 py-1 rounded-lg bg-white shadow-xs text-purple-900 font-bold transition';
      btnMine.className = 'px-3 py-1 rounded-lg text-slate-600 hover:text-slate-900 transition';
    } else {
      btnMine.className = 'px-3 py-1 rounded-lg bg-white shadow-xs text-purple-900 font-bold transition';
      btnAll.className = 'px-3 py-1 rounded-lg text-slate-600 hover:text-slate-900 transition';
    }
  }
  renderAssessmentWorkspace();
};

window.initAssessmentPortal = async function() {
  if (!state.user) return;

  // Hydrate activities & registrations for rounds to accurately detect capabilities & councils
  try {
    if (!state.rounds || state.rounds.length === 0) {
      if (typeof loadRounds === 'function') await loadRounds();
    }
    await Promise.all((state.rounds || []).filter(r => !r.deleted).map(async round => {
      try {
        if (!Array.isArray(round.activities) || round.activities.length === 0) {
          const actSnap = await getDocs(collection(db, 'graduationRounds', round.id, 'activities'));
          round.activities = actSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        }
        if (!round.eligibleStudents || round.eligibleStudents.length === 0) {
          const elSnap = await getDocs(collection(db, 'graduationRounds', round.id, 'eligibleStudents'));
          round.eligibleStudents = elSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        }
        if (!round.registrations || round.registrations.length === 0) {
          const regSnap = await getDocs(collection(db, 'graduationRounds', round.id, 'registrations'));
          round.registrations = regSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        }
        if (!round.officialAssignments || round.officialAssignments.length === 0) {
          const asgnSnap = await getDocs(collection(db, 'graduationRounds', round.id, 'officialAssignments'));
          round.officialAssignments = asgnSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        }
      } catch (e) {
        console.warn(`[AssessmentPortal] Hydrate round ${round.id} notice:`, e);
      }
    }));
  } catch (err) {
    console.warn('[AssessmentPortal] Init notice:', err);
  }

  const allRounds = state.rounds || [];
  const eligibleRounds = allRounds.filter(r => checkUserAssessmentCapabilities(r).hasAnyCapability);

  const deniedEl = document.getElementById('assessment-access-denied');
  const containerEl = document.getElementById('assessment-workspace-container');

  if (eligibleRounds.length === 0) {
    if (deniedEl) deniedEl.classList.remove('hidden');
    if (containerEl) containerEl.classList.add('hidden');
    return;
  }

  if (deniedEl) deniedEl.classList.add('hidden');
  if (containerEl) containerEl.classList.remove('hidden');

  // Populate Round Selector
  const roundSelect = document.getElementById('assessment-round-select');
  if (roundSelect) {
    roundSelect.innerHTML = eligibleRounds.map(r => {
      const isCur = r.isCurrentRound || r.status === 'in_progress';
      return `<option value="${r.id}">${r.title || 'Đợt'} (${r.academicYear || '--'})${isCur ? ' — [Hiện hành]' : ''}</option>`;
    }).join('');

    // Determine default selected round
    let defaultRound = eligibleRounds.find(r => r.id === state.selectedAssessmentRoundId);
    if (!defaultRound) defaultRound = eligibleRounds.find(r => r.id === state.selectedRoundId);
    if (!defaultRound) defaultRound = eligibleRounds.find(r => r.isCurrentRound || r.status === 'in_progress');
    if (!defaultRound) defaultRound = eligibleRounds[0];

    state.selectedAssessmentRoundId = defaultRound.id;
    state.selectedRoundId = defaultRound.id;
    roundSelect.value = defaultRound.id;
  }

  await renderAssessmentWorkspace();
};

window.onAssessmentRoundChange = async function(roundId) {
  state.selectedAssessmentRoundId = roundId;
  state.selectedRoundId = roundId;
  state.selectedAssessmentCouncilId = null;
  await renderAssessmentWorkspace();
};

window.renderAssessmentWorkspace = async function() {
  const targetRound = (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  if (!targetRound) return;

  const actor = getEffectiveActor();
  const caps = checkUserAssessmentCapabilities(targetRound);

  // Admin Scope Toggle visibility
  const scopeToggle = document.getElementById('assessment-admin-scope-toggle');
  if (scopeToggle) {
    scopeToggle.classList.toggle('hidden', !actor.isAdmin);
    scopeToggle.classList.toggle('flex', Boolean(actor.isAdmin));
  }

  // 1. Tab visibility
  const tabConfig = [
    { key: 'duyet-1', visible: caps.canDuyet1 },
    { key: 'duyet-2', visible: caps.canDuyet2 },
    { key: 'duyet-3', visible: caps.canDuyet3 },
    { key: 'thesis', visible: caps.canThesis },
    { key: 'preliminary', visible: caps.canPreliminary },
    { key: 'defense', visible: caps.canDefense }
  ];

  const visibleTabs = tabConfig.filter(t => t.visible);

  // If only 1 tab is available, hide the horizontal tabs container completely
  const tabsContainer = document.getElementById('assessment-tabs-container');
  if (tabsContainer) {
    if (visibleTabs.length <= 1) {
      tabsContainer.classList.add('hidden');
    } else {
      tabsContainer.classList.remove('hidden');
    }
  }

  tabConfig.forEach(tab => {
    const btn = document.getElementById('atab-btn-' + tab.key);
    if (btn) {
      if (tab.visible && visibleTabs.length > 1) btn.classList.remove('hidden');
      else btn.classList.add('hidden');
    }
  });

  // Ensure current active tab is visible
  const activeTabConfig = tabConfig.find(t => t.key === state.assessmentTab);
  if (!activeTabConfig || !activeTabConfig.visible) {
    const firstVisible = visibleTabs[0];
    if (firstVisible) state.assessmentTab = firstVisible.key;
  }

  // Update role badge in top bar
  const roleBadge = document.getElementById('assessment-user-role-badge');
  if (roleBadge) {
    if (actor.isAdmin) {
      roleBadge.textContent = state.assessmentAdminScope === 'all' ? 'Quản trị viên (Toàn bộ đợt)' : 'Quản trị viên';
      roleBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-purple-500/30 text-purple-200 border border-purple-400/30';
    } else if (caps.canDefense) {
      roleBadge.textContent = 'Thành viên Hội đồng';
      roleBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-purple-500/30 text-purple-200 border border-purple-400/30';
    } else {
      roleBadge.textContent = 'Cán bộ Đánh giá';
      roleBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/30 text-indigo-200 border border-indigo-400/30';
    }
  }

  // Render Hero Card and Tab
  renderAssessmentHeroCard();
  switchAssessmentTab(state.assessmentTab);
};

window.renderAssessmentHeroCard = function() {
  const targetRound = (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  if (!targetRound) return;

  const actor = getEffectiveActor();
  const uEmail = (actor.email || '').toLowerCase().trim();
  const uId = actor.uid || actor.email;
  const isViewAll = (state.assessmentAdminScope === 'all' && actor.isAdmin);

  const titleEl = document.getElementById('assessment-hero-round-title');
  if (titleEl) {
    titleEl.textContent = `${targetRound.title || 'Đồ án tốt nghiệp'} — ${targetRound.academicYear || ''}`;
  }

  // Calculate nearest milestone deadline
  const now = new Date();
  let nearestDeadline = null;
  let nearestActTitle = '';
  (targetRound.activities || []).forEach(a => {
    const deadlineStr = a.deadline || a.endTime;
    if (deadlineStr) {
      const d = new Date(deadlineStr);
      if (d > now && (!nearestDeadline || d < nearestDeadline)) {
        nearestDeadline = d;
        nearestActTitle = a.title || 'Mốc tiếp theo';
      }
    }
  });

  const deadlineEl = document.getElementById('assessment-stat-deadline');
  if (deadlineEl) {
    if (nearestDeadline) {
      const daysLeft = Math.ceil((nearestDeadline - now) / (1000 * 60 * 60 * 24));
      deadlineEl.textContent = `${fmtIsoToVietnameseDateTime(nearestDeadline.toISOString())} (${daysLeft} ngày nữa — ${nearestActTitle})`;
    } else {
      deadlineEl.textContent = 'Đã qua các hạn chót';
    }
  }

  // Metrics computation for user
  const allRegs = (state.adminReviewData?.roundId === targetRound.id && state.adminReviewData?.registrations && state.adminReviewData.registrations.length > 0)
    ? state.adminReviewData.registrations
    : (targetRound.registrations && targetRound.registrations.length > 0 ? targetRound.registrations : (targetRound.eligibleStudents || []));

  let neededCount = 0;
  let scoredCount = 0;
  let draftCount = 0;

  // 1. Duyet 1, 2, 3
  const supervised = allRegs.filter(s => {
    if (isViewAll) return true;
    const officials = (typeof getOfficialSupervisors === 'function') ? getOfficialSupervisors(s) : [];
    return officials.some(sup => sup.supervisorId === uId || (sup.supervisorEmail && sup.supervisorEmail.toLowerCase().trim() === uEmail));
  });

  if (supervised.length > 0) {
    [1, 2, 3].forEach(phase => {
      supervised.forEach(s => {
        neededCount++;
        const sid = s.mssv || s.studentId;
        const rev = (typeof window.getProgressReviewData === 'function')
          ? window.getProgressReviewData(sid, phase, targetRound)
          : null;
        if (rev && (rev.isFinalized || rev.status === 'passed' || rev.status === 'failed' || rev.status === 'completed')) scoredCount++;
        else if (rev && rev.status === 'draft') draftCount++;
        else {
          const sc = targetRound.progressReviews?.['duyet_' + phase]?.[sid];
          if (sc && (sc.status === 'passed' || sc.status === 'failed' || sc.status === 'completed')) scoredCount++;
          else if (sc && sc.status === 'draft') draftCount++;
        }
      });
    });
  }

  // 2. Thesis (Reviewer)
  const reviewerAssignments = targetRound.reviewerAssignments || {};
  const myReviewerStudents = allRegs.filter(s => {
    if (isViewAll) return true;
    const sid = s.mssv || s.studentId;
    return reviewerAssignments[sid] === uId || (reviewerAssignments[sid] && reviewerAssignments[sid].toLowerCase().trim() === uEmail);
  });
  myReviewerStudents.forEach(s => {
    neededCount++;
    const sid = s.mssv || s.studentId;
    const sc = targetRound.thesisScores?.[sid]?.pb;
    if (sc && sc.status === 'completed') scoredCount++;
    else if (sc && sc.status === 'draft') draftCount++;
  });

  // 3. Defense (Council Members)
  const actsWithCouncils = (targetRound.activities || []).filter(a => a.councilEnabled && Array.isArray(a.councils));
  actsWithCouncils.forEach(act => {
    (act.councils || []).forEach(c => {
      const members = Object.values(c.membersBySlot || {});
      const isMember = members.some(m => isUserMatchingCouncilMember(m, uEmail, uId));
      if (isViewAll || isMember) {
        const assignedStudents = (act.councilStudentAssignments || []).filter(a => a.councilId === c.id);
        assignedStudents.forEach(a => {
          neededCount++;
          const scoreKey = `${act.id}_${c.id}_${a.studentId}_${uId}`;
          const sc = state.councilScores?.[scoreKey];
          const hasDraft = Boolean(state.councilLocalDrafts?.[a.studentId]);
          if (sc?.status === 'completed') scoredCount++;
          else if (sc?.status === 'draft' || hasDraft) draftCount++;
        });
      }
    });
  });

  const unscoredCount = Math.max(0, neededCount - scoredCount - draftCount);

  const neededEl = document.getElementById('assessment-stat-needed');
  const scoredEl = document.getElementById('assessment-stat-scored');
  const unscoredEl = document.getElementById('assessment-stat-unscored');
  const draftEl = document.getElementById('assessment-stat-draft');

  if (neededEl) neededEl.textContent = neededCount;
  if (scoredEl) scoredEl.textContent = scoredCount;
  if (unscoredEl) unscoredEl.textContent = unscoredCount;
  if (draftEl) draftEl.textContent = draftCount;
};

window.switchAssessmentTab = function(tabKey) {
  state.assessmentTab = tabKey;

  // Update Tab Buttons UI
  const tabKeys = ['duyet-1', 'duyet-2', 'duyet-3', 'thesis', 'preliminary', 'defense', 'summary'];
  tabKeys.forEach(key => {
    const btn = document.getElementById('atab-btn-' + key);
    if (btn) {
      if (key === tabKey) {
        btn.classList.add('bg-purple-600', 'text-white', 'shadow-xs');
        btn.classList.remove('text-slate-600', 'hover:bg-slate-100');
      } else {
        btn.classList.remove('bg-purple-600', 'text-white', 'shadow-xs');
        btn.classList.add('text-slate-600', 'hover:bg-slate-100');
      }
    }

    const panel = document.getElementById('assessment-panel-' + key);
    if (panel) {
      if (key === tabKey) panel.classList.remove('hidden');
      else panel.classList.add('hidden');
    }
  });

  // Filter toolbar visibility
  const filterToolbar = document.getElementById('assessment-filter-toolbar');
  if (filterToolbar) {
    if (tabKey === 'summary') filterToolbar.classList.add('hidden');
    else filterToolbar.classList.remove('hidden');
  }

  renderCurrentAssessmentTab();
};

window.setAssessmentFilter = function(filterType) {
  state.assessmentFilter = filterType;
  const filterBtns = ['all', 'unscored', 'draft', 'completed'];
  filterBtns.forEach(f => {
    const btn = document.getElementById('afilter-btn-' + f);
    if (btn) {
      if (f === filterType) {
        btn.className = 'assessment-filter-btn px-3 py-1.5 rounded-xl text-xs font-bold transition-all bg-slate-900 text-white shadow-xs';
      } else {
        btn.className = 'assessment-filter-btn px-3 py-1.5 rounded-xl text-xs font-bold transition-all bg-slate-100 text-slate-600 hover:bg-slate-200';
      }
    }
  });
  renderCurrentAssessmentTab();
};

window.onAssessmentSearch = function(query) {
  state.assessmentSearchQuery = String(query || '').toLowerCase().trim();
  renderCurrentAssessmentTab();
};

window.renderCurrentAssessmentTab = function() {
  switch (state.assessmentTab) {
    case 'duyet-1':
      renderAssessmentDuyetList(1);
      break;
    case 'duyet-2':
      renderAssessmentDuyetList(2);
      break;
    case 'duyet-3':
      renderAssessmentDuyetList(3);
      break;
    case 'thesis':
      renderAssessmentThesisList();
      break;
    case 'preliminary':
      renderAssessmentPreliminaryList();
      break;
    case 'defense':
      renderAssessmentDefenseList();
      break;
    case 'summary':
      renderAssessmentSummaryTable();
      break;
  }
};

// Helper: Filter Students by search and filter status
function filterStudentList(students, scoreResolver) {
  const q = state.assessmentSearchQuery;
  const f = state.assessmentFilter;

  return students.filter(s => {
    const sid = String(s.mssv || s.studentId || '').toLowerCase();
    const name = String(s.fullName || s.studentName || '').toLowerCase();
    const topic = (typeof window.getOfficialApprovedTopicTitle === 'function')
      ? String(window.getOfficialApprovedTopicTitle(s, s.topicTitle || '')).toLowerCase()
      : String(s.topicTitle || '').toLowerCase();

    if (q && !sid.includes(q) && !name.includes(q) && !topic.includes(q)) return false;

    const scInfo = scoreResolver(s);
    if (f === 'unscored' && scInfo.status !== 'unscored') return false;
    if (f === 'draft' && scInfo.status !== 'draft') return false;
    if (f === 'completed' && scInfo.status !== 'completed') return false;

    return true;
  });
}

function updateFilterCountBadges(students, scoreResolver, badgeId = null) {
  let cntAll = students.length;
  let cntUnscored = 0;
  let cntDraft = 0;
  let cntCompleted = 0;

  students.forEach(s => {
    const scInfo = scoreResolver(s);
    if (scInfo.status === 'completed') cntCompleted++;
    else if (scInfo.status === 'draft') cntDraft++;
    else cntUnscored++;
  });

  const bAll = document.getElementById('afilter-cnt-all');
  const bUnscored = document.getElementById('afilter-cnt-unscored');
  const bDraft = document.getElementById('afilter-cnt-draft');
  const bCompleted = document.getElementById('afilter-cnt-completed');

  if (bAll) bAll.textContent = cntAll;
  if (bUnscored) bUnscored.textContent = cntUnscored;
  if (bDraft) bDraft.textContent = cntDraft;
  if (bCompleted) bCompleted.textContent = cntCompleted;

  if (badgeId) {
    const tabBadge = document.getElementById(badgeId);
    if (tabBadge) tabBadge.textContent = cntAll;
  }
}

// 1. DUYỆT 1, 2, 3
window.renderAssessmentDuyetList = function(phase) {
  const targetRound = (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  const container = document.getElementById('assessment-list-duyet-' + phase);
  if (!targetRound || !container) return;

  const actor = getEffectiveActor();
  const uEmail = (actor.email || '').toLowerCase().trim();
  const uId = actor.uid || actor.email;
  const isViewAll = actor.isAdmin && state.assessmentAdminScope === 'all';
  const rawRegs = (state.adminReviewData?.roundId === targetRound.id && state.adminReviewData?.registrations && state.adminReviewData.registrations.length > 0)
    ? state.adminReviewData.registrations
    : (targetRound.eligibleStudents || targetRound.registrations || []);
  const allRegs = rawRegs.map(s => getStudentFullProfile(s.mssv || s.studentId || s.id, targetRound));

  const candidates = allRegs.filter(s => {
    if (isViewAll) return true;
    const officials = (typeof getOfficialSupervisors === 'function') ? getOfficialSupervisors(s) : (s.officialSupervisors || []);
    return officials.some(sup => sup.supervisorId === uId || (sup.supervisorEmail && sup.supervisorEmail.toLowerCase() === uEmail));
  });

  const scoreResolver = (s) => {
    const sid = s.mssv || s.studentId;
    if (typeof window.getProgressReviewData === 'function') {
      const data = window.getProgressReviewData(sid, phase, targetRound);
      if (data && (data.isFinalized || data.status === 'passed' || data.status === 'failed' || data.status === 'completed')) {
        return {
          status: 'completed',
          score: data.score,
          letterGrade: data.letterGrade,
          letterLabel: data.letterLabel,
          referenceScore: data.referenceScore,
          displayScore: data.displayScore,
          isPassed: data.isPassed
        };
      }
      if (data && data.status === 'draft') {
        return { status: 'draft', score: data.score };
      }
      return { status: 'unscored', score: null };
    }
    const sc = targetRound.progressReviews?.['duyet_' + phase]?.[sid];
    if (sc && (sc.status === 'passed' || sc.status === 'failed' || sc.status === 'completed' || sc.status === 'absent' || sc.isAbsent)) {
      const passCheck = (typeof window.isProgressReviewPassed === 'function')
        ? window.isProgressReviewPassed
        : ((letter, num) => {
            if (letter) return ['A+', 'A', 'A-', 'B+', 'B', 'B-'].includes(String(letter).trim().toUpperCase());
            return num !== null && Number(num) >= 7.0;
          });
      const letter = sc.letterGrade || (typeof sc.value === 'string' && /[A-DFV]/i.test(sc.value) ? sc.value : null);
      const isAbsent = Boolean(sc.isAbsent) || sc.status === 'absent' || String(letter || '').toUpperCase() === 'V';
      const isPassed = isAbsent ? false : (sc.status === 'passed' ? true : (sc.status === 'failed' ? false : passCheck(letter, sc.score)));
      return { status: 'completed', score: sc.score, letterGrade: letter, isAbsent, isPassed };
    }
    if (sc && sc.status === 'draft') {
      return { status: 'draft', score: sc.score };
    }
    return { status: 'unscored', score: null };
  };

  updateFilterCountBadges(candidates, scoreResolver, 'atab-badge-duyet-' + phase);
  const filtered = filterStudentList(candidates, scoreResolver);

  if (filtered.length === 0) {
    container.innerHTML = `<div class="p-8 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 text-xs font-medium">
      Không có sinh viên nào phù hợp với bộ lọc trong đợt Duyệt ${phase}.
    </div>`;
    return;
  }

  container.innerHTML = filtered.map(s => {
    const sid = s.mssv || s.studentId;
    const name = s.fullName || s.studentName || sid;
    const topic = (typeof window.getOfficialApprovedTopicTitle === 'function')
      ? window.getOfficialApprovedTopicTitle(s, s.topicTitle || 'Chưa cập nhật đề tài')
      : (s.topicTitle || 'Chưa cập nhật đề tài');
    const initial = (name || 'SV').charAt(0).toUpperCase();
    const supName = formatStudentSupervisorsForDisplay(s);
    const scInfo = scoreResolver(s);

    let statusBadge = '<span class="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">Chưa chấm</span>';
    let scoreDisplay = '--';
    if (scInfo.status === 'completed') {
      statusBadge = scInfo.isPassed
        ? '<span class="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">✓ Đạt yêu cầu</span>'
        : '<span class="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">✕ Không đạt yêu cầu</span>';
      if (scInfo.letterGrade) {
        const refTxt = scInfo.referenceScore ? ` <span class="text-[10px] text-slate-400 font-normal">(${scInfo.referenceScore})</span>` : '';
        scoreDisplay = `<span class="text-sm font-black text-purple-900">${scInfo.letterGrade}</span>${refTxt}`;
      } else if (scInfo.score !== null) {
        scoreDisplay = `<span class="text-sm font-black text-purple-900">${Number(scInfo.score).toFixed(1)}/10</span>`;
      }
    } else if (scInfo.status === 'draft') {
      statusBadge = '<span class="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">Bản nháp</span>';
      scoreDisplay = `<span class="text-sm font-bold text-amber-700">${scInfo.score != null ? Number(scInfo.score).toFixed(1) : '--'}</span>`;
    }

    return `
      <div class="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 hover:border-purple-300 hover:shadow-md transition-all flex flex-col md:flex-row md:items-center justify-between gap-4">
        <!-- Left: Student Info -->
        <div class="flex items-start gap-3.5 min-w-[260px] max-w-sm">
          <div class="w-11 h-11 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 font-black text-sm flex items-center justify-center shrink-0">
            ${initial}
          </div>
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <h4 class="font-black text-slate-900 text-sm leading-tight">${name}</h4>
              <span class="font-mono text-xs font-bold text-slate-500">${sid}</span>
            </div>
            <p class="text-xs text-slate-600 line-clamp-1" title="${escapeHtml(topic)}">
              <strong>Đề tài:</strong> ${escapeHtml(topic)}
            </p>
          </div>
        </div>

        <!-- Middle: Supervisor info & Metadata (STRICTLY NO FILE VIEW/DOWNLOAD) -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-4 text-xs text-slate-600 md:px-4 md:border-x md:border-slate-100 flex-1">
          <div>
            <span class="text-slate-400 block text-[10px] uppercase font-bold">Giảng viên Hướng dẫn</span>
            <span class="font-semibold text-slate-800">${supName}</span>
          </div>
          <div>
            <span class="text-slate-400 block text-[10px] uppercase font-bold">Giai đoạn</span>
            <span class="font-bold text-purple-800">Duyệt tiến độ ${phase}</span>
          </div>
        </div>

        <!-- Right: Status & Score Action -->
        <div class="flex items-center justify-between md:justify-end gap-3 shrink-0">
          <div class="text-right">
            <div>${scoreDisplay}</div>
            <div class="mt-0.5">${statusBadge}</div>
          </div>
          <button type="button" onclick="openScoreEntryModal('duyet_${phase}', '${sid}')" class="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0">
            <span>✍️</span> <span>${scInfo.status === 'completed' ? 'Sửa điểm' : 'Chấm điểm'}</span>
          </button>
        </div>
      </div>
    `;
  }).join('');
};

// 2. THUYẾT MINH (HD & PB)
window.renderAssessmentThesisList = function() {
  const targetRound = (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  const container = document.getElementById('assessment-list-thesis');
  if (!targetRound || !container) return;

  const actor = getEffectiveActor();
  const uEmail = (actor.email || '').toLowerCase().trim();
  const uId = actor.uid || actor.email;
  const isViewAll = actor.isAdmin && state.assessmentAdminScope === 'all';
  const rawRegs = (state.adminReviewData?.roundId === targetRound.id && state.adminReviewData?.registrations && state.adminReviewData.registrations.length > 0)
    ? state.adminReviewData.registrations
    : (targetRound.eligibleStudents || targetRound.registrations || []);
  const allRegs = rawRegs.map(s => getStudentFullProfile(s.mssv || s.studentId || s.id, targetRound));

  const reviewerAssignments = targetRound.reviewerAssignments || {};

  const candidates = allRegs.filter(s => {
    if (isViewAll) return true;
    const sid = s.mssv || s.studentId;
    const isReviewer = (reviewerAssignments[sid] === uId || reviewerAssignments[sid] === uEmail);
    const officials = (typeof getOfficialSupervisors === 'function') ? getOfficialSupervisors(s) : (s.officialSupervisors || []);
    const isSup = officials.some(sup => sup.supervisorId === uId || (sup.supervisorEmail && sup.supervisorEmail.toLowerCase() === uEmail));
    return isReviewer || isSup;
  });

  const scoreResolver = (s) => {
    const sid = s.mssv || s.studentId;
    const scObj = targetRound.thesisScores?.[sid] || {};
    const officials = (typeof getOfficialSupervisors === 'function') ? getOfficialSupervisors(s) : [];
    const isSup = officials.some(sup => sup.supervisorId === uId || (sup.supervisorEmail && sup.supervisorEmail.toLowerCase() === uEmail));
    const isReviewer = (reviewerAssignments[sid] === uId || reviewerAssignments[sid] === uEmail);

    let sc = null;
    if (isReviewer && !isSup) sc = scObj.pb;
    else if (isSup && !isReviewer) sc = scObj.hd;
    else sc = scObj.pb || scObj.hd;

    if (sc && sc.status === 'completed') return { status: 'completed', score: sc.score };
    if (sc && sc.status === 'draft') return { status: 'draft', score: sc.score };
    return { status: 'unscored', score: null };
  };

  updateFilterCountBadges(candidates, scoreResolver, 'atab-badge-thesis');
  const filtered = filterStudentList(candidates, scoreResolver);

  if (filtered.length === 0) {
    container.innerHTML = `<div class="p-8 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 text-xs font-medium">
      Không có sinh viên nào phù hợp với bộ lọc Thuyết minh.
    </div>`;
    return;
  }

  container.innerHTML = filtered.map(s => {
    const sid = s.mssv || s.studentId;
    const name = s.fullName || s.studentName || sid;
    const topic = (typeof window.getOfficialApprovedTopicTitle === 'function')
      ? window.getOfficialApprovedTopicTitle(s, s.topicTitle || 'Chưa cập nhật đề tài')
      : (s.topicTitle || 'Chưa cập nhật đề tài');
    const initial = (name || 'SV').charAt(0).toUpperCase();
    const supName = formatStudentSupervisorsForDisplay(s);

    const officials = (typeof getOfficialSupervisors === 'function') ? getOfficialSupervisors(s) : [];
    const isSup = isViewAll || officials.some(sup => sup.supervisorId === uId || (sup.supervisorEmail && sup.supervisorEmail.toLowerCase() === uEmail));
    const isReviewer = isViewAll || (reviewerAssignments[sid] === uId || reviewerAssignments[sid] === uEmail);

    const thesisObj = targetRound.thesisScores?.[sid] || {};
    const hdScore = thesisObj.hd?.score;
    const pbScore = thesisObj.pb?.score;

    return `
      <div class="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 hover:border-purple-300 hover:shadow-md transition-all flex flex-col md:flex-row md:items-center justify-between gap-4">
        <!-- Left: Info -->
        <div class="flex items-start gap-3.5 min-w-[260px] max-w-sm">
          <div class="w-11 h-11 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 font-black text-sm flex items-center justify-center shrink-0">
            ${initial}
          </div>
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <h4 class="font-black text-slate-900 text-sm leading-tight">${name}</h4>
              <span class="font-mono text-xs font-bold text-slate-500">${sid}</span>
            </div>
            <p class="text-xs text-slate-600 line-clamp-1" title="${escapeHtml(topic)}">
              <strong>Đề tài:</strong> ${escapeHtml(topic)}
            </p>
          </div>
        </div>

        <!-- Middle: Scores overview -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-4 text-xs text-slate-600 md:px-4 md:border-x md:border-slate-100 flex-1">
          <div>
            <span class="text-slate-400 block text-[10px] uppercase font-bold">GVHD</span>
            <span class="font-semibold text-slate-800">${supName}</span>
          </div>
          <div class="flex items-center gap-3">
            <div>
              <span class="text-slate-400 block text-[10px] uppercase font-bold">Điểm TM HD</span>
              <span class="font-bold ${hdScore != null ? 'text-emerald-700 font-mono text-sm' : 'text-slate-400'}">${hdScore != null ? Number(hdScore).toFixed(1) : '--'}</span>
            </div>
            <div>
              <span class="text-slate-400 block text-[10px] uppercase font-bold">Điểm TM PB</span>
              <span class="font-bold ${pbScore != null ? 'text-blue-700 font-mono text-sm' : 'text-slate-400'}">${pbScore != null ? Number(pbScore).toFixed(1) : '--'}</span>
            </div>
          </div>
        </div>

        <!-- Right: Actions -->
        <div class="flex items-center justify-between md:justify-end gap-2 shrink-0">
          ${isSup ? `
            <button type="button" onclick="openScoreEntryModal('tm_hd', '${sid}')" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1 cursor-pointer">
              <span>✍️</span> <span>TM GVHD</span>
            </button>
          ` : ''}
          ${isReviewer ? `
            <button type="button" onclick="openScoreEntryModal('tm_pb', '${sid}')" class="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1 cursor-pointer">
              <span>✍️</span> <span>TM Phản biện</span>
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
};

// 3. SƠ KHẢO
window.renderAssessmentPreliminaryList = function() {
  const targetRound = (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  const container = document.getElementById('assessment-list-preliminary');
  if (!targetRound || !container) return;

  const actor = getEffectiveActor();
  const uEmail = (actor.email || '').toLowerCase().trim();
  const uId = actor.uid || actor.email;
  const rawRegs = (state.adminReviewData?.roundId === targetRound.id && state.adminReviewData?.registrations && state.adminReviewData.registrations.length > 0)
    ? state.adminReviewData.registrations
    : (targetRound.eligibleStudents || targetRound.registrations || []);
  const allRegs = rawRegs.map(s => getStudentFullProfile(s.mssv || s.studentId || s.id, targetRound));

  const scoreResolver = (s) => {
    const sid = s.mssv || s.studentId;
    const key = `prelim_${sid}_${uId}`;
    const sc = targetRound.preliminaryScores?.[key];
    if (sc && sc.status === 'completed') return { status: 'completed', score: sc.score };
    if (sc && sc.status === 'draft') return { status: 'draft', score: sc.score };
    return { status: 'unscored', score: null };
  };

  updateFilterCountBadges(allRegs, scoreResolver, 'atab-badge-preliminary');
  const filtered = filterStudentList(allRegs, scoreResolver);

  if (filtered.length === 0) {
    container.innerHTML = `<div class="p-8 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 text-xs font-medium">
      Không có sinh viên nào phù hợp với bộ lọc Sơ khảo.
    </div>`;
    return;
  }

  container.innerHTML = filtered.map(s => {
    const sid = s.mssv || s.studentId;
    const name = s.fullName || s.studentName || sid;
    const topic = (typeof window.getOfficialApprovedTopicTitle === 'function')
      ? window.getOfficialApprovedTopicTitle(s, s.topicTitle || 'Chưa cập nhật đề tài')
      : (s.topicTitle || 'Chưa cập nhật đề tài');
    const initial = (name || 'SV').charAt(0).toUpperCase();
    const supName = formatStudentSupervisorsForDisplay(s);
    const scInfo = scoreResolver(s);

    // Summary of preliminary average
    const prelimSummary = getPreliminarySummary(sid, targetRound.id);
    const avgStr = prelimSummary.average != null ? Number(prelimSummary.average).toFixed(1) : '--';

    let statusBadge = '<span class="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">Chưa chấm</span>';
    let myScoreText = '--';
    if (scInfo.status === 'completed') {
      statusBadge = '<span class="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">Đã chấm</span>';
      myScoreText = `<span class="text-sm font-black text-purple-900">${Number(scInfo.score).toFixed(1)}/10</span>`;
    } else if (scInfo.status === 'draft') {
      statusBadge = '<span class="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">Bản nháp</span>';
      myScoreText = `<span class="text-sm font-bold text-amber-700">${scInfo.score != null ? Number(scInfo.score).toFixed(1) : '--'}</span>`;
    }

    return `
      <div class="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 hover:border-purple-300 hover:shadow-md transition-all flex flex-col md:flex-row md:items-center justify-between gap-4">
        <!-- Left: Info -->
        <div class="flex items-start gap-3.5 min-w-[260px] max-w-sm">
          <div class="w-11 h-11 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 font-black text-sm flex items-center justify-center shrink-0">
            ${initial}
          </div>
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <h4 class="font-black text-slate-900 text-sm leading-tight">${name}</h4>
              <span class="font-mono text-xs font-bold text-slate-500">${sid}</span>
            </div>
            <p class="text-xs text-slate-600 line-clamp-1" title="${escapeHtml(topic)}">
              <strong>Đề tài:</strong> ${escapeHtml(topic)}
            </p>
          </div>
        </div>

        <!-- Middle: Supervisor & Score stats -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-4 text-xs text-slate-600 md:px-4 md:border-x md:border-slate-100 flex-1">
          <div>
            <span class="text-slate-400 block text-[10px] uppercase font-bold">GVHD</span>
            <span class="font-semibold text-slate-800">${supName}</span>
          </div>
          <div>
            <span class="text-slate-400 block text-[10px] uppercase font-bold">Điểm TB Sơ khảo (${prelimSummary.count} lượt)</span>
            <span class="font-bold text-indigo-700 text-sm font-mono">${avgStr}</span>
          </div>
        </div>

        <!-- Right: Actions -->
        <div class="flex items-center justify-between md:justify-end gap-3 shrink-0">
          <div class="text-right">
            <div>${myScoreText}</div>
            <div class="mt-0.5">${statusBadge}</div>
          </div>
          <button type="button" onclick="openScoreEntryModal('preliminary', '${sid}')" class="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0">
            <span>✍️</span> <span>${scInfo.status === 'completed' ? 'Sửa điểm' : 'Chấm sơ khảo'}</span>
          </button>
        </div>
      </div>
    `;
  }).join('');
};

// 4. BẢO VỆ (HỘI ĐỒNG)
window.renderAssessmentDefenseList = function() {
  const targetRound = (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  const container = document.getElementById('assessment-list-defense');
  if (!targetRound || !container) return;

  const actor = getEffectiveActor();
  const uEmail = (actor.email || '').toLowerCase().trim();
  const uId = actor.uid || actor.email;

  // Find all activities with councils
  const isViewAll = actor.isAdmin && state.assessmentAdminScope === 'all';
  const actsWithCouncils = (targetRound.activities || []).filter(a => a.councilEnabled && Array.isArray(a.councils) && a.councils.length > 0);
  let availableCouncils = [];

  actsWithCouncils.forEach(act => {
    act.councils.forEach(c => {
      const members = Object.values(c.membersBySlot || {});
      const isMember = members.some(m => isUserMatchingCouncilMember(m, uEmail, uId));
      if (isViewAll || isMember) {
        availableCouncils.push({ act, council: c, isMember });
      }
    });
  });

  const councilSelect = document.getElementById('assessment-council-select');
  const selectWrapper = document.getElementById('assessment-council-select-wrapper');
  const singleTitleEl = document.getElementById('assessment-council-single-title');
  const bannerEl = document.getElementById('assessment-council-info-banner');
  const actionBoxEl = document.getElementById('assessment-council-action-box');

  if (availableCouncils.length === 0) {
    if (councilSelect) councilSelect.innerHTML = '<option value="">-- Chưa được phân công Hội đồng nào --</option>';
    if (selectWrapper) selectWrapper.classList.add('hidden');
    if (singleTitleEl) singleTitleEl.classList.add('hidden');
    if (bannerEl) bannerEl.classList.add('hidden');
    if (actionBoxEl) actionBoxEl.classList.add('hidden');
    container.innerHTML = '<div class="p-8 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 text-xs font-medium">Thầy/Cô chưa có phân công trong Hội đồng bảo vệ nào của đợt này.</div>';
    return;
  }

  if (bannerEl) bannerEl.classList.remove('hidden');
  if (actionBoxEl) actionBoxEl.classList.remove('hidden');

  if (availableCouncils.length === 1) {
    if (selectWrapper) selectWrapper.classList.add('hidden');
    if (singleTitleEl) {
      singleTitleEl.classList.remove('hidden');
      singleTitleEl.textContent = `${availableCouncils[0].council.name} (${availableCouncils[0].act.title || 'Đồ án'})`;
    }
    state.selectedAssessmentCouncilId = availableCouncils[0].council.id;
  } else {
    if (selectWrapper) selectWrapper.classList.remove('hidden');
    if (singleTitleEl) singleTitleEl.classList.add('hidden');
    if (councilSelect) {
      councilSelect.innerHTML = availableCouncils.map(item => {
        return `<option value="${item.council.id}">${item.council.name} (${item.act.title})</option>`;
      }).join('');

      if (!state.selectedAssessmentCouncilId || !availableCouncils.some(item => item.council.id === state.selectedAssessmentCouncilId)) {
        state.selectedAssessmentCouncilId = availableCouncils[0].council.id;
      }
      councilSelect.value = state.selectedAssessmentCouncilId;
    }
  }

  // Current council info
  const currentItem = availableCouncils.find(item => item.council.id === state.selectedAssessmentCouncilId) || availableCouncils[0];
  const act = currentItem.act;
  const council = currentItem.council;
  state.selectedAssessmentCouncilId = council.id;

  // Banner details (Room & Schedule only, NO members list)
  const nameEl = document.getElementById('assessment-cinfo-name');
  const statusEl = document.getElementById('assessment-cinfo-status');
  const timeRoomEl = document.getElementById('assessment-cinfo-time-room');

  if (nameEl) nameEl.textContent = council.name || 'Hội đồng Bảo vệ';
  if (statusEl) {
    const stMap = { preparing: 'Chuẩn bị', active: 'Đang diễn ra', ended: 'Kết thúc', finalized: 'Đã khóa' };
    statusEl.textContent = stMap[council.status] || 'Chuẩn bị';
  }
  if (timeRoomEl) {
    timeRoomEl.textContent = `📍 Phòng: ${council.room || 'Chưa cập nhật'} • 📅 Ngày: ${council.date || '--'} (${council.startTime || '--'} – ${council.endTime || '--'})`;
  }

  // Assigned students in this council
  const assignments = (act.councilStudentAssignments || []).filter(a => a.councilId === council.id);

  const studentsInCouncil = assignments.map((a, idx) => {
    const fullProfile = getStudentFullProfile(a.studentId, targetRound);
    return { ...fullProfile, ...a, _origIdx: idx };
  });

  // SORT STRICTLY BY PRESENTATION ORDER (LƯỢT BÁO CÁO)
  studentsInCouncil.sort((a, b) => {
    const orderA = (a.presentationOrder !== undefined && a.presentationOrder !== null && a.presentationOrder !== '') ? Number(a.presentationOrder) : ((a.order !== undefined && a.order !== null) ? Number(a.order) : a._origIdx + 1);
    const orderB = (b.presentationOrder !== undefined && b.presentationOrder !== null && b.presentationOrder !== '') ? Number(b.presentationOrder) : ((b.order !== undefined && b.order !== null) ? Number(b.order) : b._origIdx + 1);
    return orderA - orderB;
  });

  // Hydrate scores
  state.councilScores = state.councilScores || {};
  if (targetRound.councilScores) state.councilScores = { ...state.councilScores, ...targetRound.councilScores };
  if (targetRound.councilRubricScores) state.councilScores = { ...state.councilScores, ...targetRound.councilRubricScores };

  const scoreResolver = (s) => {
    const sid = s.mssv || s.studentId;
    const scoreKey = `${act.id}_${council.id}_${sid}_${uId}`;
    const scoreKeyEmail = `${act.id}_${council.id}_${sid}_${uEmail}`;
    const sc = state.councilScores?.[scoreKey] || state.councilScores?.[scoreKeyEmail] || targetRound.councilRubricScores?.[scoreKey] || targetRound.councilRubricScores?.[scoreKeyEmail] || targetRound.councilScores?.[scoreKey] || targetRound.councilScores?.[scoreKeyEmail];
    const draft = state.councilLocalDrafts?.[sid];

    if (sc?.status === 'completed' && !draft) {
      const val = sc.value !== undefined ? sc.value : (sc.totalScore ?? null);
      if (val !== undefined && val !== null && val !== '') {
        return { status: 'completed', score: val };
      }
    }
    const val = draft?.value !== undefined ? draft.value : (sc?.value !== undefined ? sc.value : (draft?.totalScore ?? sc?.totalScore ?? null));
    if (val !== undefined && val !== null && val !== '') {
      return { status: 'draft', score: val };
    }
    return { status: 'unscored', score: null };
  };

  updateFilterCountBadges(studentsInCouncil, scoreResolver, 'atab-badge-defense');
  const filtered = filterStudentList(studentsInCouncil, scoreResolver);

  if (studentsInCouncil.length === 0) {
    container.innerHTML = `
      <div class="p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-3">
        <div class="text-3xl">🏛️</div>
        <p class="text-slate-800 font-bold text-sm">Hội đồng "${council.name}" hiện chưa được phân công sinh viên.</p>
        <p class="text-xs text-slate-500 max-w-md mx-auto">Thầy/Cô vẫn có thể vào phòng Hội đồng để kiểm tra biểu mẫu tiêu chí chấm hoặc Quản trị viên sẽ phân bổ sinh viên vào Hội đồng.</p>
        <div class="pt-2">
          <button type="button" onclick="launchAssessmentCouncilWorkspace()" class="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition-all inline-flex items-center gap-2 cursor-pointer">
            <span>🏛️</span> <span>Mở phòng Hội đồng "${council.name}" & Tiêu chí</span>
          </button>
        </div>
      </div>
    `;
    return;
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="p-8 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 text-xs font-medium">
        Không có sinh viên nào phù hợp với bộ lọc trong Hội đồng bảo vệ.
      </div>
    `;
    return;
  }

  const hideSupervisor = Boolean(act?.hideSupervisorInCouncil || council?.hideSupervisorInCouncil);

  container.innerHTML = filtered.map((s, idx) => {
    const sid = s.mssv || s.studentId;
    const name = s.fullName || s.studentName || s.name || sid;
    const topic = (typeof window.getOfficialApprovedTopicTitle === 'function')
      ? window.getOfficialApprovedTopicTitle(s, s.topicTitle || 'Chưa cập nhật đề tài')
      : (s.topicTitle || 'Chưa cập nhật đề tài');
    const supDisplay = formatStudentSupervisorsForDisplay(s, hideSupervisor);
    const orderNum = s.presentationOrder || s.order || (s._origIdx !== undefined ? s._origIdx + 1 : idx + 1);

    // Defense status from council engine (presented/completed/presenting/waiting)
    const defenseStatus = s.presentationStatus || 'waiting';
    let statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">Chờ báo cáo</span>';
    if (defenseStatus === 'presenting') {
      statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 animate-pulse whitespace-nowrap">● Đang báo cáo</span>';
    } else if (defenseStatus === 'presented' || defenseStatus === 'completed') {
      statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap">✓ Đã báo cáo</span>';
    }

    // Scorer's personal score badge
    const scInfo = scoreResolver(s);
    let myScoreBadge = '';
    if (scInfo.status === 'completed') {
      const sVal = typeof scInfo.score === 'number' ? Number(scInfo.score).toFixed(1) : (scInfo.score || '--');
      myScoreBadge = `
        <div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-300 font-bold text-xs shadow-2xs">
          <span class="text-emerald-600 font-black">✓</span>
          <span class="text-[11px] text-emerald-700">Đã chấm:</span>
          <span class="font-mono font-black text-sm text-emerald-950">${sVal}</span>
        </div>
      `;
    } else if (scInfo.status === 'draft') {
      const sVal = typeof scInfo.score === 'number' ? Number(scInfo.score).toFixed(1) : (scInfo.score || '--');
      myScoreBadge = `
        <div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-950 border border-amber-300 font-bold text-xs shadow-2xs">
          <span class="text-amber-600">✍️</span>
          <span class="text-[11px] text-amber-800">Bản nháp:</span>
          <span class="font-mono font-black text-sm text-amber-950">${sVal}</span>
        </div>
      `;
    } else {
      myScoreBadge = `
        <div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 text-slate-400 border border-slate-200 font-semibold text-xs">
          <span class="text-slate-300">○</span>
          <span>Chưa chấm</span>
        </div>
      `;
    }

    return `
      <div onclick="openCouncilWorkspace('${targetRound.id}', '${act.id}', '${council.id}', '${sid}')" class="grid grid-cols-1 md:grid-cols-12 items-center gap-3 p-4 bg-white rounded-2xl border border-slate-200 hover:border-purple-300 hover:shadow-md transition-all duration-300 transform hover:-translate-y-0.5 cursor-pointer">
        <!-- Col 1: STT Lượt (Col span 1) -->
        <div class="hidden md:flex md:col-span-1 items-center justify-center">
          <div class="w-10 h-10 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 font-black text-sm flex items-center justify-center shadow-2xs">
            ${orderNum}
          </div>
        </div>

        <!-- Col 2: Info Sinh viên & Đề tài (Col span 5 or 8) -->
        <div class="col-span-1 ${hideSupervisor ? 'md:col-span-8' : 'md:col-span-5'} min-w-0 pr-2 space-y-1">
          <div class="flex items-center gap-2">
            <div class="md:hidden w-7 h-7 rounded-lg bg-purple-50 border border-purple-200 text-purple-700 font-black text-xs flex items-center justify-center shrink-0">
              ${orderNum}
            </div>
            <h4 class="font-black text-slate-900 text-sm leading-tight truncate" title="${escapeHtml(name)}">${escapeHtml(name)}</h4>
            <span class="font-mono text-xs font-bold text-slate-500 shrink-0">${sid}</span>
          </div>
          <p class="text-xs text-slate-600 truncate" title="${escapeHtml(topic)}">
            <span class="text-slate-400 font-medium">Đề tài:</span> ${escapeHtml(topic)}
          </p>
        </div>

        ${!hideSupervisor ? `
          <!-- Col 3: GVHD (Col span 3 - EXACT FIXED ALIGNMENT) -->
          <div class="col-span-1 md:col-span-3 min-w-0 md:px-3 md:border-l md:border-slate-100">
            <span class="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">GVHD</span>
            <div class="text-xs truncate mt-0.5" title="${escapeHtml(s.acceptedSupervisorName || '')}">
              ${supDisplay}
            </div>
          </div>
        ` : ''}

        <!-- Col 4: Trạng thái báo cáo & Điểm cá nhân đã chấm (Col span 3) -->
        <div class="col-span-1 md:col-span-3 flex items-center justify-between md:justify-end gap-3 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
          <div class="text-right shrink-0">
            <div>${statusBadge}</div>
          </div>
          <div class="shrink-0">
            ${myScoreBadge}
          </div>
        </div>
      </div>
    `;
  }).join('');
};

window.onAssessmentCouncilChange = function(councilId) {
  state.selectedAssessmentCouncilId = councilId;
  renderAssessmentDefenseList();
};

window.launchAssessmentCouncilWorkspace = function() {
  const targetRound = (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  if (!targetRound) return;

  const councilId = state.selectedAssessmentCouncilId;
  if (!councilId) {
    showToast('Chưa chọn Hội đồng nào!', 'warning');
    return;
  }

  let actId = null;
  (targetRound.activities || []).forEach(a => {
    if (a.councilEnabled && (a.councils || []).some(c => c.id === councilId)) {
      actId = a.id;
    }
  });

  if (targetRound.id && actId && councilId) {
    openCouncilWorkspace(targetRound.id, actId, councilId);
  } else {
    showToast('Không tìm thấy dữ liệu Hội đồng!', 'error');
  }
};

// 5. TỔNG KẾT (ADMIN ONLY)
window.renderAssessmentSummaryTable = function() {
  const targetRound = (state.rounds || []).find(r => r.id === state.selectedAssessmentRoundId) || state.activeRound;
  const tbody = document.getElementById('assessment-summary-tbody');
  if (!targetRound || !tbody) return;

  const ranking = computeRoundRanking(targetRound.id);
  const allStudents = [...(ranking.rankedStudents || []), ...(ranking.incompleteStudents || [])];

  const tabBadge = document.getElementById('atab-badge-summary');
  if (tabBadge) tabBadge.textContent = allStudents.length;

  if (allStudents.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" class="p-8 text-center text-slate-400">Chưa có dữ liệu tổng kết điểm cho đợt này.</td></tr>';
    return;
  }

  tbody.innerHTML = allStudents.map((st, idx) => {
    const isRanked = st.rank != null;
    const gvhdScore = st.components?.gvhd?.raw != null ? Number(st.components.gvhd.raw).toFixed(1) : '--';
    const tmHdScore = targetRound.thesisScores?.[st.studentId]?.hd?.score != null ? Number(targetRound.thesisScores[st.studentId].hd.score).toFixed(1) : '--';
    const tmPbScore = targetRound.thesisScores?.[st.studentId]?.pb?.score != null ? Number(targetRound.thesisScores[st.studentId].pb.score).toFixed(1) : '--';
    const tmScore = st.components?.tm?.raw != null ? Number(st.components.tm.raw).toFixed(1) : '--';
    const defenseScore = st.components?.defense?.raw != null ? Number(st.components.defense.raw).toFixed(1) : '--';
    const finalScore = isRanked && st.rawScore != null ? Number(st.rawScore).toFixed(2) : '--';
    const rankDisplay = isRanked ? ('#' + st.rank) : '--';
    const titleDisplay = st.title || (isRanked ? 'Hoàn thành' : 'Chưa đủ điểm');

    return `
      <tr class="hover:bg-slate-50 transition-colors">
        <td class="p-3 text-center font-mono font-bold text-slate-400">${rankDisplay}</td>
        <td class="p-3 font-mono font-bold text-slate-900 whitespace-nowrap">${st.studentId}</td>
        <td class="p-3 font-semibold text-slate-800 whitespace-nowrap">${st.fullName}</td>
        <td class="p-3 text-slate-600 whitespace-nowrap">${formatStudentSupervisorsForDisplay(findStudentInRound(st.studentId))}</td>
        <td class="p-3 text-center font-mono text-slate-700">${gvhdScore}</td>
        <td class="p-3 text-center font-mono text-slate-700">${tmHdScore}</td>
        <td class="p-3 text-center font-mono text-slate-700">${tmPbScore}</td>
        <td class="p-3 text-center font-mono font-semibold text-blue-800">${tmScore}</td>
        <td class="p-3 text-center font-mono font-semibold text-purple-800">${defenseScore}</td>
        <td class="p-3 text-center font-mono font-black text-slate-900 bg-slate-50">${finalScore}</td>
        <td class="p-3 text-center whitespace-nowrap">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isRanked ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
            ${titleDisplay}
          </span>
        </td>
      </tr>
    `;
  }).join('');
};

// --- SUBMODULE WINDOW BRIDGE ---
if (typeof window !== 'undefined') {
  if (typeof checkUserAssessmentCapabilities !== 'undefined') window.checkUserAssessmentCapabilities = checkUserAssessmentCapabilities;
  if (typeof filterStudentList !== 'undefined') window.filterStudentList = filterStudentList;
  if (typeof updateFilterCountBadges !== 'undefined') window.updateFilterCountBadges = updateFilterCountBadges;
  if (typeof scoreResolver !== 'undefined') window.scoreResolver = scoreResolver;
}
