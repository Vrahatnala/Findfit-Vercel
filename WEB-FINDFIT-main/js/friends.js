// ============================================================
// FINDFIT - FRIENDS.JS (Full Add Friend System)
// ============================================================

import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
    collection,
    getDocs,
    addDoc,
    deleteDoc,
    updateDoc,
    getDoc,
    doc,
    query,
    where,
    orderBy,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ── STATE ──────────────────────────────────────────────────
let allUsers      = [];
let currentUid    = null;
let friendUids    = new Set();   // uid yang sudah berteman
let sentUids      = new Set();   // uid yang sudah dikirim request
let receivedUids  = new Set();   // uid yang mengirim request ke kita

// ── AUTH GUARD ─────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
    if (!user) { window.location.href = '../index.html'; return; }
    currentUid = user.uid;
    await initPage();
});

// ── INIT ───────────────────────────────────────────────────
async function initPage() {
    await Promise.all([loadRelationships(), loadAllUsers()]);
    renderDiscover();
}

// ── LOAD RELATIONSHIPS (friends + requests) ────────────────
async function loadRelationships() {
    friendUids   = new Set();
    sentUids     = new Set();
    receivedUids = new Set();

    // --- teman dari koleksi "friends" ---
    const fSnap = await getDocs(
        query(collection(db, "friends"),
              where("users", "array-contains", currentUid))
    );
    fSnap.forEach(d => {
        const other = d.data().users.find(u => u !== currentUid);
        if (other) friendUids.add(other);
    });

    // --- permintaan ---
    const rSnap = await getDocs(collection(db, "friendRequests"));
    rSnap.forEach(d => {
        const { senderUid, receiverUid, status } = d.data();
        if (status === "pending") {
            if (senderUid === currentUid)   sentUids.add(receiverUid);
            if (receiverUid === currentUid) receivedUids.add(senderUid);
        }
    });

    updateBadges();
}

function updateBadges() {
    const fBadge = document.getElementById('friendsCount');
    const rBadge = document.getElementById('requestsCount');

    if (friendUids.size > 0) {
        fBadge.textContent = friendUids.size;
        fBadge.style.display = 'inline-flex';
    } else {
        fBadge.style.display = 'none';
    }

    if (receivedUids.size > 0) {
        rBadge.textContent = receivedUids.size;
        rBadge.style.display = 'inline-flex';
    } else {
        rBadge.style.display = 'none';
    }
}

// ── LOAD ALL USERS ──────────────────────────────────────────
async function loadAllUsers() {
    const loading = document.getElementById('loading');
    if (loading) loading.style.display = 'block';

    allUsers = [];
    const snap = await getDocs(collection(db, "users"));
    snap.forEach(d => {
        const u = d.data();
        if (u.uid !== currentUid) allUsers.push(u);
    });

    if (loading) loading.style.display = 'none';
}

// ── RENDER: DISCOVER ───────────────────────────────────────
function renderDiscover(filtered) {
    const grid  = document.getElementById('friendsGrid');
    const users = filtered ?? allUsers;
    grid.innerHTML = '';

    if (users.length === 0) {
        grid.innerHTML = emptyCard('Tidak ada teman ditemukan', 'Coba ubah filter atau tunggu user lain bergabung.');
        return;
    }

    users.forEach(u => grid.insertAdjacentHTML('beforeend', discoverCard(u)));
}

function discoverCard(u) {
    const photo  = u.photo || '../assets/logobulat.png';
    const name   = u.name  || 'User FindFit';
    const city   = u.city  || 'Kota belum diisi';
    const sport  = u.sport || 'Olahraga belum diisi';
    const bio    = u.bio   || 'Siap mencari partner olahraga baru.';

    let btnHtml;
    if (friendUids.has(u.uid)) {
        btnHtml = `<button class="connect-btn btn-friend" disabled>✓ Sudah Berteman</button>`;
    } else if (sentUids.has(u.uid)) {
        btnHtml = `<button class="connect-btn btn-pending" onclick="cancelRequest('${u.uid}')">⏳ Batalkan Permintaan</button>`;
    } else if (receivedUids.has(u.uid)) {
        btnHtml = `<button class="connect-btn btn-accept" onclick="quickAccept('${u.uid}')">✅ Terima Permintaan</button>`;
    } else {
        btnHtml = `<button class="connect-btn" onclick="sendRequest('${u.uid}', '${escHtml(name)}')">➕ Tambah Teman</button>`;
    }

    return `
    <div class="friend-card" id="card-${u.uid}">
        <img src="${photo}" alt="${escHtml(name)}" onerror="this.src='../assets/logobulat.png'">
        <div class="friend-info">
            <h3>${escHtml(name)}</h3>
            <p>${escHtml(city)} • ${escHtml(sport)}</p>
            <p>${escHtml(bio)}</p>
            <div class="tag">${escHtml(sport)}</div>
            <div class="tag">${escHtml(city)}</div>
            ${btnHtml}
        </div>
    </div>`;
}

// ── RENDER: MY FRIENDS ─────────────────────────────────────
async function renderMyFriends() {
    const grid    = document.getElementById('myFriendsGrid');
    const loading = document.getElementById('loadingMyFriends');
    grid.innerHTML = '';
    loading.style.display = 'block';

    if (friendUids.size === 0) {
        loading.style.display = 'none';
        grid.innerHTML = emptyCard('Belum ada teman', 'Pergi ke tab "Temukan Teman" dan kirim permintaan pertamamu!');
        return;
    }

    const friendData = allUsers.filter(u => friendUids.has(u.uid));
    loading.style.display = 'none';

    if (friendData.length === 0) {
        grid.innerHTML = emptyCard('Data teman tidak ditemukan', 'Coba muat ulang halaman.');
        return;
    }

    friendData.forEach(u => {
        const photo = u.photo || '../assets/logobulat.png';
        const name  = u.name  || 'User FindFit';
        const city  = u.city  || '-';
        const sport = u.sport || '-';
        const bio   = u.bio   || '';

        grid.insertAdjacentHTML('beforeend', `
        <div class="friend-card" id="myfriend-${u.uid}">
            <img src="${photo}" alt="${escHtml(name)}" onerror="this.src='../assets/logobulat.png'">
            <div class="friend-info">
                <h3>${escHtml(name)}</h3>
                <p>${escHtml(city)} • ${escHtml(sport)}</p>
                <p>${escHtml(bio)}</p>
                <div class="tag">${escHtml(sport)}</div>
                <div class="tag">${escHtml(city)}</div>
                <button class="connect-btn btn-remove" onclick="removeFriend('${u.uid}', '${escHtml(name)}')">🗑 Hapus Teman</button>
            </div>
        </div>`);
    });
}

// ── RENDER: REQUESTS ───────────────────────────────────────
async function renderRequests() {
    await Promise.all([renderIncoming(), renderOutgoing()]);
}

async function renderIncoming() {
    const container = document.getElementById('incomingRequests');
    const loading   = document.getElementById('loadingIncoming');
    container.innerHTML = '';
    loading.style.display = 'block';

    const snap = await getDocs(
        query(collection(db, "friendRequests"),
              where("receiverUid", "==", currentUid),
              where("status", "==", "pending"))
    );

    loading.style.display = 'none';

    if (snap.empty) {
        container.innerHTML = `<p class="empty-text">Tidak ada permintaan masuk saat ini.</p>`;
        return;
    }

    for (const d of snap.docs) {
        const { senderUid } = d.data();
        const sender = allUsers.find(u => u.uid === senderUid);
        if (!sender) continue;

        const photo = sender.photo || '../assets/logobulat.png';
        const name  = sender.name  || 'User FindFit';
        const sport = sender.sport || '-';
        const city  = sender.city  || '-';

        container.insertAdjacentHTML('beforeend', `
        <div class="request-card" id="req-${d.id}">
            <img src="${photo}" onerror="this.src='../assets/logobulat.png'">
            <div class="request-info">
                <h3>${escHtml(name)}</h3>
                <p>${escHtml(sport)} • ${escHtml(city)}</p>
            </div>
            <div class="request-actions">
                <button class="btn-accept-sm" onclick="acceptRequest('${d.id}', '${senderUid}', '${escHtml(name)}')">✓ Terima</button>
                <button class="btn-reject-sm" onclick="rejectRequest('${d.id}', '${escHtml(name)}')">✕ Tolak</button>
            </div>
        </div>`);
    }
}

async function renderOutgoing() {
    const container = document.getElementById('outgoingRequests');
    const loading   = document.getElementById('loadingOutgoing');
    container.innerHTML = '';
    loading.style.display = 'block';

    const snap = await getDocs(
        query(collection(db, "friendRequests"),
              where("senderUid", "==", currentUid),
              where("status", "==", "pending"))
    );

    loading.style.display = 'none';

    if (snap.empty) {
        container.innerHTML = `<p class="empty-text">Tidak ada permintaan yang terkirim.</p>`;
        return;
    }

    for (const d of snap.docs) {
        const { receiverUid } = d.data();
        const receiver = allUsers.find(u => u.uid === receiverUid);
        if (!receiver) continue;

        const photo = receiver.photo || '../assets/logobulat.png';
        const name  = receiver.name  || 'User FindFit';
        const sport = receiver.sport || '-';
        const city  = receiver.city  || '-';

        container.insertAdjacentHTML('beforeend', `
        <div class="request-card" id="req-${d.id}">
            <img src="${photo}" onerror="this.src='../assets/logobulat.png'">
            <div class="request-info">
                <h3>${escHtml(name)}</h3>
                <p>${escHtml(sport)} • ${escHtml(city)}</p>
                <span class="status-badge pending">Menunggu...</span>
            </div>
            <div class="request-actions">
                <button class="btn-reject-sm" onclick="cancelRequestById('${d.id}', '${receiverUid}', '${escHtml(name)}')">✕ Batalkan</button>
            </div>
        </div>`);
    }
}

// ── ACTIONS ────────────────────────────────────────────────

// Kirim permintaan teman
window.sendRequest = async function(friendUid, friendName) {
    try {
        // Cek duplikat
        const existing = await getDocs(
            query(collection(db, "friendRequests"),
                  where("senderUid", "==", currentUid),
                  where("receiverUid", "==", friendUid))
        );
        if (!existing.empty) { showToast("Permintaan sudah dikirim sebelumnya."); return; }

        await addDoc(collection(db, "friendRequests"), {
            senderUid:   currentUid,
            receiverUid: friendUid,
            status:      "pending",
            createdAt:   Date.now()
        });

        sentUids.add(friendUid);
        updateBadges();
        refreshDiscoverCard(friendUid, friendName);
        showToast(`Permintaan pertemanan dikirim ke ${friendName} 🎉`);
    } catch (e) {
        showToast("Gagal mengirim permintaan.", true);
        console.error(e);
    }
};

// Terima permintaan (dari halaman discover, quick accept)
window.quickAccept = async function(senderUid) {
    const snap = await getDocs(
        query(collection(db, "friendRequests"),
              where("senderUid", "==", senderUid),
              where("receiverUid", "==", currentUid),
              where("status", "==", "pending"))
    );
    if (snap.empty) { showToast("Permintaan tidak ditemukan.", true); return; }
    const reqId  = snap.docs[0].id;
    const sender = allUsers.find(u => u.uid === senderUid);
    await acceptRequest(reqId, senderUid, sender?.name || 'User');
};

// Terima permintaan (dari tab permintaan)
window.acceptRequest = async function(reqId, senderUid, senderName) {
    try {
        // Update status request
        await updateDoc(doc(db, "friendRequests", reqId), { status: "accepted" });

        // Buat dokumen pertemanan
        await addDoc(collection(db, "friends"), {
            users:     [currentUid, senderUid],
            createdAt: Date.now()
        });

        receivedUids.delete(senderUid);
        friendUids.add(senderUid);
        updateBadges();

        // Hapus dari DOM request
        const reqEl = document.getElementById(`req-${reqId}`);
        if (reqEl) reqEl.remove();

        // Perbarui kartu di discover jika ada
        refreshDiscoverCard(senderUid, senderName);
        showToast(`Kamu dan ${senderName} sekarang berteman! 🎉`);
    } catch (e) {
        showToast("Gagal menerima permintaan.", true);
        console.error(e);
    }
};

// Tolak permintaan
window.rejectRequest = async function(reqId, senderName) {
    try {
        await updateDoc(doc(db, "friendRequests", reqId), { status: "rejected" });
        const reqEl = document.getElementById(`req-${reqId}`);
        if (reqEl) reqEl.remove();
        showToast(`Permintaan dari ${senderName} ditolak.`);
    } catch (e) {
        showToast("Gagal menolak permintaan.", true);
    }
};

// Batalkan permintaan yang terkirim (dari kartu discover)
window.cancelRequest = async function(friendUid) {
    try {
        const snap = await getDocs(
            query(collection(db, "friendRequests"),
                  where("senderUid", "==", currentUid),
                  where("receiverUid", "==", friendUid),
                  where("status", "==", "pending"))
        );
        for (const d of snap.docs) await deleteDoc(doc(db, "friendRequests", d.id));

        sentUids.delete(friendUid);
        const user = allUsers.find(u => u.uid === friendUid);
        refreshDiscoverCard(friendUid, user?.name || 'User');
        showToast("Permintaan dibatalkan.");
    } catch (e) {
        showToast("Gagal membatalkan permintaan.", true);
    }
};

// Batalkan dari list outgoing (pakai reqId)
window.cancelRequestById = async function(reqId, receiverUid, receiverName) {
    try {
        await deleteDoc(doc(db, "friendRequests", reqId));
        sentUids.delete(receiverUid);
        updateBadges();
        const reqEl = document.getElementById(`req-${reqId}`);
        if (reqEl) reqEl.remove();
        refreshDiscoverCard(receiverUid, receiverName);
        showToast("Permintaan dibatalkan.");
    } catch (e) {
        showToast("Gagal membatalkan permintaan.", true);
    }
};

// Hapus teman
window.removeFriend = async function(friendUid, friendName) {
    if (!confirm(`Hapus ${friendName} dari daftar teman?`)) return;
    try {
        const snap = await getDocs(
            query(collection(db, "friends"),
                  where("users", "array-contains", currentUid))
        );
        for (const d of snap.docs) {
            if (d.data().users.includes(friendUid)) {
                await deleteDoc(doc(db, "friends", d.id));
            }
        }

        friendUids.delete(friendUid);
        updateBadges();

        const cardEl = document.getElementById(`myfriend-${friendUid}`);
        if (cardEl) cardEl.remove();

        refreshDiscoverCard(friendUid, friendName);
        showToast(`${friendName} dihapus dari daftar teman.`);
    } catch (e) {
        showToast("Gagal menghapus teman.", true);
        console.error(e);
    }
};

// ── REFRESH SINGLE CARD (tanpa reload full) ────────────────
function refreshDiscoverCard(uid, name) {
    const card = document.getElementById(`card-${uid}`);
    if (!card) return;

    let btnHtml;
    if (friendUids.has(uid)) {
        btnHtml = `<button class="connect-btn btn-friend" disabled>✓ Sudah Berteman</button>`;
    } else if (sentUids.has(uid)) {
        btnHtml = `<button class="connect-btn btn-pending" onclick="cancelRequest('${uid}')">⏳ Batalkan Permintaan</button>`;
    } else if (receivedUids.has(uid)) {
        btnHtml = `<button class="connect-btn btn-accept" onclick="quickAccept('${uid}')">✅ Terima Permintaan</button>`;
    } else {
        btnHtml = `<button class="connect-btn" onclick="sendRequest('${uid}', '${escHtml(name)}')">➕ Tambah Teman</button>`;
    }

    const existing = card.querySelector('.connect-btn');
    if (existing) existing.outerHTML = btnHtml;
}

// ── FILTER ─────────────────────────────────────────────────
window.filterFriends = function () {
    const keyword = document.getElementById('searchInput').value.toLowerCase();
    const sport   = document.getElementById('sportFilter').value;
    const city    = document.getElementById('cityFilter').value;

    const filtered = allUsers.filter(u => {
        const matchName  = (u.name  || '').toLowerCase().includes(keyword);
        const matchSport = sport === '' || u.sport === sport;
        const matchCity  = city  === '' || u.city  === city;
        return matchName && matchSport && matchCity;
    });

    renderDiscover(filtered);
};

// ── TABS ───────────────────────────────────────────────────
window.switchTab = async function(tabName) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-page').forEach(p => p.classList.remove('active'));

    document.getElementById(`tab-${tabName}`).classList.add('active');
    document.getElementById(`page-${tabName}`).classList.add('active');

    if (tabName === 'friends')  await renderMyFriends();
    if (tabName === 'requests') await renderRequests();
};

// ── LOGOUT ─────────────────────────────────────────────────
window.logout = async function () {
    await signOut(auth);
    localStorage.removeItem('currentUser');
    window.location.href = '../index.html';
};

// ── HELPERS ────────────────────────────────────────────────
function emptyCard(title, msg) {
    return `<div class="empty-state"><div class="empty-icon">🤝</div><h3>${title}</h3><p>${msg}</p></div>`;
}

function escHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

let toastTimer;
function showToast(msg, isError = false) {
    let toast = document.getElementById('toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast';
        document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.className   = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}
