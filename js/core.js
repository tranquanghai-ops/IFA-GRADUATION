/**
 * IFA+ Graduation — Core Module
 * Services, State, Formatters, Audit Guards & UI Primitives
 */


import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-app.js';
import {
  getStorage,
  ref as storageRef,
  getBytes as storageGetBytes,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-storage.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  connectAuthEmulator
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js';
import {
  getFirestore,
  FieldPath,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc as rawAddDoc,
  setDoc as rawSetDoc,
  updateDoc as rawUpdateDoc,
  deleteDoc as rawDeleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
  writeBatch as rawWriteBatch,
  runTransaction as rawRunTransaction,
  onSnapshot,
  connectFirestoreEmulator
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';



// Expose Firebase SDK primitives globally for module interoperability
window.initializeApp = initializeApp;
window.getApps = getApps;
window.getApp = getApp;
window.getStorage = getStorage;
window.storageRef = storageRef;
window.storageGetBytes = storageGetBytes;
window.uploadBytes = uploadBytes;
window.getDownloadURL = getDownloadURL;
window.deleteObject = deleteObject;
window.getAuth = getAuth;
window.FieldPath = FieldPath;
window.onAuthStateChanged = onAuthStateChanged;
window.signInWithPopup = signInWithPopup;
window.GoogleAuthProvider = GoogleAuthProvider;
window.signOut = signOut;
window.getFirestore = getFirestore;
window.collection = collection;
window.doc = doc;
window.getDoc = getDoc;
window.getDocs = getDocs;
window.query = query;
window.where = where;
window.orderBy = orderBy;
window.serverTimestamp = serverTimestamp;
window.onSnapshot = onSnapshot;
window.rawAddDoc = rawAddDoc;
window.rawSetDoc = rawSetDoc;
window.rawUpdateDoc = rawUpdateDoc;
window.rawDeleteDoc = rawDeleteDoc;
window.rawWriteBatch = rawWriteBatch;
window.rawRunTransaction = rawRunTransaction;



function getCurrentPortal() {
  try {
    const path = (window.location.pathname || '').toLowerCase();
    if (path.includes('/admin') || path.endsWith('/admin') || path.endsWith('/admin/')) {
      return 'admin';
    }
    if (path.includes('/supervisor') || path.endsWith('/supervisor') || path.endsWith('/supervisor/') ||
        path.includes('/gvhd') || path.endsWith('/gvhd') || path.endsWith('/gvhd/')) {
      try {
        window.history.replaceState(null, '', '/');
      } catch (e) {}
      return 'supervisor';
    }
    if (path.includes('/assessment') || path.endsWith('/assessment') || path.endsWith('/assessment/') ||
        path.includes('/mark') || path.endsWith('/mark') || path.endsWith('/mark/')) {
      if (path.includes('/mark') || path.endsWith('/mark') || path.endsWith('/mark/')) {
        try {
          window.history.replaceState(null, '', '/assessment/');
        } catch (e) {}
      }
      return 'assessment';
    }
    if (path === '/' || path.endsWith('/') || path.includes('/student')) {
      return 'student';
    }
  } catch (e) {}
  return 'student';
}
window.getCurrentPortal = getCurrentPortal;
window.detectInitialPortal = getCurrentPortal;


window.escapeHtml = function(unsafe) {
  if (unsafe == null) return '';
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
};
window.fmtIsoToVietnameseDateTime = function(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const yy = d.getFullYear();
    return `${hh}:${mm} ${dd}/${mo}/${yy}`;
  } catch (e) {
    return '';
  }
};
// Expose module-level constants to fix ReferenceErrors inside the module
const escapeHtml = window.escapeHtml;
const fmtIsoToVietnameseDateTime = window.fmtIsoToVietnameseDateTime;



// ============================================================================
// UI HELPERS: TOAST NOTIFICATIONS & CUSTOM CONFIRM MODAL (NO ALERT/CONFIRM)
// ============================================================================


export function showToast(message, type = 'info', duration = 3500) {
  const container = document.getElementById('toast-container');
  if (!container) {
    console.log(`[Toast ${type}] ${message}`);
    return;
  }
  const icons = {
    success: '✓',
    error: '✕',
    warning: '⚠️',
    info: 'ℹ️'
  };
  const colors = {
    success: 'border-emerald-500 text-emerald-700 bg-emerald-50',
    error: 'border-rose-500 text-rose-700 bg-rose-50',
    warning: 'border-amber-500 text-amber-700 bg-amber-50',
    info: 'border-blue-500 text-blue-700 bg-blue-50'
  };
  const labels = { success: 'Thành công', error: 'Có lỗi xảy ra', warning: 'Cần chú ý', info: 'Thông báo' };

  const toast = document.createElement('div');
  toast.className = `pointer-events-auto flex items-start gap-3 rounded-xl border border-l-4 bg-white px-4 py-3 shadow-xl text-xs transform transition-all duration-200 translate-y-2 opacity-0 ${colors[type] || colors.info}`;
  toast.innerHTML = `
    <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-current/10 font-black" data-icon></span>
    <span class="min-w-0 flex-1"><strong class="block font-black" data-title></strong><span class="mt-0.5 block break-words leading-snug text-slate-700" data-message></span></span>
    <button type="button" class="ml-1 text-slate-400 hover:text-slate-700 font-bold" aria-label="Đóng thông báo">✕</button>
  `;
  toast.querySelector('[data-icon]').textContent = icons[type] || icons.info;
  toast.querySelector('[data-title]').textContent = labels[type] || labels.info;
  toast.querySelector('[data-message]').textContent = String(message);

  const closeBtn = toast.querySelector('button');
  const removeToast = () => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 200);
  };
  closeBtn.onclick = removeToast;

  container.appendChild(toast);
  requestAnimationFrame(() => {
    toast.classList.remove('opacity-0', 'translate-y-2');
  });

  if (duration > 0) {
    setTimeout(removeToast, duration);
  }
}
window.showToast = showToast;

export function showConfirm(title, message, { confirmText = 'Xác nhận', cancelText = 'Hủy', danger = true } = {}) {
  return new Promise((resolve) => {
    const modal = document.getElementById('modal-confirm');
    if (!modal) {
      resolve(false);
      return;
    }
    const titleEl = document.getElementById('modal-confirm-title');
    const msgEl = document.getElementById('modal-confirm-message');
    const iconEl = document.getElementById('modal-confirm-icon');
    const okBtn = document.getElementById('modal-confirm-btn-ok');
    const cancelBtn = document.getElementById('modal-confirm-btn-cancel');

    if (titleEl) titleEl.textContent = title || 'Xác nhận';
    if (msgEl) msgEl.textContent = message || '';
    if (iconEl) {
      iconEl.className = danger
        ? 'w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 text-xl font-bold'
        : 'w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 text-xl font-bold';
      iconEl.textContent = danger ? '⚠️' : '❓';
    }
    if (okBtn) {
      okBtn.textContent = confirmText;
      okBtn.className = danger
        ? 'px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-md transition-colors'
        : 'px-5 py-2 bg-tdtu-blue hover:bg-tdtu-dark text-white rounded-xl font-bold text-xs shadow-md transition-colors';
    }
    if (cancelBtn) cancelBtn.textContent = cancelText;

    const cleanup = (result) => {
      modal.classList.add('hidden');
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      resolve(result);
    };

    okBtn.onclick = () => cleanup(true);
    cancelBtn.onclick = () => cleanup(false);
    modal.classList.remove('hidden');
  });
}
window.showConfirm = showConfirm;

window.showInputDialog = function(title, message, { defaultValue = '', placeholder = '', confirmText = 'Xác nhận', required = false } = {}) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 z-[10000] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4';
    overlay.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="app-input-title" class="modal-size-confirm w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
      <div class="border-b border-slate-100 bg-slate-50 px-5 py-4"><h3 id="app-input-title" class="text-base font-black text-slate-900"></h3><p class="mt-1 text-xs leading-relaxed text-slate-600"></p></div>
      <div class="p-5"><input type="text" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"></div>
      <div class="flex justify-end gap-2 border-t border-slate-100 px-5 py-3"><button type="button" data-cancel class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Hủy</button><button type="button" data-confirm class="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"></button></div>
    </div>`;
    overlay.querySelector('h3').textContent = title;
    overlay.querySelector('p').textContent = message;
    const input = overlay.querySelector('input');
    input.value = defaultValue;
    input.placeholder = placeholder;
    const confirmButton = overlay.querySelector('[data-confirm]');
    confirmButton.textContent = confirmText;
    const close = value => { document.removeEventListener('keydown', onKeyDown); overlay.remove(); resolve(value); };
    const onKeyDown = event => {
      if (event.key === 'Escape') close(null);
      if (event.key === 'Enter' && document.activeElement === input) confirmButton.click();
    };
    confirmButton.onclick = () => {
      const value = input.value.trim();
      if (required && !value) { input.focus(); input.classList.add('border-rose-500'); return; }
      close(value);
    };
    overlay.querySelector('[data-cancel]').onclick = () => close(null);
    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(overlay);
    input.focus();
    input.select();
  });
};

// Modal overlays are siblings in the document, but can open from another modal.
// Give each newly opened overlay the next layer so every nested workflow remains usable.
let modalLayerCounter = 1000;
const visibleModalLayers = new WeakSet();
function updateModalLayer(element) {
  if (!(element instanceof HTMLElement) || !element.matches('.fixed[id^="modal-"], .fixed[id$="-modal"], .fixed[id$="-dialog"]')) return;
  if (element.classList.contains('hidden')) {
    visibleModalLayers.delete(element);
    return;
  }
  if (visibleModalLayers.has(element)) return;
  element.style.zIndex = String(++modalLayerCounter);
  visibleModalLayers.add(element);
}
function watchModalLayers() {
  document.querySelectorAll('.fixed[id^="modal-"], .fixed[id$="-modal"], .fixed[id$="-dialog"]').forEach(updateModalLayer);
  new MutationObserver(mutations => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes') updateModalLayer(mutation.target);
      else for (const node of mutation.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        updateModalLayer(node);
        node.querySelectorAll('.fixed[id^="modal-"], .fixed[id$="-modal"], .fixed[id$="-dialog"]').forEach(updateModalLayer);
      }
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchModalLayers, { once: true });
else watchModalLayers();

async function copyLinkWithFallback(link, label) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard không khả dụng');
    await navigator.clipboard.writeText(link);
    showToast(`Đã sao chép ${label}.`, 'success');
  } catch (_) {
    await showInputDialog('Sao chép liên kết', 'Chọn và sao chép liên kết bên dưới:', { defaultValue: link, confirmText: 'Đóng' });
  }
}

// Safe Vietnamese slug generator
window.slugify = function(text) {
  if (!text) return '';
  return text
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

// Canonical supervisor ID resolver
export function getSupervisorId(s) {
  if (!s) return '';
  return String(s.id || s.supervisorId || s.email || (s.name ? slugify(s.name) : '')).trim();
}
window.getSupervisorId = getSupervisorId;

// =========================================================================
// CENTRAL MASTER SUPERVISOR RESOLVER (SINGLE SOURCE OF TRUTH)
// =========================================================================

/**
 * Deduplicates and filters raw documents from supervisorMaster collection.
 * 1. Distinguishes between real master profiles and email auth-index documents.
 * 2. Filters out documents where isAuthIndex === true.
 * 3. Filters out documents whose ID is an email address when a canonical master record with the same email exists.
 * 4. Ensures a stable supervisorId pointing to the canonical document ID.
 * 5. Returns a clean array of unique master supervisor profiles.
 */
export const KNOWN_SUPERVISOR_EMAIL_ALIASES = {
  'tquangarc@gmail.com': ['nguyentangquang@tdtu.edu.vn'],
  'nguyentangquang@tdtu.edu.vn': ['tquangarc@gmail.com']
};
window.KNOWN_SUPERVISOR_EMAIL_ALIASES = KNOWN_SUPERVISOR_EMAIL_ALIASES;

export function extractSupervisorEmailAliases(d) {
  const emails = new Set();
  if (!d || typeof d !== 'object') return emails;

  const addClean = (raw) => {
    if (!raw || typeof raw !== 'string') return;
    const s = raw.trim().toLowerCase();
    if (s.includes('@') && !s.includes(' ') && s.length >= 5) {
      emails.add(s);
      const aliasList = KNOWN_SUPERVISOR_EMAIL_ALIASES[s];
      if (Array.isArray(aliasList)) {
        aliasList.forEach(a => emails.add(a.toLowerCase().trim()));
      }
    }
  };

  addClean(d.email);
  addClean(d.personalEmail);
  addClean(d.institutionalEmail);
  if (Array.isArray(d.emails)) {
    d.emails.forEach(e => addClean(e));
  }
  if (d.id && typeof d.id === 'string' && d.id.includes('@')) {
    addClean(d.id);
  }
  if (d.supervisorEmail) addClean(d.supervisorEmail);

  if (typeof d.photoUrl === 'string' && d.photoUrl) {
    const photoMatch = d.photoUrl.match(/([a-zA-Z0-9._%+-]+)_(gmail\.com|tdtu\.edu\.vn|outlook\.com|yahoo\.com)/i);
    if (photoMatch) {
      addClean(`${photoMatch[1]}@${photoMatch[2]}`);
    }
  }

  return emails;
}
window.extractSupervisorEmailAliases = extractSupervisorEmailAliases;

export function filterAndDeduplicateMasterSupervisors(rawDocs = []) {
  if (!Array.isArray(rawDocs)) return [];

  const canonicalMap = new Map();
  const emailToCanonicalId = new Map();
  const indexDocs = [];

  rawDocs.forEach(d => {
    if (!d || typeof d !== 'object') return;
    const docId = String(d.id || '').trim();
    const isExplicitIndex = Boolean(d.isAuthIndex === true);
    const isEmailId = docId.includes('@');

    if (isExplicitIndex || isEmailId) {
      indexDocs.push(d);
    } else {
      const cleanDoc = { ...d, id: docId, supervisorId: d.supervisorId || docId, isAuthIndex: false };
      canonicalMap.set(docId, cleanDoc);
      const aliases = extractSupervisorEmailAliases(d);
      aliases.forEach(e => emailToCanonicalId.set(e, docId));
    }
  });

  const canonicalList = Array.from(canonicalMap.values());
  const mergedCanonicalMap = new Map();
  const finalEmailToId = new Map();

  canonicalList.forEach(doc => {
    const docId = doc.id;
    const aliases = extractSupervisorEmailAliases(doc);

    let existingId = null;
    if (doc.supervisorMasterId && mergedCanonicalMap.has(doc.supervisorMasterId)) {
      existingId = doc.supervisorMasterId;
    } else if (doc.supervisorId && doc.supervisorId !== docId && mergedCanonicalMap.has(doc.supervisorId)) {
      existingId = doc.supervisorId;
    } else {
      for (const e of aliases) {
        if (finalEmailToId.has(e)) {
          existingId = finalEmailToId.get(e);
          break;
        }
      }
    }

    if (existingId && mergedCanonicalMap.has(existingId)) {
      const existing = mergedCanonicalMap.get(existingId);
      const isAdjunct = (doc.employmentType === 'adjunct' || existing.employmentType === 'adjunct');
      const defQuota = isAdjunct ? 5 : (existing.defaultQuota || doc.defaultQuota || 10);
      const merged = {
        ...existing,
        ...doc,
        id: existingId,
        supervisorId: existingId,
        employmentType: isAdjunct ? 'adjunct' : (existing.employmentType || doc.employmentType || 'internal'),
        defaultQuota: defQuota,
        isAuthIndex: false
      };
      mergedCanonicalMap.set(existingId, merged);
      aliases.forEach(e => finalEmailToId.set(e, existingId));
    } else {
      mergedCanonicalMap.set(docId, doc);
      aliases.forEach(e => finalEmailToId.set(e, docId));
    }
  });

  indexDocs.forEach(d => {
    const docId = String(d.id || '').trim();
    const supTargetId = String(d.supervisorId || d.authIndexFor || d.supervisorMasterId || '').trim();
    const aliases = extractSupervisorEmailAliases(d);

    let targetCanonicalId = null;
    if (supTargetId && mergedCanonicalMap.has(supTargetId)) {
      targetCanonicalId = supTargetId;
    } else {
      for (const e of aliases) {
        if (finalEmailToId.has(e)) {
          targetCanonicalId = finalEmailToId.get(e);
          break;
        }
      }
    }

    if (targetCanonicalId && mergedCanonicalMap.has(targetCanonicalId)) {
      const canonical = mergedCanonicalMap.get(targetCanonicalId);
      if (d.employmentType === 'adjunct' || d.defaultQuota === 5) {
        canonical.employmentType = 'adjunct';
        canonical.defaultQuota = 5;
      }
      if (d.email && !canonical.personalEmail && d.email.toLowerCase().trim() !== (canonical.email || '').toLowerCase().trim()) {
        canonical.personalEmail = d.email.toLowerCase().trim();
      }
      aliases.forEach(e => finalEmailToId.set(e, targetCanonicalId));
      return;
    }

    if (!mergedCanonicalMap.has(docId)) {
      const promoted = { ...d, id: docId, supervisorId: docId, isAuthIndex: false };
      mergedCanonicalMap.set(docId, promoted);
      aliases.forEach(e => finalEmailToId.set(e, docId));
    }
  });

  return Array.from(mergedCanonicalMap.values());
}
window.filterAndDeduplicateMasterSupervisors = filterAndDeduplicateMasterSupervisors;

export function filterRoundSupervisorsList(rawDocs = []) {
  if (!Array.isArray(rawDocs)) return [];

  const masterList = (typeof state !== 'undefined' && Array.isArray(state.supervisorsMaster)) ? state.supervisorsMaster : [];
  const canonicalMap = new Map();
  const emailToCanonicalKey = new Map();
  const indexDocs = [];

  rawDocs.forEach(d => {
    if (!d || typeof d !== 'object') return;
    const docId = String(d.id || '').trim();
    const isExplicitIndex = Boolean(d.isAuthIndex === true);
    const isEmailId = docId.includes('@');
    const supTargetId = String(d.supervisorId || d.authIndexFor || d.supervisorMasterId || '').trim();

    if (isExplicitIndex || (isEmailId && supTargetId && supTargetId !== docId)) {
      indexDocs.push(d);
    } else if (isEmailId) {
      indexDocs.push(d);
    } else {
      canonicalMap.set(docId, { ...d, id: docId });
      const aliases = extractSupervisorEmailAliases(d);
      aliases.forEach(e => emailToCanonicalKey.set(e, docId));
    }
  });

  const finalRoundMap = new Map();
  const finalRoundEmailMap = new Map();

  for (const doc of canonicalMap.values()) {
    const docId = doc.id;
    const supTargetId = String(doc.supervisorId || doc.supervisorMasterId || docId).trim();
    const aliases = extractSupervisorEmailAliases(doc);

    let masterRecord = null;
    if (masterList.length > 0) {
      masterRecord = masterList.find(m => m.id === docId || m.id === supTargetId);
      if (!masterRecord) {
        for (const e of aliases) {
          masterRecord = masterList.find(m => {
            const mAliases = extractSupervisorEmailAliases(m);
            return mAliases.has(e);
          });
          if (masterRecord) break;
        }
      }
    }

    const stableKey = masterRecord ? masterRecord.id : (supTargetId || docId);

    let existingKey = null;
    if (finalRoundMap.has(stableKey)) {
      existingKey = stableKey;
    } else {
      for (const e of aliases) {
        if (finalRoundEmailMap.has(e)) {
          existingKey = finalRoundEmailMap.get(e);
          break;
        }
      }
    }

    if (existingKey && finalRoundMap.has(existingKey)) {
      const existing = finalRoundMap.get(existingKey);
      const cap = (doc.capacity === 5 || existing.capacity === 5) ? 5 : (doc.capacity || existing.capacity || 10);
      const unified = {
        ...existing,
        ...doc,
        id: existingKey,
        supervisorId: existingKey,
        capacity: cap,
        maxQuota: cap,
        activeInRound: doc.activeInRound !== false || existing.activeInRound !== false
      };
      finalRoundMap.set(existingKey, unified);
      aliases.forEach(e => finalRoundEmailMap.set(e, existingKey));
    } else {
      finalRoundMap.set(stableKey, { ...doc, id: stableKey, supervisorId: stableKey });
      aliases.forEach(e => finalRoundEmailMap.set(e, stableKey));
    }
  }

  indexDocs.forEach(d => {
    const docId = String(d.id || '').trim();
    const supTargetId = String(d.supervisorId || d.authIndexFor || d.supervisorMasterId || '').trim();
    const aliases = extractSupervisorEmailAliases(d);

    let targetKey = null;
    if (supTargetId && finalRoundMap.has(supTargetId)) {
      targetKey = supTargetId;
    } else {
      for (const e of aliases) {
        if (finalRoundEmailMap.has(e)) {
          targetKey = finalRoundEmailMap.get(e);
          break;
        }
      }
    }

    if (!targetKey && masterList.length > 0) {
      for (const e of aliases) {
        const m = masterList.find(mDoc => extractSupervisorEmailAliases(mDoc).has(e));
        if (m && finalRoundMap.has(m.id)) {
          targetKey = m.id;
          break;
        }
      }
    }

    if (targetKey && finalRoundMap.has(targetKey)) {
      const existing = finalRoundMap.get(targetKey);
      if (d.capacity === 5 || d.maxQuota === 5) {
        existing.capacity = 5;
        existing.maxQuota = 5;
      }
      aliases.forEach(e => finalRoundEmailMap.set(e, targetKey));
      return;
    }

    if (!finalRoundMap.has(docId)) {
      finalRoundMap.set(docId, { ...d, id: docId });
      aliases.forEach(e => finalRoundEmailMap.set(e, docId));
    }
  });

  return Array.from(finalRoundMap.values());
}
window.filterRoundSupervisorsList = filterRoundSupervisorsList;

export function cleanSupervisorDisplayName(rawName) {
  if (!rawName || typeof rawName !== 'string') return '';
  let cleaned = rawName.trim().replace(/\s+/g, ' ');
  // Fix known historical typos: KTX -> KTS, MInh -> Minh
  cleaned = cleaned.replace(/\bKTX\b/g, 'KTS');
  cleaned = cleaned.replace(/\bMInh\b/g, 'Minh');
  return cleaned;
}
window.cleanSupervisorDisplayName = cleanSupervisorDisplayName;

export function getSupervisorMasterRecord(ref) {
  if (!ref) return null;
  const masterList = (typeof state !== 'undefined' && Array.isArray(state.supervisorsMaster)) ? state.supervisorsMaster : [];
  const roundList = (typeof state !== 'undefined' && Array.isArray(state.roundSupervisors))
    ? state.roundSupervisors
    : ((typeof state !== 'undefined' && state.adminReviewData && Array.isArray(state.adminReviewData.supervisors))
        ? state.adminReviewData.supervisors
        : []);

  let candidateId = '';
  let candidateEmail = '';
  let candidateName = '';

  if (typeof ref === 'string') {
    const s = ref.trim();
    if (s.includes('@')) {
      candidateEmail = s.toLowerCase();
    } else {
      candidateId = s;
    }
  } else if (typeof ref === 'object') {
    candidateId = String(ref.supervisorId || ref.id || '').trim();
    const rawEmail = String(ref.supervisorEmail || ref.email || ref.institutionalEmail || ref.personalEmail || '').trim();
    if (rawEmail) candidateEmail = rawEmail.toLowerCase();
    candidateName = String(ref.supervisorName || ref.name || '').trim();
  }

  // 1. Primary match: state.supervisorsMaster (Single Source of Truth)
  if (candidateId) {
    const byId = masterList.find(s => s.id === candidateId || s.supervisorId === candidateId);
    if (byId) return byId;
  }
  if (candidateEmail) {
    const byEmail = masterList.find(s => {
      const aliases = (typeof extractSupervisorEmailAliases === 'function')
        ? extractSupervisorEmailAliases(s)
        : new Set([String(s.email || '').toLowerCase().trim()]);
      return aliases.has(candidateEmail);
    });
    if (byEmail) return byEmail;
  }
  if (candidateName) {
    const cleanedCandidate = cleanSupervisorDisplayName(candidateName).toLowerCase();
    const byName = masterList.find(s => {
      const sName = cleanSupervisorDisplayName(s.name || '').toLowerCase();
      return sName && sName === cleanedCandidate;
    });
    if (byName) return byName;
  }

  // 2. Secondary fallback: check roundList, BUT if found, try to cross-reference with masterList by email!
  let roundRecord = null;
  if (candidateId) {
    roundRecord = roundList.find(s => s.id === candidateId || s.supervisorId === candidateId);
  }
  if (!roundRecord && candidateEmail) {
    roundRecord = roundList.find(s => {
      const e = String(s.email || '').toLowerCase().trim();
      return e && e === candidateEmail;
    });
  }

  if (roundRecord) {
    const roundEmail = String(roundRecord.email || roundRecord.institutionalEmail || '').toLowerCase().trim();
    if (roundEmail) {
      const masterByRoundEmail = masterList.find(s => {
        const e = String(s.email || '').toLowerCase().trim();
        if (e && e === roundEmail) return true;
        if (Array.isArray(s.emails) && s.emails.some(x => String(x || '').toLowerCase().trim() === roundEmail)) return true;
        return false;
      });
      if (masterByRoundEmail) return masterByRoundEmail;
    }
    return roundRecord;
  }

  return null;
}

export function resolveSupervisorProfile(ref, fallback = {}) {
  const master = getSupervisorMasterRecord(ref);
  if (!master) {
    const res = (ref && typeof ref === 'object') ? { ...fallback, ...ref } : (fallback ? { ...fallback } : null);
    if (res) {
      if (res.name) res.name = cleanSupervisorDisplayName(res.name);
      if (res.supervisorName) res.supervisorName = cleanSupervisorDisplayName(res.supervisorName);
    }
    return res;
  }
  const base = (ref && typeof ref === 'object') ? { ...fallback, ...ref } : (fallback || {});
  const resolvedName = cleanSupervisorDisplayName(master.name || base.name || base.supervisorName || '');
  return {
    ...base,
    ...master,
    name: resolvedName,
    supervisorName: resolvedName,
    email: master.email || base.email || base.supervisorEmail || '',
    department: master.department || base.department || '',
    photoUrl: master.photoUrl || base.photoUrl || '',
    phone: master.phone || base.phone || ''
  };
}

export function resolveSupervisorName(ref, fallbackName = '') {
  if (!ref && !fallbackName) return '';
  const master = getSupervisorMasterRecord(ref);
  if (master && master.name && String(master.name).trim()) {
    return cleanSupervisorDisplayName(String(master.name).trim());
  }
  if (fallbackName && String(fallbackName).trim()) {
    return cleanSupervisorDisplayName(String(fallbackName).trim());
  }
  if (ref && typeof ref === 'object') {
    const objName = ref.name || ref.supervisorName || '';
    if (objName && String(objName).trim()) return cleanSupervisorDisplayName(String(objName).trim());
  }
  if (typeof ref === 'string' && !ref.includes('@') && !ref.includes('/')) {
    if (/^[A-Za-z0-9_-]{16,32}$/.test(ref)) {
      return fallbackName ? cleanSupervisorDisplayName(fallbackName) : '--';
    }
    return cleanSupervisorDisplayName(ref);
  }
  return fallbackName ? cleanSupervisorDisplayName(fallbackName) : '--';
}

export function resolveSupervisorDepartment(ref, fallbackDept = '') {
  const master = getSupervisorMasterRecord(ref);
  if (master && master.department && String(master.department).trim()) {
    return String(master.department).trim();
  }
  return fallbackDept || (typeof ref === 'object' ? ref.department : '') || '--';
}

export function resolveSupervisorPhoto(ref, fallbackPhoto = '') {
  const master = getSupervisorMasterRecord(ref);
  if (master && master.photoUrl && String(master.photoUrl).trim()) {
    return String(master.photoUrl).trim();
  }
  return fallbackPhoto || (typeof ref === 'object' ? ref.photoUrl : '') || '';
}

window.getSupervisorMasterRecord = getSupervisorMasterRecord;
window.resolveSupervisorProfile = resolveSupervisorProfile;
window.resolveSupervisorName = resolveSupervisorName;
window.resolveSupervisorDepartment = resolveSupervisorDepartment;
window.resolveSupervisorPhoto = resolveSupervisorPhoto;

// Toggle "Mở ngay" checkbox
window.toggleRoundOpenImmediately = function(openNow) {
  const dateInput = document.getElementById('round-open-date');
  const hourSelect = document.getElementById('round-open-hour');
  const minSelect = document.getElementById('round-open-minute');
  if (dateInput) {
    dateInput.disabled = !!openNow;
    if (openNow) {
      dateInput.removeAttribute('required');
      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      dateInput.value = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
    } else {
      dateInput.setAttribute('required', 'required');
    }
  }
  if (hourSelect) hourSelect.disabled = !!openNow;
  if (minSelect) minSelect.disabled = !!openNow;
};


// Removed legacy copyRoundLink. Now unified at ?x=

/**
 * IFA+ Graduation — App Logic & Firestore Integration
 * Version: v1.1.0 (Phase 2A Multi-Round Review Workflow)
 * Khoa Mỹ thuật Công nghiệp — Đại học Tôn Đức Thắng
 */


// Central Write Guard & Audit Logger for Exact Act-As Test Mode
export async function logImpersonationAudit(actionName, details = {}) {
  try {
    if (!state.impersonation) return;
    const realUser = getRealUser();
    const actor = getEffectiveActor();
    const roundId = details.roundId || actor.roundId || state.selectedRoundId || '';

    const auditPayload = {
      actorEmail: realUser?.email || '',
      by: realUser?.email || '',
      realAdminUid: realUser?.uid || '',
      realAdminEmail: realUser?.email || '',
      effectiveActorRole: actor.targetType || actor.roleLabel || '',
      effectiveActorId: actor.uid || '',
      effectiveActorEmail: actor.email || '',
      effectiveActorMssv: actor.studentMssv || '',
      roundId: roundId,
      action: actionName,
      targetPath: details.targetPath || '',
      timestamp: serverTimestamp(),
      performedViaImpersonation: true
    };

    // Asynchronously log to auditLogs collection
    await rawAddDoc(collection(db, 'auditLogs'), auditPayload).catch(e => {
      console.warn('[Impersonation Audit] Failed to save audit log:', e);
    });
  } catch (err) {
    console.warn('[Impersonation Audit] Error creating audit log:', err);
  }
}
window.logImpersonationAudit = logImpersonationAudit;

export function assertWriteAllowedForEffectiveActor(actionName = 'Thao tác', context = {}) {
  if (!state.impersonation) {
    return true; // Normal direct user / admin operation
  }

  // If in Act-As mode, verify system setting and real user authorization
  if (!state.allowImpersonation) {
    const msg = `[CHẾ ĐỘ ĐÓNG VAI] Tính năng đóng vai đang bị tắt trong Cài đặt hệ thống. Thao tác (${actionName}) bị chặn.`;
    if (typeof showToast === 'function') showToast(msg, 'warning', 6000);
    const err = new Error(msg);
    err.code = 'permission-denied-impersonation-disabled';
    throw err;
  }

  if (!state.realIsOwner) {
    const msg = `[CHẾ ĐỘ ĐÓNG VAI] Chỉ Chủ sở hữu hệ thống (Owner) mới được phép thực hiện thao tác trong chế độ đóng vai.`;
    if (typeof showToast === 'function') showToast(msg, 'error', 6000);
    const err = new Error(msg);
    err.code = 'permission-denied-impersonation-unauthorized';
    throw err;
  }

  // Audit log write operation
  logImpersonationAudit(actionName, context);
  return true;
}
window.assertWriteAllowedForEffectiveActor = assertWriteAllowedForEffectiveActor;
window.assertNotImpersonatingForWrite = assertWriteAllowedForEffectiveActor; // Backward compatibility alias

export async function setDoc(docRef, data, options) {
  assertWriteAllowedForEffectiveActor('setDoc', { targetPath: docRef?.path });
  return await rawSetDoc(docRef, data, options);
}

export async function updateDoc(docRef, ...args) {
  assertWriteAllowedForEffectiveActor('updateDoc', { targetPath: docRef?.path });
  return await rawUpdateDoc(docRef, ...args);
}

export async function addDoc(colRef, data) {
  assertWriteAllowedForEffectiveActor('addDoc', { targetPath: colRef?.path });
  return await rawAddDoc(colRef, data);
}

export async function deleteDoc(docRef) {
  assertWriteAllowedForEffectiveActor('deleteDoc', { targetPath: docRef?.path });
  return await rawDeleteDoc(docRef);
}

export function writeBatch(firestore) {
  assertWriteAllowedForEffectiveActor('writeBatch');
  const batch = rawWriteBatch(firestore);
  const origCommit = batch.commit.bind(batch);
  batch.commit = async function() {
    assertWriteAllowedForEffectiveActor('writeBatch.commit');
    return await origCommit();
  };
  return batch;
}

export class SafeBatchManager {
  constructor(firestore, maxOps = 400) {
    this.firestore = firestore;
    this.maxOps = maxOps;
    this.currentBatch = writeBatch(firestore);
    this.currentCount = 0;
    this.batches = [this.currentBatch];
  }

  _check() {
    if (this.currentCount >= this.maxOps) {
      this.currentBatch = writeBatch(this.firestore);
      this.batches.push(this.currentBatch);
      this.currentCount = 0;
    }
  }

  set(ref, data, options) {
    this._check();
    if (options) {
      this.currentBatch.set(ref, data, options);
    } else {
      this.currentBatch.set(ref, data);
    }
    this.currentCount++;
    return this;
  }

  update(ref, data) {
    this._check();
    this.currentBatch.update(ref, data);
    this.currentCount++;
    return this;
  }

  delete(ref) {
    this._check();
    this.currentBatch.delete(ref);
    this.currentCount++;
    return this;
  }

  async commit() {
    for (const b of this.batches) {
      await b.commit();
    }
  }
}

export async function runTransaction(firestore, updateFunction) {
  assertWriteAllowedForEffectiveActor('runTransaction');
  return await rawRunTransaction(firestore, updateFunction);
}

window.setDoc = setDoc;
window.updateDoc = updateDoc;
window.addDoc = addDoc;
window.deleteDoc = deleteDoc;
window.writeBatch = writeBatch;
window.SafeBatchManager = SafeBatchManager;
window.runTransaction = runTransaction;

// Auto-indexing helper for Visiting Supervisors with external Google accounts (e.g. Gmail)
export async function ensureVisitingSupervisorAuthIndex(userParam = null, supervisorProfile = null) {
  const targetUser = userParam || (typeof state !== 'undefined' && (state.realUser || state.user)) || (typeof auth !== 'undefined' ? auth?.currentUser : null);
  if (!targetUser || !targetUser.email) return null;

  const emailLower = String(targetUser.email).trim().toLowerCase();
  // Internal staff (@tdtu.edu.vn) and students (@student.tdtu.edu.vn) do not need auth indexing
  if (emailLower.endsWith('@tdtu.edu.vn') || emailLower.endsWith('@student.tdtu.edu.vn')) {
    return null;
  }

  try {
    let masterProfile = supervisorProfile;
    if (!masterProfile && typeof state !== 'undefined' && Array.isArray(state.supervisorsMaster)) {
      masterProfile = state.supervisorsMaster.find(s =>
        (s.email || '').toLowerCase().trim() === emailLower ||
        (Array.isArray(s.emails) && s.emails.some(e => (e || '').toLowerCase().trim() === emailLower)) ||
        (s.personalEmail && s.personalEmail.toLowerCase().trim() === emailLower)
      );
    }

    if (!masterProfile) {
      const q = query(collection(db, 'supervisorMaster'), where('email', '==', emailLower));
      const snap = await getDocs(q).catch(() => null);
      if (snap && !snap.empty) {
        masterProfile = { id: snap.docs[0].id, ...snap.docs[0].data() };
      }
    }

    if (masterProfile && masterProfile.id && masterProfile.id.toLowerCase() !== emailLower) {
      const indexRef = doc(db, 'supervisorMaster', emailLower);
      const indexSnap = await getDoc(indexRef).catch(() => null);
      if (!indexSnap || !indexSnap.exists()) {
        await rawSetDoc(indexRef, {
          isAuthIndex: true,
          supervisorId: masterProfile.id,
          email: emailLower,
          name: masterProfile.name || targetUser.displayName || '',
          employmentType: masterProfile.employmentType || 'adjunct',
          defaultQuota: masterProfile.defaultQuota || 5,
          active: masterProfile.active !== false,
          updatedAt: serverTimestamp()
        }, { merge: true });
        console.log('[Auth] Visiting supervisor index document created:', emailLower, '->', masterProfile.id);
      }
      return { indexCreated: true, supervisorId: masterProfile.id, email: emailLower };
    }
  } catch (err) {
    console.warn('[Auth] ensureVisitingSupervisorAuthIndex notice:', err);
  }
  return null;
}
window.ensureVisitingSupervisorAuthIndex = ensureVisitingSupervisorAuthIndex;



export const DEFAULT_PROJECT_TYPES = [
  "Nhà ở dân dụng",
  "Thương mại dịch vụ",
  "Cảnh quan",
  "Giáo dục / nghiên cứu",
  "Văn phòng",
  "Văn hóa / triển lãm / bảo tàng",
  "Resort / khách sạn",
  "F&B – Nhà hàng / Cafe / Bar / Pub",
  "Dịch vụ sức khỏe",
  "Bến tàu / bến xe",
  "Khác"
];




// 24H Date formatting helpers
// 24H Date formatting helpers (Strict Vietnamese DD/MM/YYYY & HH:mm)
export const fmt24h = d => {
  if (!d) return '--';
  const date = new Date(d);
  if (isNaN(date.getTime())) return '--';
  const pad = n => String(n).padStart(2, '0');
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const dd = pad(date.getDate());
  const MM = pad(date.getMonth() + 1);
  const yyyy = date.getFullYear();
  return `${dd}/${MM}/${yyyy} ${hh}:${mm}`;
};

export const fmtDateRange24h = (d1, d2) => {
  if (!d1 || !d2) return '--';
  const date1 = new Date(d1);
  const date2 = new Date(d2);
  if (isNaN(date1.getTime()) || isNaN(date2.getTime())) return '--';
  const pad = n => String(n).padStart(2, '0');
  const d1Str = `${pad(date1.getDate())}/${pad(date1.getMonth() + 1)}/${date1.getFullYear()}`;
  const t1Str = `${pad(date1.getHours())}:${pad(date1.getMinutes())}`;
  const d2Str = `${pad(date2.getDate())}/${pad(date2.getMonth() + 1)}/${date2.getFullYear()}`;
  const t2Str = `${pad(date2.getHours())}:${pad(date2.getMinutes())}`;
  if (d1Str === d2Str) {
    return `${d1Str} ${t1Str} → ${t2Str}`;
  }
  return `${d1Str} ${t1Str} → ${d2Str} ${t2Str}`;
};

window.copyRoundLink = async function(roundId, shortCode) {
  const r = (state.rounds || []).find(x => x.id === roundId);
  const code = r?.slug || r?.shortCode || shortCode || roundId;
  const link = `${window.location.origin}${window.location.pathname}?x=${encodeURIComponent(code)}`;
  await copyLinkWithFallback(link, 'liên kết đợt tốt nghiệp');
};


// --- STATE MANAGEMENT ---
export const state = {
  user: null,
  actualRole: 'student', // 'admin' | 'supervisor' | 'student'
  currentView: 'student', // 'admin' | 'supervisor' | 'student'
  role: 'student', // backward compatibility
  isAdmin: false,
  isSupervisor: false,
  isStudent: false,
  studentMssv: '',
  isEligible: false,

  // Impersonation / Act-As Test Mode State (v2.6.0-beta.1)
  realUser: null,
  realIsAdmin: false,
  realIsOwner: false,
  isOwner: false,
  impersonation: null, // { realUser, target, mode: 'read_only', startedAt }
  allowImpersonation: false,
  impersonateCandidates: [],
  impersonateFilterRound: 'all',
  impersonateFilterRole: 'all',
  impersonateSearchQuery: '',

  // Active Data
  rounds: [],
  roundsLoaded: false,
  selectedRoundId: null,
  activeRound: null,
  projectTypes: DEFAULT_PROJECT_TYPES.map((name, idx) => ({ id: 'default_' + (idx + 1), name, order: idx + 1, active: true })),
  supervisorsMaster: [],
  facultyStudents: [],
  facultyStudentsMap: new Map(),
  roundSupervisors: [],
  eligibleStudents: [],
  eligibleStudentDetails: null,
  myRegistration: null,
  myOfficialAssignment: null,
  studentSelfProfile: null,

  // Registration Flow State
  currentStep: 1,
  wizardRank: 1,
  selectedPreferences: [], // [{ rank: 1, supervisorId, supervisorName, photoUrl, department }]

  // Preview Mode
  isPreviewMode: false,
  previewMssv: '',

  // Excel Staging
  assignmentImportPreview: [],
  excelStaging: [],

  // Phase 2A: Supervisor Review State
  supervisorDecisions: {}, // { [studentId]: 'selected' | 'not_selected' }
  supervisorCandidates: [],
  supervisorAcceptedStudents: [],
  supervisorRoundProgress: {},
  supervisorTab: 'review',

  // Phase 2A: Admin Review State
  adminReviewData: {
    supervisors: [],
    registrations: [],
    decisions: [],
    eligible: [],
    officialAssignments: [],
    assignmentDrafts: []
  },
  inspectingSupervisorId: null,
  manualAssignStudentId: null
};

window.state = state;

let app, auth, db, storage;
let countdownInterval = null;

// --- LOADING OVERLAY HELPERS ---
export function showLoading(msg = 'Đang tải dữ liệu...') {
  const overlay = document.getElementById('app-loading-overlay');
  const msgEl = document.getElementById('app-loading-msg');
  const spinner = document.getElementById('app-loading-spinner');
  if (spinner) spinner.classList.remove('hidden');
  if (msgEl) msgEl.textContent = msg;
  if (overlay) {
    overlay.classList.remove('hidden', 'opacity-0', 'pointer-events-none');
  }
}

export function hideLoading() {
  if (typeof window !== 'undefined' && window.__appLoadWatchdog) {
    clearTimeout(window.__appLoadWatchdog);
    window.__appLoadWatchdog = null;
  }
  const overlay = document.getElementById('app-loading-overlay');
  if (overlay) {
    overlay.classList.add('opacity-0', 'pointer-events-none');
    setTimeout(() => {
      overlay.classList.add('hidden');
      const spinner = document.getElementById('app-loading-spinner');
      if (spinner) spinner.classList.remove('hidden');
      const msgEl = document.getElementById('app-loading-msg');
      if (msgEl) msgEl.textContent = 'Đang tải dữ liệu...';
    }, 300);
  }
}




// --- INITIALIZATION ---
function renderEmulatorModeBanner() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('emulator-mode-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'emulator-mode-banner';
  banner.className = 'w-full bg-amber-500 text-slate-900 px-4 py-2 text-xs md:text-sm font-semibold flex items-center justify-between shadow-md sticky top-0 z-[99999] border-b border-amber-600';
  banner.innerHTML = `
    <div class="flex items-center gap-2">
      <span class="inline-block animate-pulse text-base">⚡</span>
      <span><strong>CHẾ ĐỘ LOCAL EMULATOR ĐỘC LẬP:</strong> Firestore: <code>127.0.0.1:8088</code> | Auth: <code>127.0.0.1:9099</code> | <span class="text-amber-950 font-normal">Dữ liệu thử nghiệm hoàn toàn cô lập, không ảnh hưởng Production.</span></span>
    </div>
    <div class="flex items-center gap-2">
      <a href="?emulator=false" class="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs transition font-medium" onclick="try{localStorage.removeItem('IFA_USE_EMULATOR');}catch(_){}">Tắt Emulator</a>
    </div>
  `;
  document.body.prepend(banner);
}

async function initFirebase() {
  const config = {
    apiKey: "AIzaSyBwpZyNyskZ1OJ6tDvh249aeH70MLtO1iI",
    authDomain: "ifa-graduation.firebaseapp.com",
    projectId: "ifa-graduation",
    storageBucket: "ifa-graduation.firebasestorage.app",
    messagingSenderId: "38525030677",
    appId: "1:38525030677:web:2180f20ae9c0cadf63991c",
    measurementId: "G-HJEH0T842C"
  };
  app = getApps().length > 0 ? getApp() : initializeApp(config);
  auth = getAuth(app);
  db = getFirestore(app);

  // STRICT LOCAL EMULATOR CONNECTION GUARD
  // Only connects when explicitly enabled on localhost/127.0.0.1
  if (typeof window !== 'undefined') {
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const params = new URLSearchParams(window.location.search);
    const emuParam = params.get('emulator');
    if (emuParam === 'true' || emuParam === '1') {
      try { localStorage.setItem('IFA_USE_EMULATOR', 'true'); } catch (_) {}
    } else if (emuParam === 'false' || emuParam === '0') {
      try { localStorage.removeItem('IFA_USE_EMULATOR'); } catch (_) {}
    }
    const hasEmuFlag = (emuParam === 'true' || emuParam === '1') || 
      (typeof localStorage !== 'undefined' && localStorage.getItem('IFA_USE_EMULATOR') === 'true');

    if (isLocal && hasEmuFlag && !window.__EMULATOR_CONNECTED__) {
      window.__EMULATOR_CONNECTED__ = true;
      try {
        connectFirestoreEmulator(db, '127.0.0.1', 8088);
        connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
        console.warn('⚡ [IFA LOCAL TEST] Successfully connected to Firestore (127.0.0.1:8088) & Auth (127.0.0.1:9099) Emulator.');
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', renderEmulatorModeBanner);
        } else {
          renderEmulatorModeBanner();
        }
      } catch (err) {
        console.error('Error connecting to Firebase Emulators:', err);
      }
    }
  }

  try {
    storage = getStorage(app);
  } catch (e) {
    console.warn('Firebase Storage initialization notice:', e);
  }
}





// Expose core utilities to global window
window.showLoading = showLoading;
window.hideLoading = hideLoading;
window.fmt24h = fmt24h;
window.fmtDateRange24h = fmtDateRange24h;
window.DEFAULT_PROJECT_TYPES = DEFAULT_PROJECT_TYPES;
window.initFirebase = initFirebase;
window.unsubscribeSettings = null;

if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'auth', { get: () => auth, set: (v) => { auth = v; }, configurable: true });
  Object.defineProperty(window, 'db', { get: () => db, set: (v) => { db = v; }, configurable: true });
  Object.defineProperty(window, 'app', { get: () => app, set: (v) => { app = v; }, configurable: true });
  Object.defineProperty(window, 'storage', { get: () => storage, set: (v) => { storage = v; }, configurable: true });
}

// --- SUBMODULE WINDOW BRIDGE ---
if (typeof window !== 'undefined') {
  if (typeof getCurrentPortal !== 'undefined') window.getCurrentPortal = getCurrentPortal;
  if (typeof updateModalLayer !== 'undefined') window.updateModalLayer = updateModalLayer;
  if (typeof watchModalLayers !== 'undefined') window.watchModalLayers = watchModalLayers;
  if (typeof copyLinkWithFallback !== 'undefined') window.copyLinkWithFallback = copyLinkWithFallback;
  if (typeof getSupervisorId !== 'undefined') window.getSupervisorId = getSupervisorId;
  if (typeof logImpersonationAudit !== 'undefined') window.logImpersonationAudit = logImpersonationAudit;
  if (typeof assertWriteAllowedForEffectiveActor !== 'undefined') window.assertWriteAllowedForEffectiveActor = assertWriteAllowedForEffectiveActor;
  if (typeof setDoc !== 'undefined') window.setDoc = setDoc;
  if (typeof updateDoc !== 'undefined') window.updateDoc = updateDoc;
  if (typeof addDoc !== 'undefined') window.addDoc = addDoc;
  if (typeof deleteDoc !== 'undefined') window.deleteDoc = deleteDoc;
  if (typeof writeBatch !== 'undefined') window.writeBatch = writeBatch;
  if (typeof runTransaction !== 'undefined') window.runTransaction = runTransaction;
  if (typeof showLoading !== 'undefined') window.showLoading = showLoading;
  if (typeof hideLoading !== 'undefined') window.hideLoading = hideLoading;
  if (typeof initFirebase !== 'undefined') window.initFirebase = initFirebase;
  if (typeof removeToast !== 'undefined') window.removeToast = removeToast;
  if (typeof cleanup !== 'undefined') window.cleanup = cleanup;
  if (typeof close !== 'undefined') window.close = close;
  if (typeof onKeyDown !== 'undefined') window.onKeyDown = onKeyDown;
  if (typeof pad !== 'undefined') window.pad = pad;
  if (typeof fmt24h !== 'undefined') window.fmt24h = fmt24h;
  if (typeof fmtDateRange24h !== 'undefined') window.fmtDateRange24h = fmtDateRange24h;
}

// --- OFFICIAL SUPERVISORS & ASSIGNMENT DOMAIN HELPERS ---
export function getOfficialSupervisors(reg) {
  if (!reg) return [];
  let officials = [];
  if (Array.isArray(reg.officialSupervisors) && reg.officialSupervisors.length > 0) {
    officials = reg.officialSupervisors;
  } else if (Array.isArray(reg.supervisors) && reg.supervisors.length > 0) {
    officials = reg.supervisors;
  } else {
    const primaryId = reg.acceptedSupervisorId || reg.finalSupervisorId;
    if (primaryId) {
      officials = [{
        supervisorId: primaryId,
        supervisorName: reg.acceptedSupervisorName || '',
        source: 'preference',
        role: 'primary',
        addedAt: reg.acceptedAt || reg.updatedAt || new Date().toISOString()
      }];
    }
  }
  return officials.map(item => {
    const supId = item.supervisorId || item.id;
    const supEmail = item.supervisorEmail || item.email;
    const resolvedName = resolveSupervisorName(supId || supEmail, item.supervisorName);
    const profile = resolveSupervisorProfile(supId || supEmail, item);
    return {
      ...item,
      supervisorName: resolvedName || item.supervisorName || '',
      supervisorEmail: profile?.email || item.supervisorEmail || item.email || '',
      photoUrl: profile?.photoUrl || item.photoUrl || ''
    };
  });
}

export function normalizeOfficialAssignment(assignment, registration = null) {
  if (!assignment && !registration) return null;
  const source = assignment || {};
  const legacy = registration || {};
  const rawSupervisors = Array.isArray(source.supervisors) && source.supervisors.length > 0
    ? source.supervisors
    : getOfficialSupervisors(legacy);
  const supervisors = rawSupervisors.map(item => {
    const supId = item.supervisorId || item.id;
    const supEmail = item.supervisorEmail || item.email;
    const resolvedName = resolveSupervisorName(supId || supEmail, item.supervisorName);
    const profile = resolveSupervisorProfile(supId || supEmail, item);
    return {
      ...item,
      supervisorName: resolvedName || item.supervisorName || '',
      supervisorEmail: profile?.email || item.supervisorEmail || item.email || '',
      photoUrl: profile?.photoUrl || item.photoUrl || ''
    };
  });
  const primary = supervisors.find(s => s.role === 'primary') || supervisors[0] || null;
  const acceptedSupId = source.acceptedSupervisorId || primary?.supervisorId || legacy.acceptedSupervisorId || '';
  const acceptedSupName = resolveSupervisorName(acceptedSupId, source.acceptedSupervisorName || primary?.supervisorName || legacy.acceptedSupervisorName || '');
  return {
    ...legacy,
    ...source,
    studentId: source.studentId || legacy.studentId || source.id || legacy.id || '',
    studentName: source.studentName || legacy.studentName || '',
    email: source.studentEmail || source.email || legacy.email || '',
    topicTitle: legacy.topicTitle || source.topicTitle || '',
    projectType: legacy.projectType || source.projectType || '',
    supervisors: supervisors,
    officialSupervisors: supervisors,
    acceptedSupervisorId: acceptedSupId,
    acceptedSupervisorName: acceptedSupName,
    acceptedRank: source.acceptedRank || legacy.acceptedRank || 'manual',
    className: (typeof window !== 'undefined' && typeof window.resolveStudentProfile === 'function')
      ? (window.resolveStudentProfile(source.studentId || legacy.studentId || source.id || legacy.id, { assignment: source, registration: legacy })?.className || '')
      : (source.className || source.studentClass || source.currentClass || legacy.currentClass || legacy.className || legacy.studentClass || ''),
    studentClass: (typeof window !== 'undefined' && typeof window.resolveStudentProfile === 'function')
      ? (window.resolveStudentProfile(source.studentId || legacy.studentId || source.id || legacy.id, { assignment: source, registration: legacy })?.className || '')
      : (source.className || source.studentClass || source.currentClass || legacy.currentClass || legacy.className || legacy.studentClass || ''),
    currentClass: (typeof window !== 'undefined' && typeof window.resolveStudentProfile === 'function')
      ? (window.resolveStudentProfile(source.studentId || legacy.studentId || source.id || legacy.id, { assignment: source, registration: legacy })?.className || '')
      : (source.className || source.studentClass || source.currentClass || legacy.currentClass || legacy.className || legacy.studentClass || ''),
    classDisplay: (typeof window !== 'undefined' && typeof window.resolveStudentProfile === 'function')
      ? (window.resolveStudentProfile(source.studentId || legacy.studentId || source.id || legacy.id, { assignment: source, registration: legacy })?.classDisplay || 'Chưa có dữ liệu lớp')
      : (source.className || source.studentClass || source.currentClass || legacy.currentClass || legacy.className || legacy.studentClass || 'Chưa có dữ liệu lớp'),
    reviewStatus: supervisors.length > 0 ? 'manually_assigned' : (legacy.reviewStatus || 'unassigned'),
    assignmentStatus: source.assignmentStatus || (legacy.reviewStatus === 'accepted' || legacy.reviewStatus === 'manually_assigned' ? 'published' : '')
  };
}

export function getStudentSupervisorName(reg, fallback = '') {
  if (!reg) return fallback;
  const cleanName = (raw) => {
    const c = String(raw || '').replace(/^GVHD:\s*/i, '').trim();
    return (!c || /chưa phân công|admin nhập|quản trị viên/i.test(c)) ? '' : c;
  };
  const officials = getOfficialSupervisors(reg);
  if (officials.length > 0) {
    const joined = officials
      .map(o => o.supervisorName || o.name || o.fullName)
      .filter(Boolean)
      .join('; ');
    const cleaned = cleanName(joined);
    if (cleaned) return cleaned;
  }
  const direct = cleanName(
    reg.acceptedSupervisorName
    || reg.assignedSupervisorName
    || reg.supervisorName
    || reg.finalSupervisorName
    || reg.officialSupervisor?.supervisorName
    || reg.officialSupervisor?.name
    || reg.officialSupervisor?.fullName
    || ''
  );
  return direct || fallback;
}

export async function resolveStudentSupervisorName(roundId, studentId, localRecord = null) {
  const fromLocal = getStudentSupervisorName(localRecord, '');
  if (fromLocal) return fromLocal;
  const sid = String(studentId || '').trim();
  if (!sid) return '';
  const targetRound = (state?.rounds || []).find(r => r.id === roundId);
  const pools = [
    state?.adminReviewData?.roundId === roundId ? state.adminReviewData.officialAssignments : null,
    targetRound?.officialAssignments,
    state?.councilStudentsByRound?.[roundId],
    targetRound?.registrations,
    targetRound?.eligibleStudents
  ].filter(Array.isArray);
  for (const pool of pools) {
    const match = pool.find(item => String(item?.studentId || item?.mssv || item?.id || '').trim() === sid);
    const n = getStudentSupervisorName(match, '');
    if (n) return n;
  }
  if (!roundId) return '';
  try {
    const offSnap = await getDoc(doc(db, 'graduationRounds', roundId, 'officialAssignments', sid)).catch(() => null);
    if (offSnap && offSnap.exists()) {
      const n = getStudentSupervisorName(offSnap.data(), '');
      if (n) return n;
    }
    const draftSnap = await getDoc(doc(db, 'graduationRounds', roundId, 'assignmentDrafts', sid)).catch(() => null);
    if (draftSnap && draftSnap.exists()) {
      const n = getStudentSupervisorName(draftSnap.data(), '');
      if (n) return n;
    }
  } catch (e) {}
  return '';
}

export function getSupervisorAssignmentMode(round = state?.activeRound) {
  return round?.supervisorAssignmentMode === 'direct_assignment'
    ? 'direct_assignment'
    : 'student_preference';
}

export function isDirectSupervisorAssignment(round = state?.activeRound) {
  return getSupervisorAssignmentMode(round) === 'direct_assignment';
}

export function shouldSkipStudentSupervisorPreference(round = state?.activeRound) {
  return isDirectSupervisorAssignment(round)
    || state.myOfficialAssignment?.assignmentStatus === 'published';
}

if (typeof window !== 'undefined') {
  window.getOfficialSupervisors = getOfficialSupervisors;
  window.getStudentSupervisorName = getStudentSupervisorName;
  window.resolveStudentSupervisorName = resolveStudentSupervisorName;
  window.normalizeOfficialAssignment = normalizeOfficialAssignment;
  window.getSupervisorAssignmentMode = getSupervisorAssignmentMode;
  window.isDirectSupervisorAssignment = isDirectSupervisorAssignment;
  window.shouldSkipStudentSupervisorPreference = shouldSkipStudentSupervisorPreference;
  if (!window.refreshRoundCardMetrics) window.refreshRoundCardMetrics = async () => {};
}

// --- TIMELINE EVENT & COLOR DOMAIN HELPERS ---
export const ROUND_WEEK_EVENT_COLORS = [
  ['#dc2626', 'Đỏ'], ['#ea580c', 'Cam'], ['#d97706', 'Hổ phách'], ['#ca8a04', 'Vàng'],
  ['#65a30d', 'Xanh lá nhạt'], ['#16a34a', 'Xanh lá'], ['#0f766e', 'Xanh ngọc'], ['#0891b2', 'Xanh cyan'],
  ['#2563eb', 'Xanh dương'], ['#4f46e5', 'Chàm'], ['#7e22ce', 'Tím'], ['#db2777', 'Hồng']
];

export function normalizeRoundWeekEventColor(value) {
  const color = String(value || '').trim();
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '#2563eb';
}

export function getRoundWeekEventRange(event = {}) {
  const fallback = Math.max(0, Math.min(6, Number(event.dayIndex) || 0));
  let startDayIndex = Number.isInteger(Number(event.startDayIndex))
    ? Math.max(0, Math.min(6, Number(event.startDayIndex)))
    : fallback;
  let endDayIndex = Number.isInteger(Number(event.endDayIndex))
    ? Math.max(0, Math.min(6, Number(event.endDayIndex)))
    : startDayIndex;
  if (endDayIndex < startDayIndex) [startDayIndex, endDayIndex] = [endDayIndex, startDayIndex];
  return { startDayIndex, endDayIndex };
}

export function roundWeekEventOccursOnDay(event, day) {
  if (!event || !day) return false;
  if (event.startDate && event.endDate && day.key) {
    return day.key >= event.startDate && day.key <= event.endDate;
  }
  const { startDayIndex, endDayIndex } = getRoundWeekEventRange(event);
  return day.dayIndex >= startDayIndex && day.dayIndex <= endDayIndex;
}

// A dated event belongs to the calendar week containing its date, regardless of
// the week card where an older record was originally stored.
export function getRoundManualEventsForWeek(configs = [], weekNumber, days = []) {
  const first = days[0]?.key;
  const last = days[6]?.key;
  return configs.flatMap(config => (Array.isArray(config?.events) ? config.events : []).map((event, index) => {
    const sourceWeek = Number(config.week);
    const startDayIndex = Math.max(0, Math.min(6, Number(event.startDayIndex ?? event.dayIndex) || 0));
    const endDayIndex = Math.max(startDayIndex, Math.min(6, Number(event.endDayIndex ?? startDayIndex) || 0));
    const startDate = event.startDate || event.date || (sourceWeek === weekNumber ? days[startDayIndex]?.key : '');
    const endDate = event.endDate || event.date || (sourceWeek === weekNumber ? days[endDayIndex]?.key : startDate);
    const dated = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate);
    if (dated ? !(startDate <= last && endDate >= first) : sourceWeek !== weekNumber) return null;
    return { id: event.id || `legacy-${sourceWeek}-${index}`, sourceWeek,
      title: String(event.title || event.name || '').trim(), dayIndex: startDayIndex,
      startDayIndex, endDayIndex, date: startDate, startDate, endDate,
      color: normalizeRoundWeekEventColor(event.color) };
  })).filter(event => event?.title);
}

export function distinguishOverlappingTimelineEvents(events = [], days = []) {
  if (!Array.isArray(events)) return [];
  const assigned = [];
  return events.map(event => {
    const occupied = new Set(assigned.filter(previous => (days || []).some(day =>
      roundWeekEventOccursOnDay(event, day) && roundWeekEventOccursOnDay(previous, day)
    )).map(previous => previous.displayColor));
    const preferred = normalizeRoundWeekEventColor(event.color);
    const displayColor = occupied.has(preferred)
      ? (ROUND_WEEK_EVENT_COLORS.find(([color]) => !occupied.has(color))?.[0] || preferred)
      : preferred;
    const colored = { ...event, displayColor };
    assigned.push(colored);
    return colored;
  });
}

if (typeof window !== 'undefined') {
  window.ROUND_WEEK_EVENT_COLORS = ROUND_WEEK_EVENT_COLORS;
  window.normalizeRoundWeekEventColor = normalizeRoundWeekEventColor;
  window.getRoundWeekEventRange = getRoundWeekEventRange;
  window.roundWeekEventOccursOnDay = roundWeekEventOccursOnDay;
  window.getRoundManualEventsForWeek = getRoundManualEventsForWeek;
  window.distinguishOverlappingTimelineEvents = distinguishOverlappingTimelineEvents;
}

export function getRoundTimelineDefaultTitle(weekNum) {
  const n = Number(weekNum);
  if (n === 13) return 'Nộp Sơ khảo';
  if (n === 14) return 'Bảo vệ Tốt nghiệp';
  if (n === 15) return 'Tổng kết & Kết quả';
  if (n > 15) return 'Mốc ' + n;
  return 'Tuần ' + n;
}

export function resolveRoundWeekTitle(weekNum, customTitle) {
  const n = Number(weekNum);
  const trimmed = String(customTitle || '').trim();
  if (trimmed && !/^Tuần\s+\d+$/i.test(trimmed)) {
    return trimmed;
  }
  if (n > 12) {
    if (!trimmed || /^Tuần\s+\d+$/i.test(trimmed)) {
      return getRoundTimelineDefaultTitle(n);
    }
  }
  return trimmed || ('Tuần ' + n);
}

if (typeof window !== 'undefined') {
  window.getRoundTimelineDefaultTitle = getRoundTimelineDefaultTitle;
  window.resolveRoundWeekTitle = resolveRoundWeekTitle;
}

// --- PLANNING & ACTIVITIES DOMAIN HELPERS ---
export const ACTIVITY_TYPES = {
  announcement: { label: 'Thông báo', icon: '📢', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  submission: { label: 'Nộp bài', icon: '📥', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  review: { label: 'Duyệt hội đồng', icon: '📋', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  preliminary: { label: 'Sơ khảo', icon: '🔍', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  thesis: { label: 'Chấm thuyết minh', icon: '📖', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  defense: { label: 'Bảo vệ', icon: '🎓', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  other: { label: 'Khác', icon: '📌', color: 'bg-slate-100 text-slate-700 border-slate-200' }
};

export function isActivityPublished(activity) {
  if (!activity) return false;
  if (activity.publicationStatus) return activity.publicationStatus === 'published';
  return activity.visibility !== false;
}

if (typeof window !== 'undefined') {
  window.ACTIVITY_TYPES = ACTIVITY_TYPES;
  window.isActivityPublished = isActivityPublished;
}
