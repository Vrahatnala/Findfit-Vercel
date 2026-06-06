import { auth, db } from "./firebase-config.js";
import {
  onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, addDoc, setDoc,
  updateDoc, deleteDoc, onSnapshot, orderBy, query, where,
  serverTimestamp, arrayUnion, arrayRemove, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
 
// ─── STATE ───────────────────────────────────────────────────────
let currentUser       = null;
let currentUserData   = null;
let allCommunities    = [];     // raw array for filtering
let inviteList        = [];     // { uid, name, photo, isPro, role: 'member'|'admin' }
let activeManageId    = null;   // community currently being managed
let unsubRequests     = null;
 
// ─── COLORS ──────────────────────────────────────────────────────
const COLORS = ['color-1','color-2','color-3','color-4','color-5','color-6'];
function colorClass(id) {
  let h = 0; for (let c of id) h = (h * 31 + c.charCodeAt(0)) & 0xFFFFFF;
  return COLORS[Math.abs(h) % COLORS.length];
}
 
// ─── AUTH ─────────────────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = '../index.html'; return; }
  currentUser = user;
  const snap = await getDoc(doc(db, "users", user.uid));
  if (snap.exists()) currentUserData = snap.data();
 
  // Show create button only for Pro
  if (currentUserData?.isPro) {
    document.getElementById('createCommunityBtn').style.display = 'block';
  }
 
  await loadAllCommunities();
});
 
// ─── LOAD ALL COMMUNITIES ─────────────────────────────────────────
async function loadAllCommunities() {
  document.getElementById('loadingAll').style.display = 'block';
  document.getElementById('allCommunitiesGrid').innerHTML = '';
 
  try {
    const snap = await getDocs(collection(db, "communities"));
    allCommunities = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderAllCommunities(allCommunities);
    renderMyCommunities(allCommunities);
    updateMineBadge(allCommunities);
  } catch (err) {
    showToast('Gagal memuat komunitas', 'error');
    console.error(err);
  } finally {
    document.getElementById('loadingAll').style.display = 'none';
  }
}
 
// ─── RENDER: SEMUA KOMUNITAS ─────────────────────────────────────
function renderAllCommunities(list) {
  const grid = document.getElementById('allCommunitiesGrid');
  grid.innerHTML = '';
 
  if (!list.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🏟️</div>
        <h3>Belum ada komunitas</h3>
        <p>Jadilah yang pertama membuat komunitas!</p>
      </div>`;
    return;
  }
 
  list.forEach(c => grid.appendChild(buildCard(c)));
}
 
// ─── RENDER: KOMUNITAS SAYA ───────────────────────────────────────
function renderMyCommunities(list) {
  const grid = document.getElementById('myCommunitiesGrid');
  const mine = list.filter(c =>
    (c.members || []).includes(currentUser.uid) ||
    c.createdBy === currentUser.uid
  );
  grid.innerHTML = '';
 
  if (!mine.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👥</div>
        <h3>Kamu belum bergabung komunitas</h3>
        <p>Jelajahi dan bergabung dengan komunitas olahraga favoritmu!</p>
      </div>`;
    return;
  }
 
  mine.forEach(c => grid.appendChild(buildCard(c)));
}
 
// ─── BUILD CARD ───────────────────────────────────────────────────
function buildCard(c) {
  const uid       = currentUser.uid;
  const members   = c.members   || [];
  const admins    = c.admins    || [];
  const isMember  = members.includes(uid);
  const isCreator = c.createdBy === uid;
  const isAdmin   = admins.includes(uid);
  const canManage = isCreator || isAdmin;
  const isFull    = c.maxMembers && members.length >= c.maxMembers;
  const isPrivate = c.type === 'private';
 
  const card = document.createElement('div');
  card.className = 'community-card';
 
  // Pending request check stored in dataset via data attribute
  const hasPendingAttr = c._hasPending ? 'true' : 'false';
 
  card.innerHTML = `
    <div class="card-top">
      <div class="community-icon ${colorClass(c.id)}">${c.name.charAt(0).toUpperCase()}</div>
      <div class="card-info">
        <h3>${escapeHtml(c.name)}</h3>
        <div class="card-tags">
          <span class="tag-sport">${escapeHtml(c.sport || '')}</span>
          <span class="tag-type ${isPrivate ? 'private' : 'public'}">
            ${isPrivate ? '🔒 Private' : '🌐 Publik'}
          </span>
          ${isCreator ? '<span class="tag-sport" style="background:#fff0a0;color:#7d5c00">👑 Creator</span>' : ''}
          ${isAdmin && !isCreator ? '<span class="tag-sport" style="background:#ffd84d;color:#5c4300">⭐ Admin</span>' : ''}
        </div>
        <div class="card-stats">
          <span>👥 ${members.length}${c.maxMembers ? '/'+c.maxMembers : ''} anggota</span>
        </div>
      </div>
    </div>
    ${c.description ? `<div class="card-desc">${escapeHtml(c.description)}</div>` : ''}
    <div class="card-footer" id="footer-${c.id}">
      ${buildFooterButtons(c, uid, isMember, isCreator, isAdmin, isFull, isPrivate)}
    </div>
  `;
 
  return card;
}
 
function buildFooterButtons(c, uid, isMember, isCreator, isAdmin, isFull, isPrivate) {
  const canManage = isCreator || isAdmin;
  let html = '';
 
  if (isMember || isCreator) {
    // Chat button → redirect to chat.html with community param
    html += `<button class="card-footer button btn-chat" onclick="goToChat('${c.id}','${escapeHtml(c.name)}')">💬 Chat</button>`;
 
    if (canManage) {
      html += `<button class="card-footer button btn-manage" onclick="openManageModal('${c.id}')">⚙️ Kelola</button>`;
    } else {
      html += `<button class="card-footer button btn-leave" onclick="leaveCommunity('${c.id}','${escapeHtml(c.name)}')">Keluar</button>`;
    }
  } else {
    // Not a member
    html += `<button class="card-footer button btn-view" onclick="openDetailModal('${c.id}')">👁 Lihat</button>`;
 
    if (isPrivate) {
      html += `<button class="card-footer button btn-join" style="background:#aaa;cursor:default">🔒 Hanya Undangan</button>`;
    } else if (isFull) {
      html += `<button class="card-footer button btn-full" disabled>Penuh</button>`;
    } else {
      html += `<button class="card-footer button btn-join" onclick="joinCommunity('${c.id}','${escapeHtml(c.name)}')">+ Bergabung</button>`;
    }
  }
 
  return html;
}
 
// ─── UPDATE MINE BADGE ────────────────────────────────────────────
function updateMineBadge(list) {
  const mine = list.filter(c =>
    (c.members || []).includes(currentUser.uid) || c.createdBy === currentUser.uid
  ).length;
  const badge = document.getElementById('mineCount');
  if (mine > 0) { badge.textContent = mine; badge.style.display = 'inline-flex'; }
  else badge.style.display = 'none';
}
 
// ─── FILTER ───────────────────────────────────────────────────────
window.filterCommunities = function() {
  const q     = document.getElementById('searchInput').value.toLowerCase();
  const sport = document.getElementById('sportFilter').value;
  const type  = document.getElementById('typeFilter').value;
 
  const filtered = allCommunities.filter(c => {
    const matchQ     = !q || c.name.toLowerCase().includes(q) || (c.description||'').toLowerCase().includes(q);
    const matchSport = !sport || c.sport === sport;
    const matchType  = !type  || (c.type || 'public') === type;
    return matchQ && matchSport && matchType;
  });
 
  const activeTab = document.querySelector('.tab-page.active').id;
  if (activeTab === 'page-all') {
    renderAllCommunities(filtered);
  } else {
    const mine = filtered.filter(c =>
      (c.members || []).includes(currentUser.uid) || c.createdBy === currentUser.uid
    );
    renderMyCommunities(mine.length ? mine : filtered);
  }
};
 
// ─── SWITCH TAB ───────────────────────────────────────────────────
window.switchTab = function(tab) {
  document.querySelectorAll('.tab-page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('page-' + tab).classList.add('active');
  document.getElementById('tab-'  + tab).classList.add('active');
};
 
// ─── JOIN (PUBLIC) ────────────────────────────────────────────────
window.joinCommunity = async function(communityId, communityName) {
  try {
    const ref = doc(db, "communities", communityId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
 
    const c = snap.data();
    if (c.maxMembers && (c.members||[]).length >= c.maxMembers) {
      showToast('Komunitas sudah penuh!', 'error'); return;
    }
 
    await updateDoc(ref, { members: arrayUnion(currentUser.uid) });
    showToast(`Berhasil bergabung ke ${communityName}! 🎉`, 'success');
    await loadAllCommunities();
  } catch (err) {
    showToast('Gagal bergabung: ' + err.message, 'error');
  }
};
 
// ─── LEAVE ────────────────────────────────────────────────────────
window.leaveCommunity = async function(communityId, communityName) {
  if (!confirm(`Keluar dari komunitas "${communityName}"?`)) return;
  try {
    await updateDoc(doc(db, "communities", communityId), {
      members: arrayRemove(currentUser.uid),
      admins:  arrayRemove(currentUser.uid)
    });
    showToast(`Kamu keluar dari ${communityName}`, 'success');
    await loadAllCommunities();
  } catch (err) {
    showToast('Gagal keluar: ' + err.message, 'error');
  }
};
 
// ─── GO TO CHAT ───────────────────────────────────────────────────
window.goToChat = function(communityId, communityName) {
  // Pass community ID via localStorage then go to chat
  localStorage.setItem('openCommunityChat', communityId);
  localStorage.setItem('openCommunityChatName', communityName);
  window.location.href = 'chat.html';
};
 
// ─── DETAIL MODAL ─────────────────────────────────────────────────
window.openDetailModal = async function(communityId) {
  const snap = await getDoc(doc(db, "communities", communityId));
  if (!snap.exists()) return;
 
  const c = { id: snap.id, ...snap.data() };
  const members = c.members || [];
  const isPrivate = c.type === 'private';
 
  document.getElementById('detailAvatar').textContent = c.name.charAt(0).toUpperCase();
  document.getElementById('detailAvatar').className = `detail-avatar ${colorClass(c.id)}`;
  document.getElementById('detailName').textContent = c.name;
  document.getElementById('detailMeta').textContent = `${c.sport} • ${members.length} anggota`;
 
  const isFull = c.maxMembers && members.length >= c.maxMembers;
 
  let joinBtn = '';
  if (isPrivate) {
    joinBtn = `<button style="flex:1;padding:13px;border:none;border-radius:14px;background:#aaa;color:white;font-family:'DM Sans',sans-serif;font-size:14px;font-weight:700;cursor:default;">🔒 Hanya Undangan</button>`;
  } else if (isFull) {
    joinBtn = `<button style="flex:1;padding:13px;border:none;border-radius:14px;background:#eee;color:#999;font-family:'DM Sans',sans-serif;font-size:14px;font-weight:700;">Komunitas Penuh</button>`;
  } else {
    joinBtn = `<button class="btn-primary" style="flex:1" onclick="joinCommunity('${c.id}','${escapeHtml(c.name)}');closeDetailModal()">+ Bergabung Sekarang</button>`;
  }
 
  document.getElementById('detailBody').innerHTML = `
    ${c.description ? `<p class="detail-desc">${escapeHtml(c.description)}</p>` : ''}
    <div class="detail-stats">
      <div class="stat-box">
        <div class="stat-num">${members.length}</div>
        <div class="stat-label">Anggota</div>
      </div>
      <div class="stat-box">
        <div class="stat-num">${c.maxMembers || '∞'}</div>
        <div class="stat-label">Maks. Anggota</div>
      </div>
      <div class="stat-box">
        <div class="stat-num">${isPrivate ? '🔒' : '🌐'}</div>
        <div class="stat-label">${isPrivate ? 'Private' : 'Publik'}</div>
      </div>
    </div>
    <div class="detail-actions">
      ${joinBtn}
      <button class="btn-ghost" style="flex:0.5" onclick="closeDetailModal()">Tutup</button>
    </div>
  `;
 
  document.getElementById('detailModal').classList.add('open');
};
 
window.closeDetailModal = function() {
  document.getElementById('detailModal').classList.remove('open');
};
 
// ─── MANAGE MODAL ─────────────────────────────────────────────────
window.openManageModal = async function(communityId) {
  activeManageId = communityId;
  const snap = await getDoc(doc(db, "communities", communityId));
  if (!snap.exists()) return;
 
  const c = { id: snap.id, ...snap.data() };
  const isCreator = c.createdBy === currentUser.uid;
 
  // Show delete button only for creator
  document.getElementById('deleteBtn').style.display = isCreator ? 'block' : 'none';
 
  // Pre-fill settings
  document.getElementById('editCommunityName').value = c.name || '';
  document.getElementById('editCommunityDesc').value = c.description || '';
  document.getElementById('editCommunityType').value = c.type || 'public';
  document.getElementById('editMaxMembers').value    = c.maxMembers || '';
 
  switchManageTab('members');
  await loadManageMembers(c);
  listenManageRequests(communityId);
 
  document.getElementById('manageModal').classList.add('open');
};
 
window.closeManageModal = function() {
  document.getElementById('manageModal').classList.remove('open');
  if (unsubRequests) { unsubRequests(); unsubRequests = null; }
  activeManageId = null;
};
 
window.switchManageTab = function(tab) {
  ['members','requests','invite','settings'].forEach(t => {
    document.getElementById('mpanel-' + t).style.display = t === tab ? 'block' : 'none';
    document.getElementById('mtab-'   + t).classList.toggle('active', t === tab);
  });
};
 
// ── MEMBERS LIST ─────────────────────────────────────────────────
async function loadManageMembers(c) {
  const container = document.getElementById('membersList');
  container.innerHTML = '<p style="color:#aaa;font-size:14px;padding:10px">Memuat anggota...</p>';
 
  const members = c.members || [];
  const admins  = c.admins  || [];
  const isCreator = c.createdBy === currentUser.uid;
  const isAdmin   = admins.includes(currentUser.uid);
  const canManage = isCreator || isAdmin;
 
  container.innerHTML = '';
 
  for (const uid of members) {
    let name = uid, photo = '', isPro = false;
    try {
      const uSnap = await getDoc(doc(db, "users", uid));
      if (uSnap.exists()) { name = uSnap.data().name || uid; photo = uSnap.data().photo || ''; isPro = uSnap.data().isPro || false; }
    } catch {}
 
    const isThisCreator = uid === c.createdBy;
    const isThisAdmin   = admins.includes(uid);
    const isMe          = uid === currentUser.uid;
 
    let roleLabel = 'member';
    let roleCls   = 'member';
    if (isThisCreator) { roleLabel = 'Creator'; roleCls = 'creator'; }
    else if (isThisAdmin) { roleLabel = 'Admin'; roleCls = 'admin'; }
 
    let actions = '';
    if (canManage && !isThisCreator && !isMe) {
      // Admin can't demote/promote other admins, only creator can
      if (isCreator) {
        if (isThisAdmin) {
          actions += `<button class="mem-action-btn promote" onclick="setAdminRole('${c.id}','${uid}',false,'${escapeHtml(name)}')">Cabut Admin</button>`;
        } else if (isPro) {
          actions += `<button class="mem-action-btn promote" onclick="setAdminRole('${c.id}','${uid}',true,'${escapeHtml(name)}')">Jadikan Admin</button>`;
        }
      }
      actions += `<button class="mem-action-btn kick" onclick="kickMember('${c.id}','${uid}','${escapeHtml(name)}')">Keluarkan</button>`;
    }
 
    const avatarHtml = photo
      ? `<div class="member-avatar"><img src="${photo}" alt="${escapeHtml(name)}"></div>`
      : `<div class="member-avatar">${name.charAt(0).toUpperCase()}</div>`;
 
    container.innerHTML += `
      <div class="member-row">
        ${avatarHtml}
        <div class="member-info">
          <div class="member-name">${escapeHtml(name)} ${isPro ? '<span style="background:#ffd84d;color:#5c4300;font-size:10px;padding:2px 7px;border-radius:999px;font-weight:700">PRO</span>' : ''}</div>
          <div class="member-sub">${isMe ? 'Kamu' : ''}</div>
        </div>
        <span class="member-role ${roleCls}">${roleLabel}</span>
        <div class="member-actions">${actions}</div>
      </div>
    `;
  }
 
  if (!members.length) {
    container.innerHTML = '<p style="color:#aaa;font-size:14px;padding:10px;text-align:center">Belum ada anggota</p>';
  }
}
 
window.kickMember = async function(communityId, uid, name) {
  if (!confirm(`Keluarkan "${name}" dari komunitas?`)) return;
  try {
    await updateDoc(doc(db, "communities", communityId), {
      members: arrayRemove(uid),
      admins:  arrayRemove(uid)
    });
    showToast(`${name} telah dikeluarkan`, 'success');
    await openManageModal(communityId);
  } catch (err) {
    showToast('Gagal: ' + err.message, 'error');
  }
};
 
window.setAdminRole = async function(communityId, uid, makeAdmin, name) {
  try {
    if (makeAdmin) {
      await updateDoc(doc(db, "communities", communityId), { admins: arrayUnion(uid) });
      showToast(`${name} dijadikan Admin`, 'success');
    } else {
      await updateDoc(doc(db, "communities", communityId), { admins: arrayRemove(uid) });
      showToast(`Role Admin ${name} dicabut`, 'success');
    }
    await openManageModal(communityId);
  } catch (err) {
    showToast('Gagal: ' + err.message, 'error');
  }
};
 
// ── LISTEN REQUESTS ───────────────────────────────────────────────
function listenManageRequests(communityId) {
  if (unsubRequests) unsubRequests();
  const reqRef = collection(db, "communities", communityId, "requests");
  unsubRequests = onSnapshot(reqRef, (snap) => {
    const container = document.getElementById('requestsList');
    container.innerHTML = '';
    let count = 0;
 
    snap.forEach(d => {
      const r = d.data();
      if (r.status !== 'pending') return;
      count++;
 
      const avatarHtml = r.photo
        ? `<div class="member-avatar"><img src="${r.photo}" alt="${escapeHtml(r.name)}"></div>`
        : `<div class="member-avatar">${(r.name||'?').charAt(0).toUpperCase()}</div>`;
 
      container.innerHTML += `
        <div class="request-row">
          ${avatarHtml}
          <div class="req-info">
            <div class="req-name">${escapeHtml(r.name || 'User')}</div>
            <div class="req-sub">Ingin bergabung</div>
          </div>
          <div class="req-actions">
            <button class="btn-approve" onclick="approveRequest('${communityId}','${r.uid}')">✓ Setuju</button>
            <button class="btn-reject"  onclick="rejectRequest('${communityId}','${r.uid}')">✕ Tolak</button>
          </div>
        </div>
      `;
    });
 
    if (!count) {
      container.innerHTML = '<p style="color:#aaa;font-size:14px;padding:20px;text-align:center">Tidak ada permintaan masuk</p>';
    }
 
    const badge = document.getElementById('reqBadge');
    if (count > 0) { badge.textContent = count; badge.style.display = 'inline-flex'; }
    else badge.style.display = 'none';
  });
}
 
window.approveRequest = async function(communityId, uid) {
  try {
    await setDoc(doc(db, "communities", communityId, "requests", uid), { status: 'approved' }, { merge: true });
    await updateDoc(doc(db, "communities", communityId), { members: arrayUnion(uid) });
    showToast('Permintaan disetujui 🎉', 'success');
  } catch (err) {
    showToast('Gagal: ' + err.message, 'error');
  }
};
 
window.rejectRequest = async function(communityId, uid) {
  try {
    await setDoc(doc(db, "communities", communityId, "requests", uid), { status: 'rejected' }, { merge: true });
    showToast('Permintaan ditolak', 'success');
  } catch (err) {
    showToast('Gagal: ' + err.message, 'error');
  }
};
 
// ── INVITE SEARCH (MANAGE) ────────────────────────────────────────
window.searchUsersToInviteManage = async function() {
  const q = document.getElementById('manageInviteSearch').value.trim();
  await searchUsersBase(q, 'manageInviteResults', 'manage');
};
 
// ── SAVE SETTINGS ────────────────────────────────────────────────
window.saveSettings = async function() {
  if (!activeManageId) return;
  const name    = document.getElementById('editCommunityName').value.trim();
  const desc    = document.getElementById('editCommunityDesc').value.trim();
  const type    = document.getElementById('editCommunityType').value;
  const maxRaw  = document.getElementById('editMaxMembers').value;
  const maxMem  = maxRaw ? parseInt(maxRaw) : null;
 
  if (!name) { showToast('Nama tidak boleh kosong', 'error'); return; }
 
  try {
    await updateDoc(doc(db, "communities", activeManageId), {
      name, description: desc, type, maxMembers: maxMem
    });
    showToast('Pengaturan disimpan ✓', 'success');
    await loadAllCommunities();
  } catch (err) {
    showToast('Gagal: ' + err.message, 'error');
  }
};
 
window.deleteCommunityConfirm = async function() {
  if (!activeManageId) return;
  const snap = await getDoc(doc(db, "communities", activeManageId));
  if (!snap.exists()) return;
  const name = snap.data().name;
  if (!confirm(`Hapus komunitas "${name}" secara permanen? Tindakan ini tidak bisa dibatalkan!`)) return;
  try {
    await deleteDoc(doc(db, "communities", activeManageId));
    showToast(`Komunitas "${name}" dihapus`, 'success');
    closeManageModal();
    await loadAllCommunities();
  } catch (err) {
    showToast('Gagal hapus: ' + err.message, 'error');
  }
};
 
// ─── CREATE MODAL ─────────────────────────────────────────────────
window.openCreateModal = function() {
  if (!currentUserData?.isPro) {
    alert('Fitur ini khusus akun Pro! Upgrade ke Pro dulu ya 🔥');
    window.location.href = 'pro.html';
    return;
  }
  // Reset form
  inviteList = [];
  document.getElementById('communityName').value   = '';
  document.getElementById('communitySport').value  = '';
  document.getElementById('communityDesc').value   = '';
  document.getElementById('maxMembers').value      = '';
  document.querySelector('input[name="communityType"][value="public"]').checked = true;
  updateTypeUI();
  renderInviteList();
  document.getElementById('inviteSearchResults').innerHTML = '';
  document.getElementById('inviteSearchInput').value = '';
  goStep(1);
  document.getElementById('createModal').classList.add('open');
};
 
window.closeCreateModal = function() {
  document.getElementById('createModal').classList.remove('open');
};
 
window.goStep = function(n) {
  // Validate step 1
  if (n === 2) {
    const name  = document.getElementById('communityName').value.trim();
    const sport = document.getElementById('communitySport').value;
    if (!name)  { showToast('Nama komunitas wajib diisi', 'error'); return; }
    if (!sport) { showToast('Pilih olahraga terlebih dahulu', 'error'); return; }
  }
 
  for (let i = 1; i <= 3; i++) {
    document.getElementById('step' + i).style.display = i === n ? 'block' : 'none';
  }
};
 
window.updateTypeUI = function() {
  const val = document.querySelector('input[name="communityType"]:checked')?.value;
  document.querySelectorAll('.radio-card').forEach(card => {
    const input = card.querySelector('input');
    card.classList.toggle('selected', input.value === val);
  });
};
 
// ─── INVITE SEARCH (CREATE) ───────────────────────────────────────
window.searchUsersToInvite = async function() {
  const q = document.getElementById('inviteSearchInput').value.trim();
  await searchUsersBase(q, 'inviteSearchResults', 'create');
};
 
async function searchUsersBase(q, resultsId, context) {
  const container = document.getElementById(resultsId);
  if (!q) { container.innerHTML = ''; return; }
 
  container.innerHTML = '<div style="padding:10px;color:#aaa;font-size:13px">Mencari...</div>';
 
  try {
    const snap = await getDocs(collection(db, "users"));
    const results = [];
    snap.forEach(d => {
      const u = { uid: d.id, ...d.data() };
      if (u.uid === currentUser.uid) return;
      if ((u.name || '').toLowerCase().includes(q.toLowerCase())) results.push(u);
    });
 
    container.innerHTML = '';
    if (!results.length) {
      container.innerHTML = '<div style="padding:10px;color:#aaa;font-size:13px;text-align:center">Tidak ditemukan</div>';
      return;
    }
 
    results.slice(0, 8).forEach(u => {
      const alreadyInvited = inviteList.some(i => i.uid === u.uid);
      if (alreadyInvited && context === 'create') return;
 
      const avatarHtml = u.photo
        ? `<div class="invite-avatar"><img src="${u.photo}" alt="${escapeHtml(u.name)}"></div>`
        : `<div class="invite-avatar">${(u.name||'?').charAt(0).toUpperCase()}</div>`;
 
      const btnLabel = context === 'create' ? '+ Undang' : '+ Undang';
      const onclickFn = context === 'create'
        ? `addToInviteList('${u.uid}','${escapeHtml(u.name||'User')}','${u.photo||''}',${u.isPro ? 'true' : 'false'})`
        : `inviteToExisting('${activeManageId}','${u.uid}','${escapeHtml(u.name||'User')}')`;
 
      container.innerHTML += `
        <div class="invite-result-item">
          ${avatarHtml}
          <div>
            <div class="invite-result-name">${escapeHtml(u.name || 'User')} ${u.isPro ? '<span style="background:#ffd84d;color:#5c4300;font-size:10px;padding:2px 7px;border-radius:999px;font-weight:700;margin-left:4px">PRO</span>' : ''}</div>
            <div class="invite-result-sub">${u.sport || ''}</div>
          </div>
          <button class="invite-btn-add" onclick="${onclickFn}">${btnLabel}</button>
        </div>
      `;
    });
  } catch (err) {
    container.innerHTML = '<div style="padding:10px;color:#e17055;font-size:13px">Gagal mencari</div>';
  }
}
 
window.addToInviteList = function(uid, name, photo, isPro) {
  if (inviteList.some(i => i.uid === uid)) return;
  inviteList.push({ uid, name, photo, isPro, role: 'member' });
  renderInviteList();
  document.getElementById('inviteSearchResults').innerHTML = '';
  document.getElementById('inviteSearchInput').value = '';
};
 
function renderInviteList() {
  const container = document.getElementById('inviteList');
  if (!inviteList.length) {
    container.innerHTML = '<p class="empty-invite">Belum ada anggota yang diundang</p>';
    return;
  }
 
  container.innerHTML = '';
  inviteList.forEach((item, idx) => {
    const avatarHtml = item.photo
      ? `<div class="invite-avatar" style="width:34px;height:34px;font-size:13px"><img src="${item.photo}" alt="${escapeHtml(item.name)}"></div>`
      : `<div class="invite-avatar" style="width:34px;height:34px;font-size:13px">${item.name.charAt(0).toUpperCase()}</div>`;
 
    let roleToggle = '';
    if (item.isPro) {
      roleToggle = item.role === 'admin'
        ? `<button class="role-toggle-btn" onclick="toggleInviteRole(${idx})" style="background:#ffd84d;color:#5c4300">Admin</button>`
        : `<button class="role-toggle-btn" onclick="toggleInviteRole(${idx})">Member → Admin?</button>`;
    }
 
    container.innerHTML += `
      <div class="invited-item">
        ${avatarHtml}
        <span class="invited-name">${escapeHtml(item.name)}</span>
        ${roleToggle}
        <span class="invited-role ${item.role}">${item.role === 'admin' ? '⭐ Admin' : '👤 Member'}</span>
        <button class="invited-remove" onclick="removeFromInviteList(${idx})">×</button>
      </div>
    `;
  });
}
 
window.toggleInviteRole = function(idx) {
  if (!inviteList[idx].isPro) return;
  inviteList[idx].role = inviteList[idx].role === 'admin' ? 'member' : 'admin';
  renderInviteList();
};
 
window.removeFromInviteList = function(idx) {
  inviteList.splice(idx, 1);
  renderInviteList();
};
 
// ─── INVITE TO EXISTING COMMUNITY ────────────────────────────────
window.inviteToExisting = async function(communityId, uid, name) {
  try {
    const snap = await getDoc(doc(db, "communities", communityId));
    if (!snap.exists()) return;
    const c = snap.data();
    if ((c.members || []).includes(uid)) { showToast(`${name} sudah anggota komunitas ini`, 'error'); return; }
 
    await updateDoc(doc(db, "communities", communityId), { members: arrayUnion(uid) });
    showToast(`${name} berhasil diundang dan ditambahkan 🎉`, 'success');
    document.getElementById('manageInviteResults').innerHTML = '';
    document.getElementById('manageInviteSearch').value = '';
    // Refresh members tab
    const cSnap = await getDoc(doc(db, "communities", communityId));
    await loadManageMembers({ id: communityId, ...cSnap.data() });
    await loadAllCommunities();
  } catch (err) {
    showToast('Gagal mengundang: ' + err.message, 'error');
  }
};
 
// ─── CREATE COMMUNITY ─────────────────────────────────────────────
window.createCommunity = async function() {
  const name    = document.getElementById('communityName').value.trim();
  const sport   = document.getElementById('communitySport').value;
  const desc    = document.getElementById('communityDesc').value.trim();
  const type    = document.querySelector('input[name="communityType"]:checked')?.value || 'public';
  const maxRaw  = document.getElementById('maxMembers').value;
  const maxMem  = maxRaw ? parseInt(maxRaw) : null;
 
  if (!name || !sport) { showToast('Nama dan olahraga wajib diisi!', 'error'); return; }
 
  const btn = document.getElementById('createSubmitBtn');
  btn.disabled = true; btn.textContent = 'Membuat...';
 
  try {
    const adminUids = inviteList.filter(i => i.role === 'admin').map(i => i.uid);
    const memberUids = inviteList.map(i => i.uid);
 
    const docRef = await addDoc(collection(db, "communities"), {
      name, sport, description: desc, type,
      maxMembers: maxMem,
      createdBy:     currentUser.uid,
      createdByName: currentUserData.name || 'User',
      members:       [currentUser.uid, ...memberUids],
      admins:        adminUids,
      createdAt:     serverTimestamp()
    });
 
    showToast(`Komunitas "${name}" berhasil dibuat! 🚀`, 'success');
    closeCreateModal();
    await loadAllCommunities();
  } catch (err) {
    showToast('Gagal membuat komunitas: ' + err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = '🚀 Buat Komunitas';
  }
};
 
// ─── TOAST ────────────────────────────────────────────────────────
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast ' + type + ' show';
  setTimeout(() => t.className = 'toast', 3000);
}
 
// ─── UTIL ─────────────────────────────────────────────────────────
function escapeHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
 
// ─── LOGOUT ───────────────────────────────────────────────────────
window.logout = async function() {
  await signOut(auth);
  localStorage.removeItem('currentUser');
  window.location.href = '../index.html';
};