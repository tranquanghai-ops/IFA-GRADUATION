import { getNextCouncilPresentation } from './council-presentation-state.js';
import { getCouncilMemberScorerId, getCouncilMemberSlots } from './council-score-helpers.js';

// --- Module Bridges ---
export const getOfficialSupervisors = (reg) => (typeof window !== 'undefined' && window.getOfficialSupervisors ? window.getOfficialSupervisors(reg) : (reg?.officialSupervisors || []));
export const getPreliminarySummary = (sid, rId) => (typeof window !== 'undefined' && typeof window.getPreliminarySummary === 'function' ? window.getPreliminarySummary(sid, rId) : null);

export function getStudentFullProfile(sid, arg2 = null, arg3 = null, arg4 = null) {
  if (!sid) return { studentId: '', mssv: '', fullName: '', topicTitle: '--' };

  const cleanId = String(sid).trim().toUpperCase();

  // Detect whether arg2 is round object or activity object
  let roundObj = null;
  let actObj = null;
  let councilObj = null;

  if (arg2 && (arg2.eligibleStudents || arg2.registrations || arg2.officialAssignments || arg2.activities || arg2.academicYear)) {
    roundObj = arg2;
  } else if (arg4 && (arg4.eligibleStudents || arg4.registrations || arg4.officialAssignments || arg4.activities)) {
    roundObj = arg4;
    actObj = arg2;
    councilObj = arg3;
  } else {
    actObj = arg2;
    councilObj = arg3;
    roundObj = arg4;
  }

  const currentRound = roundObj
    || (state.rounds || []).find(r => r.id === (state.activeCouncilWorkspace?.roundId || state.selectedAssessmentRoundId || state.selectedRoundId))
    || state.activeRound;
  const roundId = currentRound?.id || state.activeCouncilWorkspace?.roundId;

  const cachedList = state.councilStudentsByRound?.[roundId] || currentRound?.councilStudents || [];
  const cachedStudent = cachedList.find(s => (s.studentId === cleanId || s.mssv === cleanId || s.studentId === sid || s.mssv === sid));
  const councilAssignment = (actObj?.councilStudentAssignments || []).find(a =>
    String(a.studentId || '').trim().toUpperCase() === cleanId && (!councilObj || a.councilId === councilObj.id));

  const off = (currentRound?.officialAssignments || []).find(a => (a.studentId === cleanId || a.mssv === cleanId || a.id === cleanId || a.studentId === sid));
  const reg = (currentRound?.registrations || []).find(r => (r.studentId === cleanId || r.mssv === cleanId || r.id === cleanId || r.studentId === sid));
  const adminReg = (state.adminReviewData?.registrations || []).find(r => (r.studentId === cleanId || r.mssv === cleanId || r.id === cleanId || r.studentId === sid));
  const el = (currentRound?.eligibleStudents || []).find(e => (e.studentId === cleanId || e.mssv === cleanId || e.id === cleanId || e.studentId === sid));
  const cStudent = (currentRound?.councilStudents || []).find(s => (s.studentId === cleanId || s.mssv === cleanId || s.id === cleanId || s.studentId === sid));
  const topicReg = currentRound?.topicRegistrations?.[cleanId] || currentRound?.topicRegistrations?.[cleanId.toLowerCase()] || currentRound?.topicRegistrations?.[sid];

  let sObj = {
    studentId: cleanId,
    mssv: cleanId,
    ...(councilAssignment || {}),
    ...(cachedStudent || {}),
    ...(el || {}),
    ...(cStudent || {}),
    ...(adminReg || {}),
    ...(reg || {}),
    ...(off || {}),
    ...(topicReg || {})
  };

  const fac = (typeof window !== 'undefined' && typeof window.getFacultyStudent === 'function') 
    ? window.getFacultyStudent(cleanId) 
    : ((typeof window !== 'undefined' && typeof window.getFacultyStudentByMssv === 'function') ? window.getFacultyStudentByMssv(cleanId) : null);

  if (fac && !fac.isMissing) {
    sObj.fullName = sObj.fullName || sObj.studentName || fac.fullName || fac.name || cleanId;
    sObj.studentName = sObj.studentName || sObj.fullName || fac.name || fac.fullName || cleanId;
    sObj.className = sObj.className || sObj.studentClass || fac.className || fac.studentClass || '--';
    sObj.studentClass = sObj.className;
    sObj.major = sObj.major || fac.major;
    sObj.topicTitle = (sObj.topicTitle && sObj.topicTitle !== '--' && sObj.topicTitle !== 'Chưa đăng ký đề tài') ? sObj.topicTitle : (fac.topicTitle || fac.topic || '--');
    if (!sObj.acceptedSupervisorName && !sObj.supervisorName && (fac.supervisorName || fac.acceptedSupervisorName)) {
      sObj.acceptedSupervisorName = fac.supervisorName || fac.acceptedSupervisorName;
      sObj.supervisorName = sObj.acceptedSupervisorName;
    }
  }

  sObj.fullName = sObj.fullName || sObj.studentName || sObj.name || cleanId;
  sObj.topicTitle = (sObj.topicTitle && sObj.topicTitle !== '--') ? sObj.topicTitle : (sObj.topic || sObj.topicVietnamese || sObj.topicName || topicReg?.topicTitle || topicReg?.topic || fac?.topicTitle || fac?.topic || 'Chưa đăng ký đề tài');

  // Enforce official approved topic title over any pending proposals
  if (typeof window !== 'undefined' && typeof window.getOfficialApprovedTopicTitle === 'function') {
    const candidateSource = (reg && (reg.topicTitleHistory || reg.topicTitle)) ? reg
      : ((off && (off.topicTitleHistory || off.topicTitle)) ? off
      : ((topicReg && (topicReg.topicTitleHistory || topicReg.topicTitle)) ? topicReg : sObj));
    const officialApproved = window.getOfficialApprovedTopicTitle(candidateSource, null);
    if (officialApproved) {
      sObj.topicTitle = officialApproved;
    }
  }

  if (!sObj.acceptedSupervisorName && !sObj.supervisorName) {
    const adminRegMatch = (state.adminReviewData?.registrations || []).find(r => r.studentId === cleanId);
    if (adminRegMatch) {
      sObj.acceptedSupervisorName = adminRegMatch.acceptedSupervisorName || adminRegMatch.supervisorName;
      sObj.supervisorName = sObj.acceptedSupervisorName;
    } else if (fac?.supervisorName || fac?.acceptedSupervisorName) {
      sObj.acceptedSupervisorName = fac.supervisorName || fac.acceptedSupervisorName;
      sObj.supervisorName = sObj.acceptedSupervisorName;
    }
  }

  if (!sObj.officialSupervisors || sObj.officialSupervisors.length === 0) {
    if (typeof window !== 'undefined' && typeof window.getOfficialSupervisors === 'function') {
      sObj.officialSupervisors = window.getOfficialSupervisors(sObj);
    }
  }

  return sObj;
}

export const findStudentInRound = (sid, roundId) => {
  return getStudentFullProfile(sid, null, null, null);
};

if (typeof window !== 'undefined') {
  if (typeof initCouncilTouchSwipeListeners !== 'undefined') window.initCouncilTouchSwipeListeners = initCouncilTouchSwipeListeners;
  window.getStudentFullProfile = getStudentFullProfile;
  window.findStudentInRound = findStudentInRound;
}
/**
 * IFA+ Graduation — Council Live Workspace & Session Controls Submodule
 */

export function checkCouncilAuthorization(round, act, council, user) {
  if (!round || !act || !council) return { authorized: false, reason: 'Không tìm thấy dữ liệu Hội đồng' };
  
  const actor = user || getEffectiveActor();
  const isDirectMode = Boolean(state.isCouncilDirectMode || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('councilDirectMode') === 'true'));

  if (!actor || !actor.email) {
    return { authorized: false, reason: 'Vui lòng đăng nhập để truy cập Hội đồng.' };
  }

  const userEmail = actor.email.toLowerCase().trim();
  const userId = actor.uid || actor.email;
  const membersBySlot = council.membersBySlot || {};

  // Check all members assigned to this council
  for (const [slotKey, assigned] of Object.entries(membersBySlot)) {
    if (assigned) {
      let isMatch = false;
      if (typeof window.isUserMatchingCouncilMember === 'function') {
        isMatch = window.isUserMatchingCouncilMember(assigned, userEmail, userId);
      }
      if (!isMatch) {
        const memEmail = String(assigned.memberEmail || assigned.email || '').toLowerCase().trim();
        const memId = String(assigned.memberId || assigned.id || '').trim();
        const isEmailMatch = Boolean(memEmail && userEmail && memEmail === userEmail);
        const isIdMatch = Boolean(memId && (memId === userId || memId.toLowerCase() === userEmail));
        let isMasterMatch = false;
        if (memId && state.supervisorsMaster && state.supervisorsMaster.length > 0) {
          const matchedSup = state.supervisorsMaster.find(s => s.id === memId);
          if (matchedSup && matchedSup.email && matchedSup.email.toLowerCase().trim() === userEmail) {
            isMasterMatch = true;
          }
        }
        isMatch = isEmailMatch || isIdMatch || isMasterMatch;
      }

      if (isMatch) {
        const slotObj = (council?.memberSlots || []).find(s => s.key === slotKey);
        const memberRole = String(assigned.role || slotObj?.name || slotObj?.label || '').toLowerCase();
        const isMinutesSecretary = /biên bản|bien ban|minutes/.test(`${slotKey} ${memberRole}`);
        const isSec = (slotKey === 'secretary' || slotKey.startsWith('secretary') || memberRole.includes('thư ký') || isMinutesSecretary);
        const isChair = (slotKey === 'chair' || slotKey.startsWith('chair') || String(assigned.role || '').toLowerCase().includes('chủ tịch'));
        const roleLabel = assigned.role || slotObj?.name || (isChair ? 'Chủ tịch Hội đồng' : (isMinutesSecretary ? 'Thư ký biên bản' : (isSec ? 'Thư ký Hội đồng' : 'Thành viên Hội đồng')));

        const canScore = (assigned.canScore !== undefined)
          ? Boolean(assigned.canScore)
          : (slotObj?.canScore !== undefined ? Boolean(slotObj.canScore) : true);

        const canOperate = (assigned.canOperate !== undefined)
          ? Boolean(assigned.canOperate)
          : (slotObj?.canOperate !== undefined ? Boolean(slotObj.canOperate) : (isSec || isChair));

        return {
          authorized: true,
          role: slotKey,
          roleName: roleLabel,
          slotKey: slotKey,
          canScore: canScore,
          canOperate: canOperate,
          isSecretary: isSec,
          isMinutesSecretary,
          isChair: isChair,
          isAdmin: isDirectMode ? false : Boolean(actor.isAdmin && !actor.impersonating),
          canCalibrate: isChair || Boolean(actor.isAdmin && !isDirectMode),
          canFinalize: isChair || Boolean(actor.isAdmin && !isDirectMode)
        };
      }
    }
  }

  // Real Admin handling:
  // If in direct council mode (?hd=CODE), Admin acts as a normal council member if not explicitly assigned
  if (actor.isAdmin && !actor.impersonating) {
    if (isDirectMode) {
      return {
        authorized: true,
        role: 'member',
        roleName: 'Thành viên Hội đồng',
        slotKey: 'member_evaluator',
        canScore: true,
        isSecretary: false,
        isChair: false,
        isAdmin: false,
        canCalibrate: false,
        canFinalize: false
      };
    }
    return {
      authorized: true,
      role: 'admin',
      roleName: 'Quản trị viên',
      slotKey: null,
      canScore: true,
      isSecretary: true,
      isChair: true,
      isAdmin: true,
      canCalibrate: true,
      canFinalize: true
    };
  }

  // Student is strictly denied
  return {
    authorized: false,
    reason: `Tài khoản đang đăng nhập (${userEmail}) chưa được phân vào Hội đồng này. Vui lòng đổi sang email đã được phân công.`
  };
}

export function resolveCouncilScorerId(council, auth, actor = getEffectiveActor()) {
  const member = council?.membersBySlot?.[auth?.slotKey];
  // Guest scores must use an identity the security rules can verify directly.
  if (actor?.email && !String(actor.email).toLowerCase().endsWith('@tdtu.edu.vn')) {
    return String(actor.email).toLowerCase().trim();
  }
  return member?.memberId || member?.memberEmail || actor?.uid || actor?.email || '';
}

function applyCouncilLiveSnapshot(round, activityId, councilId, live) {
  if (!round || !live) return;
  const activity = (round.activities || []).find(item => item.id === activityId);
  const council = (activity?.councils || []).find(item => item.id === councilId);
  if (!activity || !council) return;
  if (council.status !== 'finalized' && council.status !== 'completed') {
    council.status = live.status || council.status;
  }
  council.liveTimer = live.liveTimer || council.liveTimer;
  council.timerSettings = live.timerSettings || council.timerSettings;
  (activity.councilStudentAssignments || []).forEach(assignment => {
    const status = live.presentationStatuses?.[assignment.studentId];
    if (assignment.councilId === councilId && ['waiting', 'presenting', 'presented'].includes(status)) {
      assignment.presentationStatus = status;
    }
  });
  if (Array.isArray(live.presentationOrder) && live.presentationOrder.length > 0) {
    live.presentationOrder.forEach((sid, idx) => {
      const assignment = (activity.councilStudentAssignments || []).find(a => a.councilId === councilId && a.studentId === sid);
      if (assignment) {
        assignment.order = idx + 1;
      }
    });
  }
}

function councilLiveDocRef(roundId, activityId, councilId) {
  return doc(db, 'graduationRounds', roundId, 'councilLive', `${activityId}_${councilId}`);
}

async function ensureCouncilLiveMembershipIndex(roundId, activityId, council) {
  // Act-as demotes the UI role, but the real authenticated administrator still
  // needs to seed the narrow membership index for a legacy council.
  if ((!state.isAdmin && !state.realIsAdmin) || !council) return;
  const members = Object.entries(council.membersBySlot || {}).map(([role, member]) => ({ role, member }));
  if (council.chairEmail && !members.some(({ member }) => member?.memberEmail === council.chairEmail)) {
    members.push({ role: 'chair', member: { memberEmail: council.chairEmail } });
  }
  await Promise.all(members.map(async ({ role, member }) => {
    const memberEmail = String(member?.memberEmail || member?.email || '').toLowerCase().trim();
    if (!memberEmail) return;
    const membershipId = `${activityId}_${council.id}_${memberEmail}`;
    await setDoc(doc(db, 'graduationRounds', roundId, 'councilMemberships', membershipId), {
      roundId,
      activityId,
      councilId: council.id,
      memberEmail,
      role,
      active: true,
      updatedAt: new Date().toISOString()
    }, { merge: true });
  }));
}

async function persistCouncilLiveState(round, activityId, councilId) {
  const activity = (round?.activities || []).find(item => item.id === activityId);
  const council = (activity?.councils || []).find(item => item.id === councilId);
  if (!round || !activity || !council) return false;
  const presentationStatuses = {};
  const councilStudents = (activity.councilStudentAssignments || [])
    .filter(a => a.councilId === councilId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  councilStudents.forEach(assignment => {
    presentationStatuses[assignment.studentId] = assignment.presentationStatus || 'waiting';
  });
  const live = {
    activityId,
    councilId,
    status: council.status || 'preparing',
    presentationStatuses,
    presentationOrder: councilStudents.map(a => a.studentId),
    liveTimer: council.liveTimer || {},
    timerSettings: council.timerSettings || {},
    updatedAt: Date.now(),
    updatedBy: getEffectiveActor().email || ''
  };
  try {
    await setDoc(councilLiveDocRef(round.id, activityId, councilId), live, { merge: true });
    state.activeCouncilLiveSnapshot = live;
    return true;
  } catch (err) {
    console.error('Council live state write failed:', err);
    showToast('Không đồng bộ được lượt trình bày. Vui lòng thử lại.', 'error');
    return false;
  }
}

export function getRequiredScorers(council, act) {
  const slots = getCouncilMemberSlots(council, act);
  return slots.filter(s => {
    const assigned = council?.membersBySlot?.[s.key];
    const canScore = assigned?.canScore !== undefined ? assigned.canScore : (s.canScore !== false);
    return s.type === 'mandatory' && canScore !== false;
  });
}

export function getGuestScorers(council, act) {
  const slots = getCouncilMemberSlots(council, act);
  return slots.filter(s => {
    const assigned = council?.membersBySlot?.[s.key];
    const canScore = assigned?.canScore !== undefined ? assigned.canScore : (s.canScore !== false);
    return s.type === 'guest' && canScore !== false;
  });
}

// 3. COUNCIL WORKSPACE OPEN & REAL-TIME LISTENER
window.openCouncilWorkspace = async function(roundId, activityId, councilId, autoSelectedStudentId = null) {
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);

  if (!targetRound || !act || !council) {
    showToast('Không tìm thấy thông tin Hội đồng được yêu cầu.', 'error');
    return false;
  }

  const isDirectMode = Boolean(state.isCouncilDirectMode || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('councilDirectMode') === 'true'));

  // AUTHORIZATION CHECK
  const authCheck = checkCouncilAuthorization(targetRound, act, council, getEffectiveActor());
  if (!authCheck.authorized) {
    document.documentElement.classList.remove('council-direct-entry');
    document.body?.classList.remove('council-standalone-active');
    showToast(authCheck.reason || 'Bạn không có quyền truy cập Hội đồng này.', 'error');
    return false;
  }
  if (isDirectMode && typeof document !== 'undefined' && document.body) {
    document.body.classList.add('council-standalone-active');
  }

  // Ensure faculty dataset is loaded for student names, topics & supervisor resolution
  if (typeof window !== 'undefined' && typeof window.ensureFacultyDatasetLoaded === 'function' && (!state.facultyStudents || state.facultyStudents.length === 0)) {
    await window.ensureFacultyDatasetLoaded().catch(() => {});
  } else if (typeof ensureFacultyDatasetLoaded === 'function' && (!state.facultyStudents || state.facultyStudents.length === 0)) {
    await ensureFacultyDatasetLoaded().catch(() => {});
  }

  // Ensure round students are loaded
  if (typeof window !== 'undefined' && typeof window.loadCouncilRoundStudents === 'function') {
    await window.loadCouncilRoundStudents(roundId).catch(() => {});
  } else if (typeof loadCouncilRoundStudents === 'function') {
    await loadCouncilRoundStudents(roundId).catch(() => {});
  }

  // External council members cannot list full student records. Read only the
  // minimal, council-scoped profiles prepared by the administrator.
  if (!state.isAdmin && !state.isSupervisor) {
    const assigned = (act.councilStudentAssignments || []).filter(a => a.councilId === councilId);
    const profiles = await Promise.all(assigned.map(async assignment => {
      try {
        const snap = await getDoc(doc(db, 'graduationRounds', roundId, 'councilStudentAssignments', `${activityId}_${assignment.studentId}`));
        return snap.exists() ? snap.data() : null;
      } catch (err) {
        console.warn('Council student profile unavailable:', assignment.studentId, err?.code || err);
        return null;
      }
    }));
    state.councilStudentsByRound = state.councilStudentsByRound || {};
    const existing = state.councilStudentsByRound[roundId] || [];
    const byId = new Map(existing.map(student => [String(student.studentId || student.mssv).toUpperCase(), student]));
    profiles.filter(Boolean).forEach(profile => {
      const key = String(profile.studentId).toUpperCase();
      byId.set(key, { ...(byId.get(key) || {}), ...profile });
    });
    state.councilStudentsByRound[roundId] = [...byId.values()];
  }

  state.activeCouncilWorkspace = {
    roundId,
    activityId,
    councilId,
    auth: authCheck
  };
  await ensureCouncilLiveMembershipIndex(roundId, activityId, council).catch(err => console.warn('Council membership index notice:', err));
  state.activeCouncilLiveSnapshot = null;
  try {
    const liveSnap = await getDoc(councilLiveDocRef(roundId, activityId, councilId));
    if (liveSnap.exists()) {
      state.activeCouncilLiveSnapshot = liveSnap.data();
      applyCouncilLiveSnapshot(targetRound, activityId, councilId, state.activeCouncilLiveSnapshot);
    }
  } catch (err) {
    console.warn('Council live state load notice:', err);
  }

  state.councilLocalDrafts = state.councilLocalDrafts || {};
  state.councilScores = state.councilScores || {};

  // Load existing scores from round doc & subcollection
  await loadCouncilScores(roundId, activityId, councilId);

  // Setup initial selected student
  const forceStoppedIds = new Set();
  [
    ...(Array.isArray(targetRound?.eligibleStudents) ? targetRound.eligibleStudents : []),
    ...(Array.isArray(targetRound?.registrations) ? targetRound.registrations : []),
    ...(Array.isArray(state.councilStudentsByRound?.[roundId]) ? state.councilStudentsByRound[roundId] : []),
    ...((state.adminReviewData?.roundId === roundId && Array.isArray(state.adminReviewData?.registrations)) ? state.adminReviewData.registrations : [])
  ].forEach(s => {
    if (s && s.forceStopped === true) {
      const k = String(s.studentId || s.mssv || s.id || '').trim().toUpperCase();
      if (k) forceStoppedIds.add(k);
    }
  });
  const isCouncilClosed = Boolean(council?.status === 'ended' || council?.status === 'finalized' || council?.status === 'completed');

  const assignments = act.councilStudentAssignments || [];
  const councilStudents = assignments
    .filter(a => a.councilId === councilId)
    .filter(a => isCouncilClosed || !forceStoppedIds.has(String(a.studentId || '').trim().toUpperCase()))
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const presentingStudent = councilStudents.find(a => a.presentationStatus === 'presenting');

  if (autoSelectedStudentId) {
    state.activeCouncilSelectedStudentId = autoSelectedStudentId;
  } else if (presentingStudent) {
    state.activeCouncilSelectedStudentId = presentingStudent.studentId;
  } else if (councilStudents.length > 0) {
    state.activeCouncilSelectedStudentId = councilStudents[0].studentId;
  } else {
    state.activeCouncilSelectedStudentId = null;
  }

  // Sync live timer from council
  const currentCouncil = (act.councils || []).find(c => c.id === councilId);
  if (currentCouncil) {
    syncLiveTimerFromCouncil(currentCouncil);
  }

  // Render UI
  renderCouncilWorkspaceFull();

  // Show modal
  document.getElementById('modal-council-workspace')?.classList.remove('hidden');

  // Real-time Firestore Listener
  setupCouncilRealtimeSync(roundId, activityId, councilId);
  return true;
};

window.handleCouncilDirectLogout = async function() {
  const confirmed = await showConfirm('Đăng xuất', 'Bạn muốn đăng xuất khỏi phiên chấm Hội đồng?', { confirmText: 'Đăng xuất' });
  if (confirmed) {
    stopCouncilTimerAlarm();
    if (state.activeCouncilUnsubscribe) state.activeCouncilUnsubscribe();
    if (state.activeCouncilScoresUnsubscribe) state.activeCouncilScoresUnsubscribe();
    if (state.activeCouncilLiveUnsubscribe) state.activeCouncilLiveUnsubscribe();
    state.activeCouncilUnsubscribe = null;
    state.activeCouncilScoresUnsubscribe = null;
    state.activeCouncilLiveUnsubscribe = null;
    closeCouncilMemberMenu();
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('pendingCouncilCode');
      sessionStorage.removeItem('councilDirectMode');
      sessionStorage.removeItem('directCouncilCode');
    }
    state.isCouncilDirectMode = false;
    document.documentElement.classList.remove('council-direct-entry');
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('council-standalone-active');
    }
    if (typeof window.handleLogout === 'function') {
      await window.handleLogout();
    } else {
      window.location.href = window.location.origin;
    }
  }
};

window.closeCouncilWorkspace = function() {
  const isDirectMode = Boolean(state.isCouncilDirectMode || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('councilDirectMode') === 'true'));
  if (isDirectMode) {
    window.handleCouncilDirectLogout();
    return;
  }

  if (state.activeCouncilUnsubscribe) {
    try { state.activeCouncilUnsubscribe(); } catch (e) {}
    state.activeCouncilUnsubscribe = null;
  }
  if (state.activeCouncilScoresUnsubscribe) {
    try { state.activeCouncilScoresUnsubscribe(); } catch (e) {}
    state.activeCouncilScoresUnsubscribe = null;
  }
  if (state.activeCouncilLiveUnsubscribe) {
    try { state.activeCouncilLiveUnsubscribe(); } catch (e) {}
    state.activeCouncilLiveUnsubscribe = null;
  }
  if (state.councilTimer?.intervalId) {
    clearInterval(state.councilTimer.intervalId);
    state.councilTimer.intervalId = null;
  }
  if (state.councilTimer) {
    state.councilTimer.isRunning = false;
  }
  stopCouncilTimerAlarm();
  document.getElementById('modal-council-workspace')?.classList.add('hidden');

  // Seamless live auto-update of outer defense list
  if (typeof window.renderAssessmentDefenseList === 'function' && state.currentView === 'assessment') {
    window.renderAssessmentDefenseList();
  }
  if (typeof window.renderAssessmentHeroCard === 'function' && state.currentView === 'assessment') {
    window.renderAssessmentHeroCard();
  }
};

function setupCouncilRealtimeSync(roundId, activityId, councilId) {
  if (state.activeCouncilUnsubscribe) {
    state.activeCouncilUnsubscribe();
    state.activeCouncilUnsubscribe = null;
  }
  if (state.activeCouncilScoresUnsubscribe) {
    state.activeCouncilScoresUnsubscribe();
    state.activeCouncilScoresUnsubscribe = null;
  }
  if (state.activeCouncilLiveUnsubscribe) {
    state.activeCouncilLiveUnsubscribe();
    state.activeCouncilLiveUnsubscribe = null;
  }

  state.activeCouncilLiveUnsubscribe = onSnapshot(councilLiveDocRef(roundId, activityId, councilId), (snap) => {
    if (!snap.exists()) return;
    state.activeCouncilLiveSnapshot = snap.data();
    const round = (state.rounds || []).find(item => item.id === roundId);
    const previousStatus = (round?.activities || []).find(item => item.id === activityId)?.councils?.find(item => item.id === councilId)?.status;
    applyCouncilLiveSnapshot(round, activityId, councilId, state.activeCouncilLiveSnapshot);
    const activity = (round?.activities || []).find(item => item.id === activityId);
    const council = (activity?.councils || []).find(item => item.id === councilId);
    if (council) syncLiveTimerFromCouncil(council);
    if (previousStatus !== council?.status) renderCouncilWorkspaceFull();
    else renderCouncilWorkspacePartialSync();
  }, (err) => console.warn('Realtime council live listener notice:', err));

  const actorEmail = String(getEffectiveActor()?.email || '').toLowerCase().trim();
  const wsAuth = state.activeCouncilWorkspace?.auth || {};
  const guestScoreOnly = !state.isAdmin && !wsAuth.isAdmin && !wsAuth.isChair && !wsAuth.isSecretary && !actorEmail.endsWith('@tdtu.edu.vn');
  const scoreQuery = guestScoreOnly
    ? query(collection(db, 'graduationRounds', roundId, 'reviewDecisions'), where('scorerEmail', '==', actorEmail))
    : query(collection(db, 'graduationRounds', roundId, 'reviewDecisions'), where('activityId', '==', activityId), where('councilId', '==', councilId));
  state.activeCouncilScoresUnsubscribe = onSnapshot(scoreQuery, (snap) => {
    snap.docs.forEach(scoreDoc => {
      const data = scoreDoc.data();
      if (data.activityId !== activityId || data.councilId !== councilId || !data.studentId || !data.scorerId) return;
      const key = `${data.activityId}_${data.councilId}_${data.studentId}_${data.scorerId}`;
      state.councilScores[key] = data;
    });
    renderCouncilWorkspacePartialSync();
    renderScoringSection();
  }, (err) => console.warn('Realtime council scores listener notice:', err));

  try {
    const roundRef = doc(db, 'graduationRounds', roundId);
    state.activeCouncilUnsubscribe = onSnapshot(roundRef, (snap) => {
      if (!snap.exists()) return;
      const updatedData = { id: snap.id, ...snap.data() };
      
      // Update in state.rounds
      const rIdx = (state.rounds || []).findIndex(r => r.id === roundId);
      if (rIdx >= 0) state.rounds[rIdx] = updatedData;
      applyCouncilLiveSnapshot(updatedData, activityId, councilId, state.activeCouncilLiveSnapshot);

      // Update nested scores if present
      if (updatedData.councilScores) {
        // reviewDecisions is the durable score source. The legacy round cache can
        // lag behind a freshly saved council member score, especially during act-as.
        state.councilScores = { ...updatedData.councilScores, ...(state.councilScores || {}) };
      }

      // Sync council live timer across all connected members
      const updatedAct = (updatedData.activities || []).find(a => a.id === activityId);
      const updatedCouncil = (updatedAct?.councils || []).find(c => c.id === councilId);
      if (updatedCouncil) {
        syncLiveTimerFromCouncil(updatedCouncil);
      }

      // Re-render Council Workspace WITHOUT changing selected student!
      renderCouncilWorkspacePartialSync();

      // Refresh outer assessment list in real-time
      if (typeof window.renderAssessmentDefenseList === 'function' && state.currentView === 'assessment') {
        window.renderAssessmentDefenseList();
      }
      if (typeof window.renderAssessmentHeroCard === 'function' && state.currentView === 'assessment') {
        window.renderAssessmentHeroCard();
      }
    }, (err) => {
      console.warn('Realtime council listener notice:', err);
    });
  } catch (err) {
    console.warn('Firestore onSnapshot setup notice:', err);
  }
}

async function loadCouncilScores(roundId, activityId, councilId) {
  state.councilScores = state.councilScores || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  if (targetRound?.councilScores) {
    state.councilScores = { ...state.councilScores, ...targetRound.councilScores };
  }

  // Best effort query subcollection reviewDecisions
  try {
    const actorEmail = String(getEffectiveActor()?.email || '').toLowerCase().trim();
    const guestScoreOnly = !state.isAdmin && !actorEmail.endsWith('@tdtu.edu.vn');
    const q = guestScoreOnly
      ? query(collection(db, 'graduationRounds', roundId, 'reviewDecisions'), where('scorerEmail', '==', actorEmail))
      : query(collection(db, 'graduationRounds', roundId, 'reviewDecisions'), where('activityId', '==', activityId), where('councilId', '==', councilId));
    const snap = await getDocs(q);
    if (snap && !snap.empty) {
      snap.docs.forEach(d => {
        const data = d.data();
        if (!data || data.activityId !== activityId || data.councilId !== councilId || !data.studentId) return;
        const resolvedScorer = data.scorerId || data.scorerEmail || data.decidedBy || d.id;
        const k = `${data.activityId}_${data.councilId}_${data.studentId}_${resolvedScorer}`;
        state.councilScores[k] = data;
      });
    }
  } catch (e) {
    console.warn('[loadCouncilScores] Query error:', e?.message || e);
  }
}

// 4. WORKSPACE RENDERING METHODS
function renderCouncilWorkspaceFull() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!targetRound || !act || !council) return;

  // Header Elements
  document.getElementById('cws-council-name').textContent = String(council.name || '').match(/(?:HĐ|Hội đồng)\s*(\d+)/i)?.[1] || council.name || '';
  document.getElementById('cws-council-meta').textContent = `📍 Phòng: ${council.room || 'Đang cập nhật'} • 📅 ${council.date || '--'} (${council.startTime || '--'} – ${council.endTime || '--'})`;

  // Status Badge (v2.0.0-beta.1: preparing -> active -> ended -> finalized)
  const statusBadge = document.getElementById('cws-council-status-badge');
  if (statusBadge) {
    const cStat = council.status || 'preparing';
    const active = cStat === 'active' || cStat === 'ongoing';
    const statusText = active ? 'Hội đồng đang diễn ra.' : cStat === 'ended' ? 'Hội đồng đã kết thúc.' : (cStat === 'finalized' || cStat === 'completed') ? 'Hội đồng đã chốt điểm.' : 'Hội đồng chưa bắt đầu.';
    statusBadge.className = `cws-status-dot ${active ? 'is-active' : 'is-stopped'}`;
    statusBadge.setAttribute('aria-label', `Xem trạng thái: ${statusText}`);
    statusBadge.setAttribute('title', statusText);
    statusBadge.setAttribute('aria-expanded', 'false');
    const details = document.getElementById('cws-status-details');
    if (details) { details.textContent = statusText; details.classList.add('hidden'); }
  }

  // Role & Member Badges
  const actor = getEffectiveActor();
  const councilMember = council.membersBySlot?.[auth.slotKey];
  const memberDisplayName = councilMember?.memberName || councilMember?.name || actor?.name || actor?.displayName || state.user?.displayName || '';
  const memberRoleText = auth.roleName || 'Thành viên';

  const roleBadge = document.getElementById('cws-my-role-badge');
  const memberHeading = document.getElementById('cws-member-heading');
  if (memberHeading) memberHeading.textContent = memberDisplayName || 'Thành viên hội đồng';
  if (roleBadge) {
    roleBadge.textContent = memberRoleText.replace('Hội đồng', 'hội đồng');
  }

  const mobileMemberLine = document.getElementById('cws-mobile-member-line');
  if (mobileMemberLine) {
    mobileMemberLine.textContent = `👤 ${memberDisplayName || actor?.email || 'Thành viên hội đồng'}`;
  }
  const memberMenuName = document.getElementById('cws-member-menu-name');
  const memberMenuRole = document.getElementById('cws-member-menu-role');
  const memberMenuEmail = document.getElementById('cws-member-menu-email');
  if (memberMenuName) memberMenuName.textContent = memberDisplayName || 'Thành viên hội đồng';
  if (memberMenuRole) memberMenuRole.textContent = `${council.name || 'Hội đồng'} · ${memberRoleText}`;
  if (memberMenuEmail) memberMenuEmail.textContent = actor?.email || state.user?.email || '';
  closeCouncilMemberMenu();

  // Session Controls (Secretary / Chair / Admin)
  const sessionControls = document.getElementById('cws-session-controls');
  if (sessionControls) {
    if (auth.isAdmin || auth.isSecretary || auth.isChair || auth.canOperate) {
      sessionControls.classList.remove('hidden');
      sessionControls.classList.add('flex');
      const startBtn = document.getElementById('btn-start-council-session');
      const endBtn = document.getElementById('btn-end-council-session');
      const finBtn = document.getElementById('btn-finalize-council-session');
      const reopenBtn = document.getElementById('btn-reopen-council-session');
      const cStat = council.status || 'preparing';
      const mayEnd = Boolean(auth.isAdmin || auth.isChair);

      if (startBtn) startBtn.classList.toggle('hidden', cStat !== 'preparing' || (!auth.isAdmin && !auth.isSecretary && !auth.isChair && !auth.canOperate));
      const showEnd = mayEnd && (cStat === 'active' || cStat === 'ongoing');
      document.getElementById('cws-end-session-footer')?.classList.toggle('hidden', !showEnd);
      if (endBtn) endBtn.classList.toggle('hidden', !showEnd);
      if (finBtn) finBtn.classList.toggle('hidden', cStat !== 'ended' || (!auth.isAdmin && !auth.isChair));
      if (reopenBtn) reopenBtn.classList.toggle('hidden', cStat !== 'finalized' || !auth.isAdmin);
    } else {
      sessionControls.classList.add('hidden');
      document.getElementById('cws-end-session-footer')?.classList.add('hidden');
    }
  }

  // Direct Council Link Mode Header Actions
  const isDirectMode = Boolean(state.isCouncilDirectMode || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('councilDirectMode') === 'true'));
  const normalClose = document.getElementById('btn-cws-normal-close');

  if (isDirectMode) {
    if (normalClose) normalClose.classList.add('hidden');
  } else {
    if (normalClose) normalClose.classList.remove('hidden');
  }

  renderCouncilStudentList();
  renderCouncilSelectedStudentDetails();
  renderPresentationTimerUI();
  renderPostCouncilSection();
  renderAuditLogsSection();
  renderCouncilMemberRankingList();
}

function renderCouncilWorkspacePartialSync() {
  // Update student list badges & counts
  renderCouncilStudentList();
  updateCouncilSelectedStudentSurface();

  // Update presenting banner
  renderPresentingBanner();

  // Update secretary controls for current student
  renderSecretaryControls();

  // Update countdown timer
  renderPresentationTimerUI();

  // Update scorers completion progress & admin monitor
  renderScorersProgress();
  renderAdminMonitor();

  // Update post-council calibration and audit logs
  renderPostCouncilSection();
  renderAuditLogsSection();
  renderCouncilMemberRankingList();
}

// --- PRESENTATION COUNTDOWN TIMER CONTROLS ---

export function syncLiveTimerFromCouncil(council) {
  const liveTimer = council?.liveTimer;
  state.councilTimer = state.councilTimer || {
    intervalId: null,
    durationSeconds: 15 * 60,
    remainingSeconds: 15 * 60,
    isRunning: false,
    studentId: null
  };
  const timer = state.councilTimer;

  timer.shortAddSeconds = council?.timerSettings?.shortAddSeconds || 30;
  timer.longAddSeconds = council?.timerSettings?.longAddSeconds || 60;
  timer.soundChoice = council?.timerSettings?.soundChoice || 1;

  if (!liveTimer) {
    if (timer.intervalId) clearInterval(timer.intervalId);
    timer.intervalId = null;
    timer.durationSeconds = council?.timerSettings?.durationSeconds || 900;
    timer.remainingSeconds = timer.durationSeconds;
    timer.isRunning = false;
    timer.studentId = null;
    stopCouncilTimerAlarm();
    return;
  }

  timer.durationSeconds = liveTimer.durationSeconds || council?.timerSettings?.durationSeconds || (15 * 60);
  timer.studentId = liveTimer.studentId || null;

  if (liveTimer.isRunning && liveTimer.startedAt) {
    const elapsed = Math.floor((Date.now() - liveTimer.startedAt) / 1000);
    const baseRem = (liveTimer.remainingSeconds !== undefined && liveTimer.remainingSeconds !== null)
      ? liveTimer.remainingSeconds
      : timer.durationSeconds;
    timer.remainingSeconds = Math.max(0, baseRem - elapsed);
    timer.isRunning = true;

    if (!timer.intervalId) {
      timer.intervalId = setInterval(onPresentationTimerTick, 1000);
    }
  } else {
    timer.remainingSeconds = (liveTimer.remainingSeconds !== undefined && liveTimer.remainingSeconds !== null)
      ? liveTimer.remainingSeconds
      : timer.durationSeconds;
    timer.isRunning = false;

    if (timer.intervalId) {
      clearInterval(timer.intervalId);
      timer.intervalId = null;
    }
  }
}

async function broadcastCouncilLiveTimer() {
  const { roundId, activityId, councilId } = state.activeCouncilWorkspace || {};
  if (!roundId || !activityId || !councilId) return;

  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council) return;

  writeCouncilTimerSnapshot(council);
  await persistCouncilLiveState(targetRound, activityId, councilId);
}

function writeCouncilTimerSnapshot(council) {
  const timer = state.councilTimer || {};
  council.timerSettings = {
    durationSeconds: timer.durationSeconds || 900,
    shortAddSeconds: timer.shortAddSeconds || 30,
    longAddSeconds: timer.longAddSeconds || 60,
    soundChoice: timer.soundChoice || 1
  };
  council.liveTimer = {
    durationSeconds: council.timerSettings.durationSeconds,
    remainingSeconds: timer.remainingSeconds ?? council.timerSettings.durationSeconds,
    startedAt: timer.isRunning ? Date.now() : null,
    isRunning: Boolean(timer.isRunning),
    studentId: timer.studentId || null,
    updatedAt: Date.now(),
    updatedBy: getEffectiveActor().email || 'user'
  };
}

export function initPresentationTimer(sid = null, shouldBroadcast = true) {
  stopCouncilTimerAlarm();
  state.councilTimer = state.councilTimer || {};
  if (state.councilTimer.intervalId) {
    clearInterval(state.councilTimer.intervalId);
    state.councilTimer.intervalId = null;
  }
  state.councilTimer.studentId = sid || state.activeCouncilSelectedStudentId;
  state.councilTimer.durationSeconds = state.councilTimer.durationSeconds || (15 * 60);
  state.councilTimer.remainingSeconds = state.councilTimer.durationSeconds;
  state.councilTimer.isRunning = true;
  state.councilTimer.intervalId = setInterval(onPresentationTimerTick, 1000);
  renderPresentationTimerUI();
  if (shouldBroadcast) broadcastCouncilLiveTimer();
}

function onPresentationTimerTick() {
  const timer = state.councilTimer;
  if (!timer || !timer.isRunning) return;

  if (timer.remainingSeconds > 0) {
    timer.remainingSeconds--;
  } else {
    timer.remainingSeconds = 0;
  }
  renderPresentationTimerUI();
}

let councilAlarmInterval = null;
let councilAlarmContext = null;
let councilAlarmDismissed = false;
let councilAlarmPreviewTimeout = null;
let councilAlarmPreviewing = false;

const councilAlarmPatterns = [
  [660, 880], [740, 740, 988], [523, 659, 784], [440, 392, 330],
  [880, 988, 880, 988], [523, 523], [523, 659, 784, 1047],
  [784, 587, 784, 587], [660], [880, 880, 1109, 880]
];

function unlockCouncilAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  councilAlarmContext = councilAlarmContext || new AudioContextClass();
  if (councilAlarmContext.state === 'suspended') councilAlarmContext.resume().catch(() => {});
}

function playCouncilAlarmPattern(soundChoice) {
  unlockCouncilAudio();
  if (!councilAlarmContext) return;
  const pattern = councilAlarmPatterns[Math.max(0, Math.min(9, Number(soundChoice) - 1))] || councilAlarmPatterns[0];
  const toneLength = pattern.length === 1 ? 1.15 : Math.min(0.55, 1.7 / pattern.length);
  pattern.forEach((frequency, index) => {
    const startAt = councilAlarmContext.currentTime + index * (toneLength + 0.08);
    const oscillator = councilAlarmContext.createOscillator();
    const gain = councilAlarmContext.createGain();
    oscillator.type = Number(soundChoice) === 10 ? 'square' : 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.065, startAt + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + toneLength);
    oscillator.connect(gain).connect(councilAlarmContext.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + toneLength + 0.02);
  });
}

function startCouncilTimerAlarm(soundChoice) {
  if (councilAlarmInterval || councilAlarmDismissed) return;
  playCouncilAlarmPattern(soundChoice);
  councilAlarmInterval = setInterval(() => playCouncilAlarmPattern(soundChoice), 2300);
}

window.stopCouncilTimerAlarm = function() {
  councilAlarmDismissed = true;
  councilAlarmPreviewing = false;
  if (councilAlarmInterval) clearInterval(councilAlarmInterval);
  councilAlarmInterval = null;
  if (councilAlarmPreviewTimeout) clearTimeout(councilAlarmPreviewTimeout);
  councilAlarmPreviewTimeout = null;
};

window.toggleCouncilStatusDetails = function() {
  const details = document.getElementById('cws-status-details');
  const button = document.getElementById('cws-council-status-badge');
  if (!details || !button) return;
  const open = details.classList.toggle('hidden') === false;
  button.setAttribute('aria-expanded', String(open));
};

window.toggleCouncilTimerSettings = function(forceOpen) {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) return;
  const panel = document.getElementById('cws-timer-settings');
  const trigger = document.getElementById('cws-header-timer-pill');
  if (!panel) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !shouldOpen);
  trigger?.setAttribute('aria-expanded', String(shouldOpen));
  if (shouldOpen) {
    const timer = state.councilTimer || {};
    document.getElementById('cws-timer-duration-input').value = Math.round((timer.durationSeconds || 900) / 60);
    document.getElementById('cws-timer-short-add-input').value = timer.shortAddSeconds || 30;
    document.getElementById('cws-timer-long-add-input').value = Math.round((timer.longAddSeconds || 60) / 60);
    document.getElementById('cws-timer-sound-select').value = String(timer.soundChoice || 1);
  }
};

window.saveCouncilTimerSettings = async function() {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) return;
  const duration = Number(document.getElementById('cws-timer-duration-input')?.value);
  const shortAdd = Number(document.getElementById('cws-timer-short-add-input')?.value);
  const longAdd = Number(document.getElementById('cws-timer-long-add-input')?.value);
  const sound = Number(document.getElementById('cws-timer-sound-select')?.value);
  if (!Number.isInteger(duration) || duration < 1 || duration > 180 || !Number.isInteger(shortAdd) || shortAdd < 5 || shortAdd > 300 || !Number.isInteger(longAdd) || longAdd < 1 || longAdd > 30 || !Number.isInteger(sound) || sound < 1 || sound > 10) {
    showToast('Thời gian hoặc âm báo không hợp lệ.', 'warning');
    return;
  }
  const timer = state.councilTimer || (state.councilTimer = {});
  if (timer.isRunning && duration * 60 !== timer.durationSeconds) {
    showToast('Tạm dừng và đặt lại đồng hồ trước khi đổi thời lượng trình bày.', 'warning');
    return;
  }
  timer.durationSeconds = duration * 60;
  if (!timer.isRunning) timer.remainingSeconds = timer.durationSeconds;
  timer.shortAddSeconds = shortAdd;
  timer.longAddSeconds = longAdd * 60;
  timer.soundChoice = sound;
  councilAlarmDismissed = false;
  renderPresentationTimerUI();
  await broadcastCouncilLiveTimer();
  toggleCouncilTimerSettings(false);
  showToast('Đã lưu cài đặt đồng hồ hội đồng.', 'success');
};

window.previewCouncilTimerSound = function() {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) return;
  unlockCouncilAudio();
  stopCouncilTimerAlarm();
  councilAlarmDismissed = false;
  councilAlarmPreviewing = true;
  startCouncilTimerAlarm(Number(document.getElementById('cws-timer-sound-select')?.value || 1));
  councilAlarmPreviewTimeout = setTimeout(stopCouncilTimerAlarm, 7000);
};

export function renderPresentationTimerUI() {
  const display = document.getElementById('cws-timer-display');
  const statusEl = document.getElementById('cws-timer-status');
  const toggleBtn = document.getElementById('cws-timer-toggle-btn');
  const toggleText = document.getElementById('cws-timer-toggle-text');
  const timerPill = document.getElementById('cws-header-timer-pill');
  if (!display) return;

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const isManager = Boolean(auth?.isAdmin || auth?.isSecretary || auth?.isChair || auth?.canOperate);

  state.councilTimer = state.councilTimer || {
    intervalId: null,
    durationSeconds: 15 * 60,
    remainingSeconds: 15 * 60,
    isRunning: false
  };
  const timer = state.councilTimer;
  if (timerPill) { timerPill.disabled = !isManager; timerPill.classList.toggle('cursor-pointer', isManager); timerPill.classList.toggle('cursor-default', !isManager); }
  const shortAddBtn = document.getElementById('cws-timer-short-add-btn');
  const longAddBtn = document.getElementById('cws-timer-long-add-btn');
  if (shortAddBtn) shortAddBtn.textContent = `+${timer.shortAddSeconds || 30}s`;
  if (longAddBtn) longAddBtn.textContent = `+${Math.round((timer.longAddSeconds || 60) / 60)}p`;

  const totalSec = timer.remainingSeconds != null ? timer.remainingSeconds : (15 * 60);
  const mins = Math.floor(Math.max(0, totalSec) / 60);
  const secs = Math.max(0, totalSec) % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  display.textContent = formatted;
  if (timer.isRunning && totalSec <= 0 && isManager) startCouncilTimerAlarm(timer.soundChoice || 1);
  if ((totalSec > 0 || !timer.isRunning) && !councilAlarmPreviewing) {
    if (councilAlarmInterval) stopCouncilTimerAlarm();
    if (totalSec > 0) councilAlarmDismissed = false;
  }

  // Visual cues based on remaining time
  if (totalSec <= 0) {
    display.className = 'font-mono font-black text-sm sm:text-base text-rose-400 tracking-wider animate-bounce';
    if (timerPill) {
      timerPill.className = 'flex items-center gap-1.5 bg-rose-950/80 border border-rose-500/80 px-2 sm:px-2.5 py-1 rounded-xl shadow-xs transition-colors';
    }
    if (statusEl) {
      statusEl.className = 'hidden sm:inline-block badge bg-rose-600 text-white font-black text-[9px] animate-pulse px-1 py-0.5';
      statusEl.textContent = 'HẾT GIỜ';
    }
  } else if (totalSec <= 180) {
    display.className = 'font-mono font-black text-sm sm:text-base text-rose-300 tracking-wider animate-pulse';
    if (timerPill) {
      timerPill.className = 'flex items-center gap-1.5 bg-amber-950/70 border border-amber-500/70 px-2 sm:px-2.5 py-1 rounded-xl shadow-xs transition-colors';
    }
    if (statusEl) {
      statusEl.className = 'hidden sm:inline-block badge bg-amber-500 text-slate-950 font-black text-[9px] px-1 py-0.5';
      statusEl.textContent = '<3p';
    }
  } else {
    display.className = 'font-mono font-black text-sm sm:text-base text-rose-300 tracking-wider';
    if (timerPill) {
      timerPill.className = 'flex items-center gap-1.5 bg-rose-950/70 border border-rose-600/70 px-2 sm:px-2.5 py-1 rounded-xl shadow-xs transition-colors';
    }
    if (statusEl) {
      statusEl.className = 'hidden sm:inline-block badge bg-rose-900 text-rose-100 font-bold text-[9px] px-1 py-0.5';
      statusEl.textContent = timer.isRunning ? 'Đang đếm' : 'Sẵn sàng';
    }
  }

  if (toggleText) {
    toggleText.textContent = timer.isRunning ? 'Tạm dừng' : 'Bắt đầu';
  }
  if (toggleBtn) {
    toggleBtn.className = timer.isRunning
      ? 'px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-[11px] font-bold shadow-xs transition-colors cursor-pointer'
      : 'px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold shadow-xs transition-colors cursor-pointer';
  }

  // Controls visibility: ONLY Chair / Secretary / Admin can control, members can only watch
  const controlsEl = document.getElementById('cws-timer-controls');
  if (controlsEl) {
    if (isManager) {
      controlsEl.classList.remove('hidden');
      controlsEl.classList.add('flex');
    } else {
      controlsEl.classList.add('hidden');
      controlsEl.classList.remove('flex');
    }
  }
}

window.onTimerDurationSelectChange = function(val) {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều khiển đồng hồ!', 'warning');
    return;
  }
  if (val === 'custom') {
    promptCustomPresentationTimer();
  } else {
    setPresentationTimerPreset(val);
  }
};

window.promptCustomPresentationTimer = async function() {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều khiển đồng hồ!', 'warning');
    return;
  }
  toggleCouncilTimerSettings(true);
  document.getElementById('cws-timer-duration-input')?.focus();
};

window.setCustomPresentationTimer = async function(mins) {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều khiển đồng hồ!', 'warning');
    return;
  }
  const sec = mins * 60;
  state.councilTimer = state.councilTimer || {};
  state.councilTimer.durationSeconds = sec;
  state.councilTimer.remainingSeconds = sec;
  state.councilTimer.isRunning = false;
  if (state.councilTimer.intervalId) {
    clearInterval(state.councilTimer.intervalId);
    state.councilTimer.intervalId = null;
  }
  renderPresentationTimerUI();
  await broadcastCouncilLiveTimer();
  showToast(`⏱️ Đã tùy chỉnh thời gian báo cáo thành ${mins} phút.`, 'info');
};

window.promptCustomAddTimerMinutes = async function() {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều khiển đồng hồ!', 'warning');
    return;
  }
  toggleCouncilTimerSettings(true);
  document.getElementById('cws-timer-long-add-input')?.focus();
};

window.togglePresentationTimer = async function() {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều khiển đồng hồ!', 'warning');
    return;
  }
  state.councilTimer = state.councilTimer || {
    intervalId: null,
    durationSeconds: 15 * 60,
    remainingSeconds: 15 * 60,
    isRunning: false
  };
  const timer = state.councilTimer;
  if (timer.isRunning) {
    timer.isRunning = false;
    stopCouncilTimerAlarm();
    if (timer.intervalId) {
      clearInterval(timer.intervalId);
      timer.intervalId = null;
    }
  } else {
    const sid = state.activeCouncilSelectedStudentId;
    const { roundId, activityId, councilId } = state.activeCouncilWorkspace || {};
    const round = (state.rounds || []).find(r => r.id === roundId);
    const act = (round?.activities || []).find(a => a.id === activityId);
    const selected = (act?.councilStudentAssignments || []).find(a => a.councilId === councilId && a.studentId === sid);
    if (!selected) {
      showToast('Vui lòng chọn sinh viên trước khi bấm giờ.', 'warning');
      return;
    }
    if (selected.presentationStatus !== 'presenting') {
      await startStudentPresentation(sid);
      return;
    }
    councilAlarmDismissed = false;
    timer.isRunning = true;
    if (!timer.intervalId) {
      timer.intervalId = setInterval(onPresentationTimerTick, 1000);
    }
  }
  renderPresentationTimerUI();
  await broadcastCouncilLiveTimer();
};

window.addPresentationTimerMinutes = async function(mins = 5) {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều khiển đồng hồ!', 'warning');
    return;
  }
  state.councilTimer = state.councilTimer || {
    intervalId: null,
    durationSeconds: 15 * 60,
    remainingSeconds: 15 * 60,
    isRunning: false
  };
  state.councilTimer.remainingSeconds = (state.councilTimer.remainingSeconds || 0) + mins * 60;
  renderPresentationTimerUI();
  await broadcastCouncilLiveTimer();
  showToast(`⏱️ Đã cộng thêm ${mins} phút thời gian báo cáo.`, 'info');
};

window.setPresentationTimerPreset = async function(secStr) {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều khiển đồng hồ!', 'warning');
    return;
  }
  const sec = parseInt(secStr, 10);
  if (isNaN(sec) || sec <= 0) return;
  state.councilTimer = state.councilTimer || {};
  state.councilTimer.durationSeconds = sec;
  state.councilTimer.remainingSeconds = sec;
  state.councilTimer.isRunning = false;
  if (state.councilTimer.intervalId) {
    clearInterval(state.councilTimer.intervalId);
    state.councilTimer.intervalId = null;
  }
  renderPresentationTimerUI();
  await broadcastCouncilLiveTimer();
  showToast(`Đã đổi thời gian báo cáo thành ${Math.floor(sec / 60)} phút.`, 'info');
};

window.resetPresentationTimer = async function(shouldBroadcast = true) {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều khiển đồng hồ!', 'warning');
    return;
  }
  state.councilTimer = state.councilTimer || {};
  stopCouncilTimerAlarm();
  if (state.councilTimer.intervalId) {
    clearInterval(state.councilTimer.intervalId);
    state.councilTimer.intervalId = null;
  }
  state.councilTimer.remainingSeconds = state.councilTimer.durationSeconds || (15 * 60);
  state.councilTimer.isRunning = false;
  state.councilTimer.studentId = null;
  renderPresentationTimerUI();
  if (shouldBroadcast === true) await broadcastCouncilLiveTimer();
  showToast('Đã đặt lại bộ đếm thời gian.', 'info');
};

function renderCouncilStudentList() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!targetRound || !act) return;

  const forceStoppedIds = new Set();
  [
    ...(Array.isArray(targetRound?.eligibleStudents) ? targetRound.eligibleStudents : []),
    ...(Array.isArray(targetRound?.registrations) ? targetRound.registrations : []),
    ...(Array.isArray(state.councilStudentsByRound?.[roundId]) ? state.councilStudentsByRound[roundId] : []),
    ...((state.adminReviewData?.roundId === roundId && Array.isArray(state.adminReviewData?.registrations)) ? state.adminReviewData.registrations : [])
  ].forEach(s => {
    if (s && s.forceStopped === true) {
      const k = String(s.studentId || s.mssv || s.id || '').trim().toUpperCase();
      if (k) forceStoppedIds.add(k);
    }
  });
  const isCouncilClosed = Boolean(council?.status === 'ended' || council?.status === 'finalized' || council?.status === 'completed');

  const assignments = act.councilStudentAssignments || [];
  const councilStudents = assignments
    .filter(a => a.councilId === councilId)
    .filter(a => isCouncilClosed || !forceStoppedIds.has(String(a.studentId || '').trim().toUpperCase()))
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const mobileCountBadge = document.getElementById('cws-mobile-student-count-badge');
  if (mobileCountBadge) mobileCountBadge.textContent = councilStudents.length;

  const presentingAsgn = councilStudents.find(a => a.presentationStatus === 'presenting');
  const presentingInd = document.getElementById('cws-presenting-indicator');
  if (presentingInd) {
    if (presentingAsgn) {
      presentingInd.classList.remove('hidden');
      presentingInd.textContent = `● #${presentingAsgn.order} đang trình bày`;
    } else {
      presentingInd.classList.add('hidden');
    }
  }

  const canReorder = Boolean(auth?.isSecretary || auth?.isChair || auth?.isAdmin || auth?.canOperate);
  const reorderHint = document.getElementById('cws-reorder-hint');
  if (reorderHint) reorderHint.classList.toggle('hidden', !canReorder);

  const container = document.getElementById('cws-students-list');
  if (!container) return;

  if (councilStudents.length === 0) {
    container.innerHTML = '<div class="p-6 text-center text-slate-400">Hội đồng này chưa có sinh viên nào.</div>';
    return;
  }

  const myScorerId = resolveCouncilScorerId(council, auth);
  const scoringEnabled = Boolean(act.scoringConfig?.enabled);

  container.innerHTML = councilStudents.map((asgn, index) => {
    const sid = asgn.studentId;
    const sObj = getStudentFullProfile(sid, act, council, targetRound);
    const sName = sObj?.fullName || sObj?.studentName || sObj?.name || sid;
    const sTopic = sObj?.topicTitle || sObj?.topic || '';
    const isSelected = (sid === state.activeCouncilSelectedStudentId);
    const isPresenting = (asgn.presentationStatus === 'presenting');
    const isPresented = (asgn.presentationStatus === 'presented');

    // Presentation badge
    let presBadge = '<span class="text-[10px] text-slate-400">Chờ</span>';
    if (isPresenting) {
      presBadge = '<span class="badge bg-emerald-600 text-white font-black text-[9px]">● Đang trình bày</span>';
    } else if (isPresented) {
      presBadge = '<span class="badge bg-slate-600 text-white font-bold text-[9px]">✓ Đã xong</span>';
    }

    // Scoring status badge for this member
    let scoreBadge = '';
    let scoreStatus = 'none';
    if (scoringEnabled) {
      const scoreKey = `${activityId}_${councilId}_${sid}_${myScorerId}`;
      const actorEmailLower = String(getEffectiveActor()?.email || '').toLowerCase().trim();
      const emailKey = actorEmailLower ? `${activityId}_${councilId}_${sid}_${actorEmailLower}` : null;
      let myScore = state.councilScores?.[scoreKey] || (emailKey ? state.councilScores?.[emailKey] : null) || null;
      if (!myScore && state.councilScores) {
        myScore = Object.values(state.councilScores).find(item =>
          item && item.studentId === sid && item.councilId === councilId && (
            (myScorerId && item.scorerId === myScorerId) ||
            (actorEmailLower && String(item.scorerEmail || item.decidedBy || '').toLowerCase() === actorEmailLower) ||
            (auth?.slotKey && item.slotKey === auth.slotKey)
          )
        ) || null;
      }
      const localDraft = state.councilLocalDrafts?.[sid];
      let localValue = localDraft?.value;
      if ((localValue === undefined || localValue === null || localValue === '') && localDraft?.components) {
        const compVals = Object.values(localDraft.components).map(Number).filter(v => Number.isFinite(v));
        if (compVals.length > 0) {
          localValue = compVals.reduce((a, b) => a + b, 0).toFixed(2).replace(/\.00$/, '');
        }
      }
      const scoreValue = myScore?.status === 'completed'
        ? myScore.value
        : ((localValue !== undefined && localValue !== null && localValue !== '') ? localValue : myScore?.value);
      const scoreText = scoreValue !== undefined && scoreValue !== null && scoreValue !== '' ? escapeHtml(String(scoreValue)) : '';

      if (myScore?.status === 'completed') {
        scoreStatus = 'completed';
        scoreBadge = `<span class="cws-list-score-badge text-emerald-800"><strong>Điểm ${scoreText}</strong><small>(chính thức)</small></span>`;
      } else if (scoreText) {
        scoreStatus = 'draft';
        scoreBadge = `<span class="cws-list-score-badge text-amber-800"><strong>Điểm ${scoreText}</strong><small>(nháp)</small></span>`;
      } else {
        scoreBadge = '<span class="text-[10px] text-slate-400">Chưa chấm</span>';
      }
    }

    const presentationState = isPresenting ? 'presenting' : isPresented ? 'presented' : 'waiting';
    const selectedRing = isPresenting ? 'ring-emerald-500' : isPresented ? 'ring-slate-500' : 'ring-indigo-500';

    const reorderControls = canReorder ? `
      <div class="flex items-center gap-1 shrink-0 ml-1">
        <div class="flex flex-col">
          <button type="button" onclick="event.stopPropagation(); moveCouncilStudentPresentationOrderStep('${sid}', -1)" class="p-0.5 text-[10px] text-slate-400 hover:text-indigo-600 rounded hover:bg-slate-200 transition-colors leading-none" title="Chuyển lên trên">▲</button>
          <button type="button" onclick="event.stopPropagation(); moveCouncilStudentPresentationOrderStep('${sid}', 1)" class="p-0.5 text-[10px] text-slate-400 hover:text-indigo-600 rounded hover:bg-slate-200 transition-colors leading-none" title="Chuyển xuống dưới">▼</button>
        </div>
        <span class="cws-drag-handle px-1 py-0.5 text-slate-400 hover:text-indigo-600 font-bold text-xs select-none" title="Giữ và kéo để đổi thứ tự bảo vệ">⠿</span>
      </div>
    ` : '';

    return `
      <div onclick="selectCouncilStudent('${sid}')" ${canReorder ? `draggable="true" ondragstart="handleCouncilStudentDragStart(event, '${sid}')" ondragover="handleCouncilStudentDragOver(event, '${sid}')" ondragleave="handleCouncilStudentDragLeave(event, '${sid}')" ondrop="handleCouncilStudentDrop(event, '${sid}')" ondragend="handleCouncilStudentDragEnd(event)" ontouchstart="handleCouncilTouchDragStart(event, '${sid}', 'student')"` : ''} data-student-id="${sid}" data-tone="${index % 2 === 0 ? 'odd' : 'even'}" data-presentation-state="${presentationState}" data-score-status="${scoreStatus}" class="cws-student-list-card ${canReorder ? 'cws-draggable-item' : ''} p-2.5 rounded-xl border border-slate-200 transition-all cursor-pointer hover:border-slate-400 ${isSelected ? `ring-2 ${selectedRing} shadow-xs` : ''}">
        <div class="flex items-center justify-between gap-1.5">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="font-mono font-bold text-xs shrink-0 ${isSelected ? 'text-indigo-900' : 'text-slate-600'}">#${asgn.order || '--'}</span>
            <span class="font-bold text-slate-900 text-xs truncate">${escapeHtml(sName)}</span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            ${presBadge}
            ${reorderControls}
          </div>
        </div>
        <div class="flex items-center justify-between text-[11px] text-slate-500 font-mono mt-0.5">
          <span>${escapeHtml(sid)}</span>
          ${scoreBadge}
        </div>
        ${sTopic ? `<div class="cws-list-topic mt-1 text-[11px] text-slate-600" title="${escapeHtml(sTopic)}">Đề tài: ${escapeHtml(sTopic)}</div>` : ''}
      </div>
    `;
  }).join('');
  updateCouncilSelectedStudentSurface();
}

window.filterCouncilWorkspaceStudents = function(q) {
  const query = String(q || '').toLowerCase().trim();
  const cards = document.querySelectorAll('#cws-students-list > div');
  cards.forEach(card => {
    const text = card.textContent.toLowerCase();
    card.classList.toggle('hidden', query.length > 0 && !text.includes(query));
  });
};

// 5. SELECT STUDENT & FLEXIBLE NAVIGATION (CRITICAL BUSINESS RULE)
window.switchCouncilWorkspaceMobileTab = function(tab = 'grading') {
  const colStudents = document.getElementById('cws-col-students');
  const colGrading = document.getElementById('cws-col-grading');
  const colRanking = document.getElementById('cws-col-ranking');
  const btnStudents = document.getElementById('btn-cws-tab-students');
  const btnGrading = document.getElementById('btn-cws-tab-grading');
  const btnRanking = document.getElementById('btn-cws-tab-ranking');

  if (!colStudents || !colGrading) return;

  const activeTabClass = 'flex-1 py-1.5 px-2 text-xs font-bold rounded-lg bg-white shadow-xs text-indigo-900 border border-indigo-200 flex items-center justify-center gap-1 transition-all cursor-pointer';
  const inactiveTabClass = 'flex-1 py-1.5 px-2 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1 transition-all cursor-pointer';

  if (tab === 'students') {
    colStudents.classList.remove('hidden');
    colStudents.classList.add('flex');
    colGrading.classList.add('hidden');
    colGrading.classList.remove('flex');
    if (colRanking) {
      colRanking.classList.add('hidden');
      colRanking.classList.remove('flex');
    }

    if (btnStudents) btnStudents.className = activeTabClass;
    if (btnGrading) btnGrading.className = inactiveTabClass;
    if (btnRanking) btnRanking.className = inactiveTabClass;
  } else if (tab === 'ranking') {
    colStudents.classList.add('hidden');
    colStudents.classList.remove('flex');
    colGrading.classList.add('hidden');
    colGrading.classList.remove('flex');
    if (colRanking) {
      colRanking.classList.remove('hidden');
      colRanking.classList.add('flex');
      renderCouncilMemberRankingList();
    }

    if (btnStudents) btnStudents.className = inactiveTabClass;
    if (btnGrading) btnGrading.className = inactiveTabClass;
    if (btnRanking) btnRanking.className = activeTabClass;
  } else {
    colStudents.classList.add('hidden');
    colStudents.classList.remove('flex');
    colGrading.classList.remove('hidden');
    colGrading.classList.add('flex');
    if (colRanking) {
      colRanking.classList.add('hidden');
      colRanking.classList.remove('flex');
    }

    if (btnStudents) btnStudents.className = inactiveTabClass;
    if (btnGrading) btnGrading.className = activeTabClass;
    if (btnRanking) btnRanking.className = inactiveTabClass;
  }
};

// --- DRAG & DROP AND TOUCH EVENT HANDLERS ---
let activeDraggingType = null;
let activeDraggingSid = null;

window.handleCouncilStudentDragStart = function(e, sid) {
  activeDraggingType = 'student';
  activeDraggingSid = sid;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', sid);
  }
  e.currentTarget?.classList.add('is-dragging');
};

window.handleCouncilStudentDragOver = function(e, sid) {
  if (activeDraggingType !== 'student' || activeDraggingSid === sid) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  const rect = e.currentTarget.getBoundingClientRect();
  const relY = e.clientY - rect.top;
  if (relY < rect.height / 2) {
    e.currentTarget.classList.add('drag-over-top');
    e.currentTarget.classList.remove('drag-over-bottom');
  } else {
    e.currentTarget.classList.add('drag-over-bottom');
    e.currentTarget.classList.remove('drag-over-top');
  }
};

window.handleCouncilStudentDragLeave = function(e, sid) {
  e.currentTarget?.classList.remove('drag-over-top', 'drag-over-bottom');
};

window.handleCouncilStudentDrop = async function(e, targetSid) {
  if (activeDraggingType !== 'student') return;
  e.preventDefault();
  const rect = e.currentTarget.getBoundingClientRect();
  const placeAfter = (e.clientY - rect.top) >= (rect.height / 2);
  e.currentTarget?.classList.remove('drag-over-top', 'drag-over-bottom');
  const fromSid = e.dataTransfer?.getData('text/plain') || activeDraggingSid;
  if (fromSid && fromSid !== targetSid) {
    await window.moveCouncilStudentPresentationOrder(fromSid, targetSid, placeAfter);
  }
};

window.handleCouncilStudentDragEnd = function(e) {
  activeDraggingType = null;
  activeDraggingSid = null;
  document.querySelectorAll('.cws-draggable-item').forEach(el => {
    el.classList.remove('is-dragging', 'drag-over-top', 'drag-over-bottom');
  });
};

window.handleCouncilRankingDragStart = function(e, sid) {
  activeDraggingType = 'ranking';
  activeDraggingSid = sid;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', sid);
  }
  e.currentTarget?.classList.add('is-dragging');
};

window.handleCouncilRankingDragOver = function(e, sid) {
  if (activeDraggingType !== 'ranking' || activeDraggingSid === sid) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  const rect = e.currentTarget.getBoundingClientRect();
  const relY = e.clientY - rect.top;
  if (relY < rect.height / 2) {
    e.currentTarget.classList.add('drag-over-top');
    e.currentTarget.classList.remove('drag-over-bottom');
  } else {
    e.currentTarget.classList.add('drag-over-bottom');
    e.currentTarget.classList.remove('drag-over-top');
  }
};

window.handleCouncilRankingDragLeave = function(e, sid) {
  e.currentTarget?.classList.remove('drag-over-top', 'drag-over-bottom');
};

window.handleCouncilRankingDrop = function(e, targetSid) {
  if (activeDraggingType !== 'ranking') return;
  e.preventDefault();
  const rect = e.currentTarget.getBoundingClientRect();
  const placeAfter = (e.clientY - rect.top) >= (rect.height / 2);
  e.currentTarget?.classList.remove('drag-over-top', 'drag-over-bottom');
  const fromSid = e.dataTransfer?.getData('text/plain') || activeDraggingSid;
  if (fromSid && fromSid !== targetSid) {
    window.moveCouncilMemberRankingOrder(fromSid, targetSid, placeAfter);
  }
};

window.handleCouncilRankingDragEnd = function(e) {
  activeDraggingType = null;
  activeDraggingSid = null;
  document.querySelectorAll('.cws-draggable-item').forEach(el => {
    el.classList.remove('is-dragging', 'drag-over-top', 'drag-over-bottom');
  });
};

// Touch drag-and-drop for mobile devices
let touchDragTimer = null;
let touchDragType = null;
let touchDragSid = null;

window.handleCouncilTouchDragStart = function(e, sid, type) {
  const touch = e.touches?.[0];
  if (!touch) return;
  const startX = touch.clientX;
  const startY = touch.clientY;
  const targetCard = e.currentTarget;

  touchDragTimer = setTimeout(() => {
    touchDragType = type;
    touchDragSid = sid;
    targetCard.classList.add('is-dragging');
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(35);
  }, 240);

  const onTouchMove = (moveEvt) => {
    const curTouch = moveEvt.touches?.[0];
    if (!curTouch) return;
    const diffX = Math.abs(curTouch.clientX - startX);
    const diffY = Math.abs(curTouch.clientY - startY);
    if (!touchDragType && (diffX > 10 || diffY > 10)) {
      clearTimeout(touchDragTimer);
      targetCard.removeEventListener('touchmove', onTouchMove);
      targetCard.removeEventListener('touchend', onTouchEnd);
      targetCard.removeEventListener('touchcancel', onTouchEnd);
      return;
    }
    if (touchDragType) {
      moveEvt.preventDefault();
      const elemBelow = document.elementFromPoint(curTouch.clientX, curTouch.clientY);
      const dropTarget = elemBelow?.closest?.('.cws-draggable-item');
      document.querySelectorAll('.cws-draggable-item').forEach(el => {
        if (el !== targetCard) el.classList.remove('drag-over-top', 'drag-over-bottom');
      });
      if (dropTarget && dropTarget !== targetCard) {
        const rect = dropTarget.getBoundingClientRect();
        if (curTouch.clientY < rect.top + rect.height / 2) {
          dropTarget.classList.add('drag-over-top');
        } else {
          dropTarget.classList.add('drag-over-bottom');
        }
      }
    }
  };

  const onTouchEnd = async (endEvt) => {
    clearTimeout(touchDragTimer);
    targetCard.removeEventListener('touchmove', onTouchMove);
    targetCard.removeEventListener('touchend', onTouchEnd);
    targetCard.removeEventListener('touchcancel', onTouchEnd);
    if (!touchDragType) return;

    targetCard.classList.remove('is-dragging');
    const changedTouch = endEvt.changedTouches?.[0];
    const elemBelow = changedTouch ? document.elementFromPoint(changedTouch.clientX, changedTouch.clientY) : null;
    const dropTarget = elemBelow?.closest?.('.cws-draggable-item');

    let targetSid = null;
    let placeAfter = false;
    if (dropTarget && dropTarget !== targetCard) {
      const rect = dropTarget.getBoundingClientRect();
      placeAfter = (changedTouch.clientY >= rect.top + rect.height / 2);
      if (touchDragType === 'student') {
        targetSid = dropTarget.dataset.studentId;
      } else if (touchDragType === 'ranking') {
        targetSid = dropTarget.dataset.rankingSid;
      }
    }

    document.querySelectorAll('.cws-draggable-item').forEach(el => {
      el.classList.remove('drag-over-top', 'drag-over-bottom', 'is-dragging');
    });

    const dragSid = touchDragSid;
    const currentType = touchDragType;
    touchDragType = null;
    touchDragSid = null;

    if (dragSid && targetSid && dragSid !== targetSid) {
      if (currentType === 'student') {
        await window.moveCouncilStudentPresentationOrder(dragSid, targetSid, placeAfter);
      } else if (currentType === 'ranking') {
        window.moveCouncilMemberRankingOrder(dragSid, targetSid, placeAfter);
      }
    }
  };

  targetCard.addEventListener('touchmove', onTouchMove, { passive: false });
  targetCard.addEventListener('touchend', onTouchEnd);
  targetCard.addEventListener('touchcancel', onTouchEnd);
};

// --- PRESENTATION ORDER REORDERING (CHAIR & SECRETARY) ---
window.moveCouncilStudentPresentationOrder = async function(fromSid, toSid, placeAfter = false) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair) {
    showToast('Chỉ Thư ký hoặc Chủ tịch Hội đồng mới có quyền đổi thứ tự bảo vệ!', 'warning');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act) return;

  const forceStoppedIds = new Set();
  [
    ...(Array.isArray(targetRound?.eligibleStudents) ? targetRound.eligibleStudents : []),
    ...(Array.isArray(targetRound?.registrations) ? targetRound.registrations : []),
    ...(Array.isArray(state.councilStudentsByRound?.[roundId]) ? state.councilStudentsByRound[roundId] : []),
    ...((state.adminReviewData?.roundId === roundId && Array.isArray(state.adminReviewData?.registrations)) ? state.adminReviewData.registrations : [])
  ].forEach(s => {
    if (s && s.forceStopped === true) {
      const k = String(s.studentId || s.mssv || s.id || '').trim().toUpperCase();
      if (k) forceStoppedIds.add(k);
    }
  });
  const isCouncilClosed = Boolean(council?.status === 'ended' || council?.status === 'finalized' || council?.status === 'completed');

  const assignments = act.councilStudentAssignments || [];
  const councilStudents = assignments
    .filter(a => a.councilId === councilId)
    .filter(a => isCouncilClosed || !forceStoppedIds.has(String(a.studentId || '').trim().toUpperCase()))
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const fromIndex = councilStudents.findIndex(a => a.studentId === fromSid);
  const toIndex = councilStudents.findIndex(a => a.studentId === toSid);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;

  const [movedItem] = councilStudents.splice(fromIndex, 1);
  const targetInsertIndex = placeAfter ? (toIndex > fromIndex ? toIndex : toIndex + 1) : (toIndex > fromIndex ? toIndex - 1 : toIndex);
  councilStudents.splice(Math.max(0, Math.min(targetInsertIndex, councilStudents.length)), 0, movedItem);

  councilStudents.forEach((asgn, idx) => {
    asgn.order = idx + 1;
  });

  const orderedSids = councilStudents.map(a => a.studentId);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`cws_presentation_order_${roundId}_${activityId}_${councilId}`, JSON.stringify(orderedSids));
    }
  } catch (_) {}

  await persistCouncilLiveState(targetRound, activityId, councilId);

  if (auth?.isAdmin || state.isAdmin) {
    if (typeof persistActivityCouncilChanges === 'function') {
      await persistActivityCouncilChanges(targetRound);
    }
  }

  renderCouncilStudentList();
  renderCouncilSelectedStudentDetails();
  renderSecretaryControls();

  const movedProfile = getStudentFullProfile(fromSid, act, (act.councils || []).find(c => c.id === councilId), targetRound);
  const name = movedProfile?.fullName || fromSid;
  showToast(`Đã chuyển sinh viên ${name} sang vị trí #${movedItem.order}.`, 'success');
};

window.moveCouncilStudentPresentationOrderStep = async function(sid, delta) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair) {
    showToast('Chỉ Thư ký hoặc Chủ tịch Hội đồng mới có quyền đổi thứ tự bảo vệ!', 'warning');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act) return;

  const forceStoppedIds = new Set();
  [
    ...(Array.isArray(targetRound?.eligibleStudents) ? targetRound.eligibleStudents : []),
    ...(Array.isArray(targetRound?.registrations) ? targetRound.registrations : []),
    ...(Array.isArray(state.councilStudentsByRound?.[roundId]) ? state.councilStudentsByRound[roundId] : []),
    ...((state.adminReviewData?.roundId === roundId && Array.isArray(state.adminReviewData?.registrations)) ? state.adminReviewData.registrations : [])
  ].forEach(s => {
    if (s && s.forceStopped === true) {
      const k = String(s.studentId || s.mssv || s.id || '').trim().toUpperCase();
      if (k) forceStoppedIds.add(k);
    }
  });
  const isCouncilClosed = Boolean(council?.status === 'ended' || council?.status === 'finalized' || council?.status === 'completed');

  const assignments = act.councilStudentAssignments || [];
  const councilStudents = assignments
    .filter(a => a.councilId === councilId)
    .filter(a => isCouncilClosed || !forceStoppedIds.has(String(a.studentId || '').trim().toUpperCase()))
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const curIdx = councilStudents.findIndex(a => a.studentId === sid);
  if (curIdx === -1) return;
  const newIdx = curIdx + delta;
  if (newIdx < 0 || newIdx >= councilStudents.length) return;

  const targetSid = councilStudents[newIdx].studentId;
  await window.moveCouncilStudentPresentationOrder(sid, targetSid, delta > 0);
};

// --- PERSONAL MEMBER RANKING CARD (THẺ XẾP HẠNG CHO TỪNG THÀNH VIÊN) ---
function getCouncilMemberRankingKey(roundId, activityId, councilId, myScorerId) {
  return `cws_ranking_${roundId}_${activityId}_${councilId}_${myScorerId}`;
}

window.renderCouncilMemberRankingList = function() {
  const container = document.getElementById('cws-ranking-list');
  if (!container) return;
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!targetRound || !act || !council) return;

  const forceStoppedIds = new Set();
  [
    ...(Array.isArray(targetRound?.eligibleStudents) ? targetRound.eligibleStudents : []),
    ...(Array.isArray(targetRound?.registrations) ? targetRound.registrations : []),
    ...(Array.isArray(state.councilStudentsByRound?.[roundId]) ? state.councilStudentsByRound[roundId] : []),
    ...((state.adminReviewData?.roundId === roundId && Array.isArray(state.adminReviewData?.registrations)) ? state.adminReviewData.registrations : [])
  ].forEach(s => {
    if (s && s.forceStopped === true) {
      const k = String(s.studentId || s.mssv || s.id || '').trim().toUpperCase();
      if (k) forceStoppedIds.add(k);
    }
  });
  const isCouncilClosed = Boolean(council?.status === 'ended' || council?.status === 'finalized' || council?.status === 'completed');

  const assignments = act.councilStudentAssignments || [];
  const councilStudents = assignments
    .filter(a => a.councilId === councilId)
    .filter(a => isCouncilClosed || !forceStoppedIds.has(String(a.studentId || '').trim().toUpperCase()))
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  if (councilStudents.length === 0) {
    container.innerHTML = '<div class="p-6 text-center text-slate-400">Chưa có sinh viên nào trong hội đồng.</div>';
    return;
  }

  const myScorerId = resolveCouncilScorerId(council, auth);
  const storageKey = getCouncilMemberRankingKey(roundId, activityId, councilId, myScorerId);

  let rankingSids = [];
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) rankingSids = JSON.parse(saved);
  } catch (_) {}

  const allSids = councilStudents.map(a => a.studentId);
  const validSavedSids = rankingSids.filter(sid => allSids.includes(sid));
  const missingSids = allSids.filter(sid => !validSavedSids.includes(sid));

  let finalSids = [...validSavedSids, ...missingSids];
  if (finalSids.length === 0) {
    finalSids = allSids;
  }

  container.innerHTML = finalSids.map((sid, index) => {
    const rank = index + 1;
    const asgn = councilStudents.find(a => a.studentId === sid) || { studentId: sid };
    const sObj = getStudentFullProfile(sid, act, council, targetRound);
    const sName = sObj?.fullName || sObj?.studentName || sObj?.name || sid;
    const sTopic = sObj?.topicTitle || sObj?.topic || '';
    const isSelected = (sid === state.activeCouncilSelectedStudentId);

    // Score badge
    const scoreKey = `${activityId}_${councilId}_${sid}_${myScorerId}`;
    const myScore = state.councilScores?.[scoreKey];
    const localValue = state.councilLocalDrafts?.[sid]?.value;
    const scoreValue = myScore?.status === 'completed'
      ? myScore.value
      : (localValue !== undefined ? localValue : myScore?.value);
    const scoreText = scoreValue !== undefined && scoreValue !== null && scoreValue !== '' ? escapeHtml(String(scoreValue)) : '';

    let scoreBadge = '<span class="text-[10px] text-slate-400">Chưa chấm</span>';
    if (myScore?.status === 'completed') {
      scoreBadge = `<span class="badge bg-emerald-100 text-emerald-800 font-extrabold text-[11px] px-2 py-0.5 rounded-md border border-emerald-300">Điểm ${scoreText} ✓</span>`;
    } else if (scoreText) {
      scoreBadge = `<span class="badge bg-amber-100 text-amber-800 font-bold text-[11px] px-2 py-0.5 rounded-md border border-amber-300">Điểm ${scoreText} (nháp)</span>`;
    }

    // TOP 3 PROMINENCE
    let cardClass = 'cws-ranking-card-standard rounded-xl p-2.5';
    let rankBadge = `<span class="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-black text-xs">#${rank}</span>`;
    if (rank === 1) {
      cardClass = 'cws-ranking-card-top1 rounded-2xl p-3 shadow-md ring-1 ring-amber-300';
      rankBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-white font-black text-xs shadow-xs"><span class="text-sm">🥇</span> <span>HẠNG 1</span></span>`;
    } else if (rank === 2) {
      cardClass = 'cws-ranking-card-top2 rounded-2xl p-3 shadow-sm ring-1 ring-slate-200';
      rankBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gradient-to-r from-slate-500 to-slate-600 text-white font-black text-xs shadow-xs"><span class="text-sm">🥈</span> <span>HẠNG 2</span></span>`;
    } else if (rank === 3) {
      cardClass = 'cws-ranking-card-top3 rounded-2xl p-3 shadow-sm ring-1 ring-amber-600/20';
      rankBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-700 to-amber-600 text-white font-black text-xs shadow-xs"><span class="text-sm">🥉</span> <span>HẠNG 3</span></span>`;
    }

    return `
      <div onclick="handleSelectStudentFromRanking('${sid}')" draggable="true" ondragstart="handleCouncilRankingDragStart(event, '${sid}')" ondragover="handleCouncilRankingDragOver(event, '${sid}')" ondragleave="handleCouncilRankingDragLeave(event, '${sid}')" ondrop="handleCouncilRankingDrop(event, '${sid}')" ondragend="handleCouncilRankingDragEnd(event)" ontouchstart="handleCouncilTouchDragStart(event, '${sid}', 'ranking')" data-ranking-sid="${sid}" class="cws-draggable-item ${cardClass} cursor-pointer transition-all ${isSelected ? 'ring-2 ring-indigo-500 shadow-md' : ''}">
        <div class="flex items-center justify-between gap-1.5">
          <div class="flex items-center gap-2 min-w-0">
            ${rankBadge}
            <span class="font-extrabold text-slate-900 text-xs sm:text-sm truncate">${escapeHtml(sName)}</span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <div class="flex flex-col">
              <button type="button" onclick="event.stopPropagation(); moveCouncilMemberRankingStep('${sid}', -1)" class="p-0.5 text-[10px] text-slate-400 hover:text-indigo-600 rounded hover:bg-slate-200 transition-colors leading-none" title="Tăng hạng (lên trên)">▲</button>
              <button type="button" onclick="event.stopPropagation(); moveCouncilMemberRankingStep('${sid}', 1)" class="p-0.5 text-[10px] text-slate-400 hover:text-indigo-600 rounded hover:bg-slate-200 transition-colors leading-none" title="Giảm hạng (xuống dưới)">▼</button>
            </div>
            <span class="cws-drag-handle px-1 py-0.5 text-slate-400 hover:text-indigo-600 font-bold text-xs select-none" title="Giữ và kéo để xếp hạng theo ý thích">⠿</span>
          </div>
        </div>
        <div class="flex items-center justify-between text-[11px] text-slate-500 font-mono mt-1.5 pl-0.5">
          <span>MSSV: ${escapeHtml(sid)} (Số #${asgn.order || '--'})</span>
          ${scoreBadge}
        </div>
        ${sTopic ? `<div class="cws-list-topic mt-1 text-[11px] text-slate-600 pl-0.5" title="${escapeHtml(sTopic)}">Đề tài: ${escapeHtml(sTopic)}</div>` : ''}
      </div>
    `;
  }).join('');
};

window.handleSelectStudentFromRanking = function(sid) {
  selectCouncilStudent(sid);
  if (window.innerWidth < 768) {
    switchCouncilWorkspaceMobileTab('grading');
  }
};

window.sortCouncilMemberRankingByScore = function() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act || !council) return;

  const myScorerId = resolveCouncilScorerId(council, auth);
  const assignments = (act.councilStudentAssignments || []).filter(a => a.councilId === councilId);

  const scoredStudents = assignments.map(a => {
    const sid = a.studentId;
    const scoreKey = `${activityId}_${councilId}_${sid}_${myScorerId}`;
    const myScore = state.councilScores?.[scoreKey];
    const localValue = state.councilLocalDrafts?.[sid]?.value;
    const val = myScore?.status === 'completed' ? myScore.value : (localValue !== undefined ? localValue : myScore?.value);
    const resolvedNum = (typeof resolveScoreNumericValue === 'function') ? resolveScoreNumericValue({ value: val }, act) : null;
    const num = (typeof resolvedNum === 'number' && !isNaN(resolvedNum)) ? resolvedNum : parseFloat(val);
    return {
      studentId: sid,
      score: isNaN(num) ? -1 : num,
      order: a.order || 0
    };
  });

  scoredStudents.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.order - b.order;
  });

  const sortedSids = scoredStudents.map(a => a.studentId);
  const storageKey = getCouncilMemberRankingKey(roundId, activityId, councilId, myScorerId);
  try {
    localStorage.setItem(storageKey, JSON.stringify(sortedSids));
  } catch (_) {}

  renderCouncilMemberRankingList();
  showToast('Đã sắp xếp bảng xếp hạng theo điểm số bạn đã chấm.', 'info');
};

window.resetCouncilMemberRankingToPresentationOrder = function() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act || !council) return;

  const myScorerId = resolveCouncilScorerId(council, auth);
  const assignments = (act.councilStudentAssignments || [])
    .filter(a => a.councilId === councilId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const sortedSids = assignments.map(a => a.studentId);
  const storageKey = getCouncilMemberRankingKey(roundId, activityId, councilId, myScorerId);
  try {
    localStorage.setItem(storageKey, JSON.stringify(sortedSids));
  } catch (_) {}

  renderCouncilMemberRankingList();
  showToast('Đã đặt lại bảng xếp hạng theo thứ tự báo cáo gốc.', 'info');
};

window.moveCouncilMemberRankingOrder = function(fromSid, toSid, placeAfter = false) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act || !council) return;

  const myScorerId = resolveCouncilScorerId(council, auth);
  const storageKey = getCouncilMemberRankingKey(roundId, activityId, councilId, myScorerId);

  const assignments = (act.councilStudentAssignments || []).filter(a => a.councilId === councilId);
  const allSids = assignments.map(a => a.studentId);

  let rankingSids = [];
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) rankingSids = JSON.parse(saved);
  } catch (_) {}

  let finalSids = rankingSids.filter(sid => allSids.includes(sid));
  allSids.forEach(sid => { if (!finalSids.includes(sid)) finalSids.push(sid); });

  const fromIndex = finalSids.indexOf(fromSid);
  const toIndex = finalSids.indexOf(toSid);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;

  const [moved] = finalSids.splice(fromIndex, 1);
  const targetInsert = placeAfter ? (toIndex > fromIndex ? toIndex : toIndex + 1) : (toIndex > fromIndex ? toIndex - 1 : toIndex);
  finalSids.splice(Math.max(0, Math.min(targetInsert, finalSids.length)), 0, moved);

  try {
    localStorage.setItem(storageKey, JSON.stringify(finalSids));
  } catch (_) {}

  renderCouncilMemberRankingList();
  const sObj = getStudentFullProfile(fromSid, act, council, targetRound);
  const rank = finalSids.indexOf(fromSid) + 1;
  showToast(`Đã xếp sinh viên ${sObj?.fullName || fromSid} vào Hạng #${rank}.`, 'success');
};

window.moveCouncilMemberRankingStep = function(sid, delta) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act || !council) return;

  const myScorerId = resolveCouncilScorerId(council, auth);
  const storageKey = getCouncilMemberRankingKey(roundId, activityId, councilId, myScorerId);
  const assignments = (act.councilStudentAssignments || []).filter(a => a.councilId === councilId);
  const allSids = assignments.map(a => a.studentId);

  let finalSids = [];
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) finalSids = JSON.parse(saved).filter(s => allSids.includes(s));
  } catch (_) {}
  allSids.forEach(s => { if (!finalSids.includes(s)) finalSids.push(s); });

  const curIdx = finalSids.indexOf(sid);
  if (curIdx === -1) return;
  const newIdx = curIdx + delta;
  if (newIdx < 0 || newIdx >= finalSids.length) return;

  const targetSid = finalSids[newIdx];
  window.moveCouncilMemberRankingOrder(sid, targetSid, delta > 0);
};

let councilStudentTransitioning = false;

window.navigateCouncilPrevStudent = function() {
  const { roundId, activityId, councilId } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const assignments = (act?.councilStudentAssignments || [])
    .filter(a => a.councilId === councilId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  if (assignments.length === 0) return;

  const currentSid = state.activeCouncilSelectedStudentId;
  const currentIndex = assignments.findIndex(a => a.studentId === currentSid);
  const prevIndex = (currentIndex > 0) ? currentIndex - 1 : assignments.length - 1;
  const prevSid = assignments[prevIndex]?.studentId;
  if (prevSid) {
    selectCouncilStudent(prevSid, true, 'prev');
  }
};

window.navigateCouncilNextStudent = function() {
  const { roundId, activityId, councilId } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const assignments = (act?.councilStudentAssignments || [])
    .filter(a => a.councilId === councilId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  if (assignments.length === 0) return;

  const currentSid = state.activeCouncilSelectedStudentId;
  const currentIndex = assignments.findIndex(a => a.studentId === currentSid);
  const nextIndex = (currentIndex >= 0 && currentIndex < assignments.length - 1) ? currentIndex + 1 : 0;
  const nextSid = assignments[nextIndex]?.studentId;
  if (nextSid) {
    selectCouncilStudent(nextSid, true, 'next');
  }
};

window.selectCouncilStudent = function(studentId, forceMobileGradingTab = false, flipDirection = null) {
  if (councilStudentTransitioning) return;
  // PRESERVE UNSAVED INPUTS from current student (including rubric components)
  const oldSid = state.activeCouncilSelectedStudentId;
  if (oldSid && oldSid !== studentId) {
    const valInput = document.getElementById('cws-score-input-numeric');
    const letInput = document.getElementById('cws-score-input-letter');
    const commentInput = document.getElementById('cws-score-comment');
    const rubricInputs = document.querySelectorAll('input[data-crit-key]');

    let components = null;
    if (rubricInputs.length > 0) {
      components = {};
      rubricInputs.forEach(inp => {
        const k = inp.dataset.critKey;
        const v = inp.value;
        if (v !== '' && !isNaN(Number(v))) {
          components[k] = Number(v);
        }
      });
    }

    const currentVal = valInput ? valInput.value : (letInput ? letInput.value : state.councilLocalDrafts?.[oldSid]?.value);
    const currentComm = commentInput ? commentInput.value : (state.councilLocalDrafts?.[oldSid]?.comment || '');

    const { activityId, councilId } = state.activeCouncilWorkspace || {};
    const round = (state.rounds || []).find(r => r.id === state.activeCouncilWorkspace?.roundId);
    const activity = (round?.activities || []).find(a => a.id === activityId);
    const council = (activity?.councils || []).find(c => c.id === councilId);
    const scorerId = council ? resolveCouncilScorerId(council, state.activeCouncilWorkspace?.auth) : '';
    const savedScore = state.councilScores?.[`${activityId}_${councilId}_${oldSid}_${scorerId}`];
    if (savedScore?.status === 'completed') {
      delete state.councilLocalDrafts?.[oldSid];
    } else {
      state.councilLocalDrafts = state.councilLocalDrafts || {};
      state.councilLocalDrafts[oldSid] = {
        value: currentVal !== undefined ? currentVal : '',
        comment: currentComm,
        components: components || state.councilLocalDrafts?.[oldSid]?.components
      };
    }
  }

  const showGrading = () => {
    if (window.innerWidth < 768 || forceMobileGradingTab) {
      switchCouncilWorkspaceMobileTab('grading');
    }
  };
  const applySelection = () => {
    // Never change the student currently presenting to the council.
    state.activeCouncilSelectedStudentId = studentId;
    renderCouncilStudentList();
    renderCouncilSelectedStudentDetails();
    showGrading();
  };

  const card = document.getElementById('cws-student-score-card');
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!flipDirection || oldSid === studentId || !card?.animate || reduceMotion) {
    applySelection();
    return;
  }

  // Two phases keep the old student's sheet visible on the way out; then the
  // entire new sheet (identity, topic and score form) rises into place together.
  councilStudentTransitioning = true;
  showGrading();
  const sign = flipDirection === 'next' ? -1 : 1;
  const exit = card.animate([
    { transform: 'perspective(1100px) translateX(0) rotateY(0) scale(1)', opacity: 1, filter: 'drop-shadow(0 2px 4px rgba(15,23,42,.08))' },
    { transform: `perspective(1100px) translateX(${sign * 38}px) rotateY(${sign * 10}deg) scale(.97)`, opacity: .15, filter: 'drop-shadow(0 18px 18px rgba(15,23,42,.18))' }
  ], { duration: 170, easing: 'ease-in', fill: 'forwards' });
  exit.finished.then(() => {
    exit.cancel();
    applySelection();
    document.getElementById('cws-col-grading')?.scrollTo({ top: 0, behavior: 'smooth' });
    const enter = card.animate([
      { transform: `perspective(1100px) translateX(${-sign * 38}px) rotateY(${-sign * 10}deg) scale(.97)`, opacity: .15, filter: 'drop-shadow(0 18px 18px rgba(15,23,42,.18))' },
      { transform: 'perspective(1100px) translateX(0) rotateY(0) scale(1)', opacity: 1, filter: 'drop-shadow(0 2px 4px rgba(15,23,42,.08))' }
    ], { duration: 290, easing: 'cubic-bezier(.18,.8,.25,1)', fill: 'forwards' });
    return enter.finished.finally(() => enter.cancel());
  }).catch(() => {
    exit.cancel();
    if (state.activeCouncilSelectedStudentId !== studentId) applySelection();
  }).finally(() => { councilStudentTransitioning = false; });
};

window.addCouncilTimerQuickTime = async function(kind) {
  const auth = state.activeCouncilWorkspace?.auth;
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair) return;
  const timer = state.councilTimer || (state.councilTimer = {});
  const seconds = kind === 'short' ? (timer.shortAddSeconds || 30) : (timer.longAddSeconds || 60);
  timer.remainingSeconds = Math.max(0, timer.remainingSeconds || 0) + seconds;
  councilAlarmDismissed = false;
  stopCouncilTimerAlarm();
  councilAlarmDismissed = false;
  renderPresentationTimerUI();
  await broadcastCouncilLiveTimer();
};

function closeCouncilMemberMenu() {
  const menu = document.getElementById('cws-member-menu');
  const trigger = document.getElementById('cws-member-menu-trigger');
  menu?.classList.add('hidden');
  trigger?.setAttribute('aria-expanded', 'false');
}

window.toggleCouncilMemberMenu = function() {
  const menu = document.getElementById('cws-member-menu');
  const trigger = document.getElementById('cws-member-menu-trigger');
  if (!menu || !trigger) return;
  const willOpen = menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !willOpen);
  trigger.setAttribute('aria-expanded', String(willOpen));
};

document.addEventListener('click', (event) => {
  if (!event.target.closest('.cws-member-menu-anchor')) closeCouncilMemberMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeCouncilMemberMenu();
});

window.goToCurrentPresentingStudent = function() {
  const { roundId, activityId, councilId } = state.activeCouncilWorkspace;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const assignments = act?.councilStudentAssignments || [];
  const pres = assignments.find(a => a.councilId === councilId && a.presentationStatus === 'presenting');
  if (pres) {
    selectCouncilStudent(pres.studentId, true);
  } else {
    showToast('Hội đồng hiện chưa có sinh viên nào đang trình bày.', 'info');
  }
};

// 6. RENDER SELECTED STUDENT DETAILS & SCORING
function getCouncilPresentationBadge(status) {
  if (status === 'presenting') return { text: '● ĐANG TRÌNH BÀY', className: 'badge bg-emerald-600 text-white font-black text-xs' };
  if (status === 'presented') return { text: '✓ Đã trình bày', className: 'badge bg-slate-600 text-white font-bold text-xs' };
  return { text: 'Chờ trình bày', className: 'badge bg-slate-100 text-slate-600 font-bold text-xs' };
}

function updateCouncilSelectedStudentSurface() {
  const card = document.getElementById('cws-student-score-card');
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const round = (state.rounds || []).find(r => r.id === roundId);
  const act = (round?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  const students = (act?.councilStudentAssignments || [])
    .filter(a => a.councilId === councilId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const index = students.findIndex(a => a.studentId === state.activeCouncilSelectedStudentId);
  const status = students[index]?.presentationStatus || 'waiting';
  if (card) {
    const scorerId = council ? resolveCouncilScorerId(council, auth) : '';
    const scoreKey = `${activityId}_${councilId}_${state.activeCouncilSelectedStudentId}_${scorerId}`;
    const score = act?.scoringConfig?.enabled ? state.councilScores?.[scoreKey] : null;
    card.dataset.tone = index % 2 === 1 ? 'even' : 'odd';
    card.dataset.presentationState = status;
    card.dataset.scoreStatus = score?.status === 'completed' ? 'completed' : 'none';
  }
  const badge = document.getElementById('cws-student-presentation-badge');
  if (badge) {
    const presentation = getCouncilPresentationBadge(status);
    badge.className = presentation.className;
    badge.textContent = presentation.text;
  }
}

function renderCouncilSelectedStudentDetails() {
  const sid = state.activeCouncilSelectedStudentId;
  const card = document.getElementById('cws-selected-student-card');
  if (!card) return;

  if (!sid) {
    card.innerHTML = '<div class="p-8 text-center text-slate-400">Vui lòng chọn một sinh viên trong danh sách để xem thông tin và chấm điểm.</div>';
    document.getElementById('cws-secretary-actions')?.classList.add('hidden');
    document.getElementById('cws-scoring-section')?.classList.add('hidden');
    document.getElementById('cws-scorers-progress-section')?.classList.add('hidden');
    document.getElementById('cws-admin-monitor-section')?.classList.add('hidden');
    return;
  }

  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  const sObj = getStudentFullProfile(sid, act, council, targetRound);
  const asgn = (act?.councilStudentAssignments || []).find(a => a.councilId === councilId && a.studentId === sid);

  const sName = sObj?.fullName || sObj?.studentName || sObj?.name || sid;
  const sTopic = sObj?.topicTitle || sObj?.topic || '--';
  const hideSupervisor = Boolean(act?.hideSupervisorInCouncil || council?.hideSupervisorInCouncil);

  // Update mobile active student header indicators
  const mobileNameEl = document.getElementById('cws-mobile-active-name');
  if (mobileNameEl) mobileNameEl.textContent = sName;

  const councilStudents = (act?.councilStudentAssignments || [])
    .filter(a => a.councilId === councilId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const sIndex = councilStudents.findIndex(a => a.studentId === sid);
  const mobileIndicatorEl = document.getElementById('cws-mobile-student-indicator');
  if (mobileIndicatorEl) {
    mobileIndicatorEl.textContent = `SV ${sIndex >= 0 ? sIndex + 1 : '--'} / ${councilStudents.length}`;
  }

  // Format Official Supervisors
  const supervisorsHtml = hideSupervisor
    ? '<span class="text-slate-400 italic text-xs font-normal">Đã ẩn thông tin theo cài đặt Hội đồng</span>'
    : formatStudentSupervisorsForDisplay(sObj);

  // Presenting status badge
  const presentationBadge = getCouncilPresentationBadge(asgn?.presentationStatus);
  const statusBadgeHtml = `<span id="cws-student-presentation-badge" class="${presentationBadge.className}">${presentationBadge.text}</span>`;

  card.innerHTML = `
    <div class="flex items-start justify-between gap-3 flex-wrap">
      <div>
        <div class="flex items-center gap-2 flex-wrap">
          <span class="font-mono font-black text-xs px-2 py-0.5 bg-white border border-slate-300 rounded-lg">#${asgn?.order || '--'}</span>
          <h2 class="font-black text-base sm:text-lg text-slate-900">${sName}</h2>
          <span class="font-mono text-[11px] text-slate-500 font-bold">MSSV: ${sid}</span>
          ${statusBadgeHtml}
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 ${hideSupervisor ? '' : 'md:grid-cols-2'} gap-3 pt-2 border-t border-slate-200 text-xs">
      <div>
        <span class="text-[11px] font-bold text-slate-400 block mb-0.5">TÊN ĐỀ TÀI:</span>
        <p class="font-semibold text-slate-800 leading-snug">${sTopic}</p>
      </div>
      ${!hideSupervisor ? `
      <div>
        <span class="text-[11px] font-bold text-slate-400 block mb-0.5">GIẢNG VIÊN HƯỚNG DẪN:</span>
        <div class="font-semibold text-slate-800">${supervisorsHtml}</div>
      </div>
      ` : ''}
    </div>

    <div class="md:hidden pt-1.5 flex items-center justify-between text-[10px] text-slate-400 font-medium border-t border-slate-200/70 select-none">
      <span>👈 Vuốt phải: SV trước</span>
      <span>Vuốt trái: SV tiếp theo 👉</span>
    </div>

    ${asgn?.presentationStatus === 'presented' ? (() => {
      const prelim = getPreliminarySummary(sid, roundId);
      if (prelim && prelim.average !== null) {
        return `
          <div class="p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs mt-2">
            <div class="flex items-center gap-2">
              <span class="text-base">🎯</span>
              <div>
                <span class="font-bold text-amber-950">Điểm Sơ khảo TB:</span>
                <span class="font-black font-mono text-sm text-amber-900 ml-1.5">${prelim.average.toFixed(2)}</span>
                <span class="text-[10px] text-amber-700 ml-1 font-semibold">(${prelim.count} lượt chấm hợp lệ)</span>
              </div>
            </div>
            <span class="text-[10px] text-slate-400 italic">Hiển thị sau khi hoàn tất trình bày</span>
          </div>
        `;
      }
      return '';
    })() : ''}
  `;
  updateCouncilSelectedStudentSurface();

  // Update presenting banner
  renderPresentingBanner();

  // Update presentation timer UI
  renderPresentationTimerUI();

  // Render Secretary Actions
  renderSecretaryControls();

  // Render Scoring Section
  renderScoringSection();

  // Render Progress
  renderScorersProgress();

  // Render Admin Monitor
  renderAdminMonitor();

  // Initialize Touch Swipe Listeners for smooth mobile swipe navigation
  if (typeof initCouncilTouchSwipeListeners === 'function') {
    initCouncilTouchSwipeListeners();
  }
}

export function initCouncilTouchSwipeListeners() {
  const targetCard = document.getElementById('cws-student-score-card');
  if (!targetCard || targetCard._swipeListenersAttached) return;
  targetCard._swipeListenersAttached = true;

  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;

  targetCard.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches.length === 1) {
      if (e.target.closest('input, textarea, select, label')) {
        touchStartX = null;
        return;
      }
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchStartTime = Date.now();
    }
  }, { passive: true });

  targetCard.addEventListener('touchend', (e) => {
    if (touchStartX !== null && e.changedTouches && e.changedTouches.length === 1) {
      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;
      const deltaX = touchEndX - touchStartX;
      const deltaY = touchEndY - touchStartY;
      const elapsed = Date.now() - touchStartTime;

      // Threshold: at least 45px horizontal movement, mostly horizontal, within 700ms
      if (Math.abs(deltaX) >= 45 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2 && elapsed < 700) {
        // A horizontal gesture that starts on a grade button is navigation,
        // not a tap that should change the score.
        if (e.target.closest('button')) e.preventDefault();
        if (deltaX < 0) {
          // Swiped left -> Next student
          if (typeof window.navigateCouncilNextStudent === 'function') {
            window.navigateCouncilNextStudent();
          }
        } else {
          // Swiped right -> Previous student
          if (typeof window.navigateCouncilPrevStudent === 'function') {
            window.navigateCouncilPrevStudent();
          }
        }
      }
    }
  }, { passive: false });
}

function formatStudentSupervisorsForDisplay(reg, hideSupervisor = false) {
  if (hideSupervisor) return '<span class="text-slate-400 italic text-xs font-normal">Đã ẩn thông tin theo cài đặt Hội đồng</span>';
  if (!reg) return 'GVHD: Chưa phân công';
  const officials = getOfficialSupervisors(reg);
  if (!officials || officials.length === 0) {
    const legacy = reg.acceptedSupervisorName || reg.supervisorName || reg.finalSupervisorName;
    return legacy ? `GVHD: ${legacy}` : 'GVHD: Chưa phân công';
  }
  if (officials.length === 1) {
    return `GVHD: ${officials[0].supervisorName || 'Giảng viên'}`;
  }
  return officials.map(s => {
    const role = (s.role === 'primary') ? 'GVHD chính' : 'GVHD 2';
    return `<div>${s.supervisorName || 'Giảng viên'} <span class="text-indigo-600 font-mono text-[10px]">(${role})</span></div>`;
  }).join('');
}

// 7. BANNER: CURRENT PRESENTING STUDENT
function renderPresentingBanner() {
  const { roundId, activityId, councilId } = state.activeCouncilWorkspace;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const assignments = act?.councilStudentAssignments || [];

  const pres = assignments.find(a => a.councilId === councilId && a.presentationStatus === 'presenting');
  const banner = document.getElementById('cws-presenting-banner');
  const bannerText = document.getElementById('cws-presenting-banner-text');
  if (!banner) return;

  const currentSid = state.activeCouncilSelectedStudentId;

  if (pres && pres.studentId !== currentSid) {
    const council = (act?.councils || []).find(c => c.id === councilId);
    const sObj = getStudentFullProfile(pres.studentId, act, council, targetRound);
    const sName = sObj?.fullName || sObj?.studentName || sObj?.name || pres.studentId;
    if (bannerText) bannerText.textContent = `#${pres.order || ''} ${sName} (${pres.studentId})`;
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

// 8. SECRETARY PRESENTATION CONTROLS
function renderSecretaryControls() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace;
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const container = document.getElementById('cws-secretary-actions');
  const btnWrap = document.getElementById('cws-secretary-buttons');
  if (!container || !btnWrap) return;

  // Only the chair, secretary roles, or assigned operators see the persistent presentation toolbar.
  if (auth?.role === 'admin' || (!auth?.isSecretary && !auth?.isChair && !auth?.canOperate)) {
    container.classList.add('hidden');
    return;
  }

  const sid = state.activeCouncilSelectedStudentId;
  const studentSelect = document.getElementById('cws-presentation-student-select');
  if (studentSelect) {
    const assignments = (act?.councilStudentAssignments || [])
      .filter(a => a.councilId === councilId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    studentSelect.replaceChildren(...assignments.map(a => {
      const option = document.createElement('option');
      option.value = a.studentId;
      const profile = getStudentFullProfile(a.studentId, act, null, targetRound);
      option.textContent = `#${a.order || '?'} · ${profile?.fullName || profile?.studentName || profile?.name || a.studentId}`;
      return option;
    }));
    studentSelect.value = sid || '';
  }
  unlockCouncilAudio();
  const asgn = (act?.councilStudentAssignments || []).find(a => a.councilId === councilId && a.studentId === sid);
  if (!asgn) {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');

  if (asgn.presentationStatus === 'presenting') {
    btnWrap.innerHTML = `
      <button type="button" onclick="finishStudentPresentation('${sid}')" class="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1">
        <span>✓ Hoàn tất lượt</span>
      </button>
      <button type="button" onclick="advanceCouncilPresentation()" class="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-xs">SV tiếp theo →</button>
      <button type="button" onclick="resetStudentPresentation('${sid}')" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold" title="Đặt lại trạng thái Chờ">
        ↺
      </button>
    `;
  } else {
    btnWrap.innerHTML = `
      <button type="button" onclick="startStudentPresentation('${sid}')" class="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1">
        <span>▶ Bắt đầu trình bày</span>
      </button>
      ${asgn.presentationStatus === 'presented' ? `
        <button type="button" onclick="resetStudentPresentation('${sid}')" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold" title="Đặt lại trạng thái Chờ">
          ↺ Đặt lại Chờ
        </button>
      ` : ''}
    `;
  }
}

window.startStudentPresentation = async function(targetSid) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều hành lượt báo cáo!', 'warning');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act) return;

  const assignments = act.councilStudentAssignments || [];
  const currentPres = assignments.find(a => a.councilId === councilId && a.presentationStatus === 'presenting');

  if (currentPres && currentPres.studentId !== targetSid) {
    const curObj = getStudentFullProfile(currentPres.studentId, act, council, targetRound);
    const targetObj = getStudentFullProfile(targetSid, act, council, targetRound);
    const curName = curObj?.fullName || curObj?.studentName || currentPres.studentId;
    const targetName = targetObj?.fullName || targetObj?.studentName || targetSid;

    const confirmed = await showConfirm(
      'Chuyển lượt trình bày',
      `${curName} đang trình bày. Bạn có muốn kết thúc lượt của sinh viên này và chuyển sang ${targetName}?`,
      { confirmText: 'Đồng ý chuyển', danger: false }
    );
    if (!confirmed) return;

    currentPres.presentationStatus = 'presented';
  }

  const targetAsgn = assignments.find(a => a.councilId === councilId && a.studentId === targetSid);
  if (!targetAsgn) return;
  targetAsgn.presentationStatus = 'presenting';

  // Start presentation countdown timer
  initPresentationTimer(targetSid, false);
  writeCouncilTimerSnapshot(council);

  if (!await persistCouncilLiveState(targetRound, activityId, councilId)) return;
  renderCouncilWorkspacePartialSync();
  renderSecretaryControls();
  showToast(`Đã bắt đầu lượt trình bày của sinh viên #${targetAsgn?.order || ''}`, 'success');
};

window.advanceCouncilPresentation = async function() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) return;
  const round = (state.rounds || []).find(r => r.id === roundId);
  const act = (round?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act || !council) return;
  const { current, next } = getNextCouncilPresentation(act.councilStudentAssignments, councilId);
  if (!current) {
    showToast('Chưa có sinh viên đang trình bày để chốt lượt.', 'warning');
    return;
  }
  unlockCouncilAudio();
  current.presentationStatus = 'presented';
  if (next) {
    next.presentationStatus = 'presenting';
    state.activeCouncilSelectedStudentId = next.studentId;
    initPresentationTimer(next.studentId, false);
  } else {
    await resetPresentationTimer(false);
  }
  writeCouncilTimerSnapshot(council);
  if (!await persistCouncilLiveState(round, activityId, councilId)) return;
  if (next) renderCouncilSelectedStudentDetails();
  renderCouncilWorkspacePartialSync();
  showToast(next ? `Đã chốt lượt #${current.order || ''} và bắt đầu SV #${next.order || ''}.` : 'Đã chốt lượt trình bày cuối cùng.', 'success');
};

window.finishStudentPresentation = async function(sid) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều hành lượt báo cáo!', 'warning');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act) return;

  const asgn = (act.councilStudentAssignments || []).find(a => a.councilId === councilId && a.studentId === sid);
  if (asgn) {
    asgn.presentationStatus = 'presented';
  }

  // Stop timer
  await resetPresentationTimer(false);
  if (council) writeCouncilTimerSnapshot(council);

  if (!await persistCouncilLiveState(targetRound, activityId, councilId)) return;
  renderCouncilWorkspacePartialSync();
  renderSecretaryControls();
  showToast('✓ Đã hoàn tất lượt trình bày của sinh viên.', 'info');
};

window.resetStudentPresentation = async function(sid) {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ người có quyền điều hành Hội đồng mới có quyền điều hành lượt báo cáo!', 'warning');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!act) return;

  const asgn = (act.councilStudentAssignments || []).find(a => a.councilId === councilId && a.studentId === sid);
  if (asgn) {
    asgn.presentationStatus = 'waiting';
  }

  // Reset timer
  if (state.councilTimer?.studentId === sid) {
    await resetPresentationTimer(false);
    if (council) writeCouncilTimerSnapshot(council);
  }

  if (!await persistCouncilLiveState(targetRound, activityId, councilId)) return;
  renderCouncilWorkspacePartialSync();
  renderSecretaryControls();
};

// 9. COUNCIL SESSION CONTROLS (START / END)
window.startCouncilSession = async function() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  if (!auth?.isAdmin && !auth?.isSecretary && !auth?.isChair && !auth?.canOperate) {
    showToast('Chỉ Ban điều hành Hội đồng mới có quyền bắt đầu phiên làm việc!', 'error');
    return;
  }
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council) return;

  council.status = 'active';
  if (!await persistCouncilLiveState(targetRound, activityId, councilId)) return;
  renderCouncilWorkspaceFull();
  showToast(`Hội đồng "${council.name}" đã bắt đầu làm việc!`, 'success');
};

window.endCouncilSession = async function() {
  const { roundId, activityId, councilId, auth } = state.activeCouncilWorkspace || {};
  const targetRound = (state.rounds || []).find(r => r.id === roundId);
  const act = (targetRound?.activities || []).find(a => a.id === activityId);
  const council = (act?.councils || []).find(c => c.id === councilId);
  if (!council) return;

  if (!auth.isAdmin && !auth.isChair) {
    showToast('Chỉ Chủ tịch Hội đồng hoặc Quản trị viên mới có quyền kết thúc buổi làm việc của Hội đồng!', 'error');
    return;
  }

  // Check required scorers completion (CT, UV, TK)
  const reqSlots = getRequiredScorers(council, act);
  const assignments = (act?.councilStudentAssignments || []).filter(a => a.councilId === councilId);
  
  let uncompletedCount = 0;
  for (const asgn of assignments) {
    for (const s of reqSlots) {
      const assignedMem = council.membersBySlot?.[s.key];
      if (assignedMem && (assignedMem.memberId || assignedMem.memberEmail)) {
        const scorerId = getCouncilMemberScorerId(assignedMem);
        const k = `${activityId}_${councilId}_${asgn.studentId}_${scorerId}`;
        const sc = state.councilScores?.[k];
        if (sc?.status !== 'completed') {
          uncompletedCount++;
        }
      } else {
        uncompletedCount++;
      }
    }
  }

  let confirmMsg = `Xác nhận kết thúc buổi làm việc của Hội đồng "${council.name}"? Sau khi kết thúc, Chủ tịch Hội đồng sẽ xem được toàn bộ điểm của các thành viên để tiến hành hiệu chỉnh điểm sau hội đồng.`;
  if (uncompletedCount > 0) {
    confirmMsg = `Còn ${uncompletedCount} lượt chấm bắt buộc (Chủ tịch, Ủy viên, Thư ký) chưa hoàn tất! Bạn có chắc chắn muốn kết thúc Hội đồng không?`;
  }

  const confirmed = await showConfirm('Kết thúc Hội đồng', confirmMsg, { confirmText: 'Kết thúc Hội đồng', danger: uncompletedCount > 0 });
  if (!confirmed) return;

  council.status = 'ended';
  council.endedAt = new Date().toISOString();
  if (!await persistCouncilLiveState(targetRound, activityId, councilId)) return;
  renderCouncilWorkspaceFull();
  showToast(`Đã kết thúc phiên làm việc của Hội đồng "${council.name}".`, 'info');
};

// 10. SCORING CARD RENDERING & ACTIONS

// --- SUBMODULE WINDOW BRIDGE ---
if (typeof window !== 'undefined') {
  if (typeof checkCouncilAuthorization !== 'undefined') window.checkCouncilAuthorization = checkCouncilAuthorization;
  window.resolveCouncilScorerId = resolveCouncilScorerId;
  if (typeof getRequiredScorers !== 'undefined') window.getRequiredScorers = getRequiredScorers;
  if (typeof getGuestScorers !== 'undefined') window.getGuestScorers = getGuestScorers;
  if (typeof openCouncilWorkspace !== 'undefined') window.openCouncilWorkspace = openCouncilWorkspace;
  if (typeof closeCouncilWorkspace !== 'undefined') window.closeCouncilWorkspace = closeCouncilWorkspace;
  if (typeof handleCouncilDirectLogout !== 'undefined') window.handleCouncilDirectLogout = handleCouncilDirectLogout;
  if (typeof setupCouncilRealtimeSync !== 'undefined') window.setupCouncilRealtimeSync = setupCouncilRealtimeSync;
  if (typeof loadCouncilScores !== 'undefined') window.loadCouncilScores = loadCouncilScores;
  if (typeof renderCouncilWorkspaceFull !== 'undefined') window.renderCouncilWorkspaceFull = renderCouncilWorkspaceFull;
  if (typeof renderCouncilWorkspacePartialSync !== 'undefined') window.renderCouncilWorkspacePartialSync = renderCouncilWorkspacePartialSync;
  if (typeof renderCouncilStudentList !== 'undefined') window.renderCouncilStudentList = renderCouncilStudentList;
  if (typeof filterCouncilWorkspaceStudents !== 'undefined') window.filterCouncilWorkspaceStudents = filterCouncilWorkspaceStudents;
  if (typeof selectCouncilStudent !== 'undefined') window.selectCouncilStudent = selectCouncilStudent;
  if (typeof goToCurrentPresentingStudent !== 'undefined') window.goToCurrentPresentingStudent = goToCurrentPresentingStudent;
  if (typeof renderCouncilSelectedStudentDetails !== 'undefined') window.renderCouncilSelectedStudentDetails = renderCouncilSelectedStudentDetails;
  if (typeof formatStudentSupervisorsForDisplay !== 'undefined') window.formatStudentSupervisorsForDisplay = formatStudentSupervisorsForDisplay;
  if (typeof renderPresentingBanner !== 'undefined') window.renderPresentingBanner = renderPresentingBanner;
  if (typeof renderSecretaryControls !== 'undefined') window.renderSecretaryControls = renderSecretaryControls;
  if (typeof startStudentPresentation !== 'undefined') window.startStudentPresentation = startStudentPresentation;
  if (typeof finishStudentPresentation !== 'undefined') window.finishStudentPresentation = finishStudentPresentation;
  if (typeof resetStudentPresentation !== 'undefined') window.resetStudentPresentation = resetStudentPresentation;
  if (typeof startCouncilSession !== 'undefined') window.startCouncilSession = startCouncilSession;
  if (typeof endCouncilSession !== 'undefined') window.endCouncilSession = endCouncilSession;
  if (typeof initPresentationTimer !== 'undefined') window.initPresentationTimer = initPresentationTimer;
  if (typeof renderPresentationTimerUI !== 'undefined') window.renderPresentationTimerUI = renderPresentationTimerUI;
  if (typeof togglePresentationTimer !== 'undefined') window.togglePresentationTimer = togglePresentationTimer;
  if (typeof addPresentationTimerMinutes !== 'undefined') window.addPresentationTimerMinutes = addPresentationTimerMinutes;
  if (typeof setPresentationTimerPreset !== 'undefined') window.setPresentationTimerPreset = setPresentationTimerPreset;
  if (typeof resetPresentationTimer !== 'undefined') window.resetPresentationTimer = resetPresentationTimer;
  if (typeof renderCouncilMemberRankingList !== 'undefined') window.renderCouncilMemberRankingList = renderCouncilMemberRankingList;
  if (typeof moveCouncilStudentPresentationOrder !== 'undefined') window.moveCouncilStudentPresentationOrder = moveCouncilStudentPresentationOrder;
  if (typeof moveCouncilStudentPresentationOrderStep !== 'undefined') window.moveCouncilStudentPresentationOrderStep = moveCouncilStudentPresentationOrderStep;
  if (typeof sortCouncilMemberRankingByScore !== 'undefined') window.sortCouncilMemberRankingByScore = sortCouncilMemberRankingByScore;
  if (typeof resetCouncilMemberRankingToPresentationOrder !== 'undefined') window.resetCouncilMemberRankingToPresentationOrder = resetCouncilMemberRankingToPresentationOrder;
  if (typeof moveCouncilMemberRankingOrder !== 'undefined') window.moveCouncilMemberRankingOrder = moveCouncilMemberRankingOrder;
  if (typeof moveCouncilMemberRankingStep !== 'undefined') window.moveCouncilMemberRankingStep = moveCouncilMemberRankingStep;
}
