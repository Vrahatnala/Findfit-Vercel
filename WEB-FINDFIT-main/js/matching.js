import { auth, db } from "./firebase-config.js";
import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    doc,
    getDoc,
    getDocs,
    updateDoc,
    collection,
    query,
    where,
    addDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
 
// ============================================================
// KONSTANTA OLAHRAGA
// ============================================================
const SPORTS = [
    { name: "Sepak Bola",  emoji: "⚽",  modes: [{ label: "Tim (11 vs 11)", playersNeeded: 22 }] },
    { name: "Futsal",      emoji: "🏟️", modes: [{ label: "Tim (5 vs 5)",   playersNeeded: 10 }] },
    { name: "Basket",      emoji: "🏀",  modes: [{ label: "3 on 3", playersNeeded: 6 }, { label: "5 on 5", playersNeeded: 10 }] },
    { name: "Badminton",   emoji: "🏸",  modes: [{ label: "Tunggal (1 vs 1)", playersNeeded: 2 }, { label: "Ganda (2 vs 2)", playersNeeded: 4 }] },
    { name: "Tenis",       emoji: "🎾",  modes: [{ label: "Tunggal (1 vs 1)", playersNeeded: 2 }, { label: "Ganda (2 vs 2)", playersNeeded: 4 }] },
    { name: "Padel",       emoji: "🏓",  modes: [{ label: "Ganda (2 vs 2)", playersNeeded: 4 }] },
    { name: "Voli",        emoji: "🏐",  modes: [{ label: "Voli Pantai (2 vs 2)", playersNeeded: 4 }, { label: "Tim (6 vs 6)", playersNeeded: 12 }] },
    { name: "Golf",        emoji: "⛳",  modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Lari",        emoji: "🏃",  modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Gym",         emoji: "🏋️", modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Yoga",        emoji: "🧘",  modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Renang",      emoji: "🏊",  modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Baseball",    emoji: "⚾",  modes: [{ label: "Tim (9 vs 9)", playersNeeded: 18 }] },
    { name: "Softball",    emoji: "🥎",  modes: [{ label: "Tim (9 vs 9)", playersNeeded: 18 }] },
    { name: "Hiking",      emoji: "🥾",  modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Sepeda",      emoji: "🚴",  modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Skateboard",  emoji: "🛹",  modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Seluncur Es", emoji: "⛸️", modes: [{ label: "Bebas", playersNeeded: null }] },
    { name: "Muay Thai",   emoji: "🥊",  modes: [{ label: "Sparring (1 vs 1)", playersNeeded: 2 }] },
    { name: "Tinju",       emoji: "🥊",  modes: [{ label: "Sparring (1 vs 1)", playersNeeded: 2 }] },
    { name: "Karate",      emoji: "🥋",  modes: [{ label: "Sparring (1 vs 1)", playersNeeded: 2 }] },
    { name: "Taekwondo",   emoji: "🥋",  modes: [{ label: "Sparring (1 vs 1)", playersNeeded: 2 }] },
];
 
const FREE_MATCH_LIMIT = 3; // maksimal matching per bulan untuk akun Free
 
// ============================================================
// STATE GLOBAL
// ============================================================
let currentUser     = null;
let currentUserData = null;
let selectedSport   = null;
let selectedMode    = null;
let invitedFriends  = [];
let friendsList     = [];
let sentUids        = new Set();
let allMatchPool    = [];
 
// ============================================================
// AUTH GUARD
// ============================================================
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }
    currentUser = user;
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists()) currentUserData = snap.data();
    localStorage.setItem('currentUser', user.uid);
 
    await loadRelationships();
    initStep1();
    renderProBanner();
});
 
// ============================================================
// LOGOUT
// ============================================================
window.logout = async () => {
    await signOut(auth);
    localStorage.removeItem('currentUser');
    window.location.href = "../index.html";
};
 
// ============================================================
// BANNER PRO / LIMIT INFO (dipasang di step 1)
// ============================================================
function renderProBanner() {
    const isPro = currentUserData?.isPro === true;
 
    // Hitung sisa matching bulan ini
    const now     = new Date();
    const yearMonth = `${now.getFullYear()}-${now.getMonth() + 1}`;
    const history   = currentUserData?.matchHistory || {};
    const usedThisMonth = history[yearMonth] || 0;
    const remaining = Math.max(0, FREE_MATCH_LIMIT - usedThisMonth);
 
    let bannerHtml = '';
    if (isPro) {
        bannerHtml = `
            <div class="pro-status-banner pro">
                <span>⚡ Akun Pro — Matching <strong>Unlimited</strong></span>
                <a href="pro.html" class="pro-link">Kelola Pro</a>
            </div>`;
    } else {
        bannerHtml = `
            <div class="pro-status-banner free">
                <span>🔒 Akun Free — Sisa matching bulan ini: <strong>${remaining}/${FREE_MATCH_LIMIT}x</strong></span>
                <a href="pro.html" class="pro-link">Upgrade Pro 🔥</a>
            </div>`;
    }
 
    // Sisipkan setelah header di step 1
    const existing = document.getElementById('proBannerEl');
    if (existing) { existing.outerHTML = bannerHtml; return; }
 
    const header = document.querySelector('#page-step-1 .step-header');
    if (header) {
        header.insertAdjacentHTML('afterend', bannerHtml);
        document.querySelector('.pro-status-banner').id = 'proBannerEl';
    }
}
 
// ============================================================
// CEK LIMIT MATCHING (untuk akun Free)
// ============================================================
function checkMatchLimit() {
    if (currentUserData?.isPro === true) return true; // Pro = unlimited
 
    const now       = new Date();
    const yearMonth = `${now.getFullYear()}-${now.getMonth() + 1}`;
    const history   = currentUserData?.matchHistory || {};
    const used      = history[yearMonth] || 0;
 
    if (used >= FREE_MATCH_LIMIT) {
        showLimitModal();
        return false;
    }
    return true;
}
 
async function incrementMatchCount() {
    const now       = new Date();
    const yearMonth = `${now.getFullYear()}-${now.getMonth() + 1}`;
    const history   = currentUserData?.matchHistory || {};
    history[yearMonth] = (history[yearMonth] || 0) + 1;
 
    await updateDoc(doc(db, "users", currentUser.uid), { matchHistory: history });
    currentUserData.matchHistory = history;
    renderProBanner(); // refresh sisa counter
}
 
function showLimitModal() {
    document.getElementById('limitModal').style.display = 'flex';
}
 
window.closeLimitModal = function() {
    document.getElementById('limitModal').style.display = 'none';
};
 
// ============================================================
// LOAD RELATIONSHIPS (friends + sent requests)
// ============================================================
async function loadRelationships() {
    friendsList = [];
    sentUids    = new Set();
 
    const fSnap = await getDocs(
        query(collection(db, "friends"), where("users", "array-contains", currentUser.uid))
    );
    const friendUids = new Set();
    fSnap.forEach(d => {
        const other = d.data().users.find(u => u !== currentUser.uid);
        if (other) friendUids.add(other);
    });
 
    const rSnap = await getDocs(
        query(collection(db, "friendRequests"),
              where("senderUid", "==", currentUser.uid),
              where("status", "==", "pending"))
    );
    rSnap.forEach(d => sentUids.add(d.data().receiverUid));
 
    if (friendUids.size > 0) {
        const fetches = [...friendUids].map(uid => getDoc(doc(db, "users", uid)));
        const snaps   = await Promise.all(fetches);
        friendsList   = snaps.filter(s => s.exists()).map(s => ({ uid: s.id, ...s.data() }));
    }
}
 
// ============================================================
// STEP 1 — PILIH OLAHRAGA
// ============================================================
function initStep1() {
    const grid = document.getElementById("sportGrid");
    grid.innerHTML = "";
 
    SPORTS.forEach(sport => {
        const card = document.createElement("div");
        card.className    = "sport-card";
        card.dataset.name = sport.name;
        card.innerHTML    = `
            <span class="sport-emoji">${sport.emoji}</span>
            <div class="sport-name">${sport.name}</div>
        `;
        card.addEventListener("click", () => selectSport(sport, card));
        grid.appendChild(card);
    });
 
    // Pre-select olahraga user kalau ada
    if (currentUserData?.sport) {
        const match = grid.querySelector(`[data-name="${currentUserData.sport}"]`);
        if (match) {
            const sportObj = SPORTS.find(s => s.name === currentUserData.sport);
            if (sportObj) selectSport(sportObj, match);
        }
    }
}
 
function selectSport(sport, cardEl) {
    document.querySelectorAll(".sport-card").forEach(c => c.classList.remove("selected"));
    cardEl.classList.add("selected");
    selectedSport = sport;
    selectedMode  = null;
 
    renderModeSelector(sport);
 
    if (sport.modes.length === 1) {
        selectedMode = sport.modes[0];
        updateStep1Footer();
    }
}
 
function renderModeSelector(sport) {
    const old = document.getElementById("modeSelectorWrapper");
    if (old) old.remove();
 
    if (sport.modes.length === 1) {
        const info  = document.getElementById("selectedSportInfo");
        const label = document.getElementById("selectedSportLabel");
        info.style.display = "flex";
        label.textContent  = `${sport.emoji} ${sport.name} — ${sport.modes[0].label}`;
        document.getElementById("btnStep1").disabled = false;
        return;
    }
 
    document.getElementById("selectedSportInfo").style.display = "none";
    document.getElementById("btnStep1").disabled = true;
 
    const wrapper = document.createElement("div");
    wrapper.id        = "modeSelectorWrapper";
    wrapper.innerHTML = `
        <p style="text-align:center;font-weight:700;font-size:1rem;margin:0 0 14px;color:#444;">
            Pilih format untuk <strong style="color:#6C5CE7;">${sport.emoji} ${sport.name}</strong>:
        </p>
        <div class="mode-grid" id="modeGrid"></div>
    `;
 
    const footer = document.querySelector("#page-step-1 .step-footer");
    footer.before(wrapper);
 
    sport.modes.forEach(mode => {
        const btn = document.createElement("button");
        btn.className   = "mode-btn";
        btn.textContent = mode.label;
        btn.addEventListener("click", () => {
            wrapper.querySelectorAll(".mode-btn").forEach(b => b.classList.remove("selected"));
            btn.classList.add("selected");
            selectedMode = mode;
            updateStep1Footer();
        });
        wrapper.querySelector("#modeGrid").appendChild(btn);
    });
}
 
function updateStep1Footer() {
    if (!selectedSport || !selectedMode) return;
    const info  = document.getElementById("selectedSportInfo");
    const label = document.getElementById("selectedSportLabel");
    info.style.display = "flex";
    label.textContent  = `${selectedSport.emoji} ${selectedSport.name} — ${selectedMode.label}`;
    document.getElementById("btnStep1").disabled = false;
}
 
window.goToStep3 = function() {
    if (!selectedSport || !selectedMode) return;
    openMatchScheduleModal();
};
 
window.goToStep2 = function() {
    if (!selectedSport || !selectedMode) return;
 
    // Cek limit sebelum lanjut
    if (!checkMatchLimit()) return;
 
    document.getElementById("sportNameStep2").textContent = `${selectedSport.emoji} ${selectedSport.name}`;
    goToStep(2);
    loadFriendsForInvite();
};
 
// ============================================================
// STEP 2 — AJAK TEMAN
// ============================================================
async function loadFriendsForInvite() {
    const grid    = document.getElementById("friendsInviteGrid");
    const loading = document.getElementById("loadingFriends");
    const noMsg   = document.getElementById("noFriendsMsg");
 
    grid.innerHTML    = "";
    loading.style.display = "block";
    noMsg.style.display   = "none";
    invitedFriends = [];
    updateInvitedSummary();
 
    loading.style.display = "none";
 
    if (friendsList.length === 0) {
        noMsg.style.display = "block";
        return;
    }
 
    friendsList.forEach(friend => {
        grid.appendChild(buildFriendInviteCard(friend));
    });
}
 
function buildFriendInviteCard(friend) {
    const card = document.createElement("div");
    card.className   = "friend-invite-card";
    card.dataset.uid = friend.uid;
 
    const initial = (friend.name || "?")[0].toUpperCase();
    const avatarHtml = friend.photo
        ? `<img src="${friend.photo}" onerror="this.style.display='none'; this.nextSibling.style.display='flex';">
           <div class="invite-avatar-placeholder" style="display:none;">${initial}</div>`
        : `<div class="invite-avatar-placeholder">${initial}</div>`;
 
    card.innerHTML = `
        <div class="friend-avatar">${avatarHtml}</div>
        <div class="friend-invite-info">
            <div class="friend-invite-name">${escHtml(friend.name || "Pengguna")}</div>
            <div class="friend-invite-sport">${escHtml(friend.sport || "—")}</div>
        </div>
        <div class="invite-check" id="check-${friend.uid}"></div>
    `;
    card.addEventListener("click", () => toggleInvite(friend, card));
    return card;
}
 
function toggleInvite(friend, card) {
    const idx = invitedFriends.findIndex(f => f.uid === friend.uid);
    if (idx === -1) {
        invitedFriends.push(friend);
        card.classList.add("invited");
        document.getElementById(`check-${friend.uid}`).textContent = "✓";
    } else {
        invitedFriends.splice(idx, 1);
        card.classList.remove("invited");
        document.getElementById(`check-${friend.uid}`).textContent = "";
    }
    updateInvitedSummary();
}
 
function updateInvitedSummary() {
    const summary = document.getElementById("invitedSummary");
    const count   = document.getElementById("invitedCount");
    if (invitedFriends.length > 0) {
        summary.style.display = "block";
        count.textContent     = invitedFriends.length;
    } else {
        summary.style.display = "none";
    }
}
 
// ============================================================
// MODAL FILTER WAKTU
// ============================================================
let matchCurrentPickMode = 'start';
let matchTempHour = '00';
let matchTempStart = '--:--';
let matchTempEnd = '--:--';
 
window.openMatchScheduleModal = function() {
    document.getElementById('matchScheduleModal').style.display = 'flex';
    setPickMode('start');
};
 
window.closeMatchScheduleModal = function() {
    document.getElementById('matchScheduleModal').style.display = 'none';
};
 
window.setPickMode = function(mode) {
    matchCurrentPickMode = mode;
    document.getElementById('boxStartTime').style.opacity = mode === 'start' ? '1' : '0.6';
    document.getElementById('boxEndTime').style.opacity   = mode === 'end'   ? '1' : '0.6';
    const hand = document.getElementById('clockHand');
    if (hand) { hand.style.transform = 'translate(-50%,-100%) rotate(0deg)'; hand.style.height = '0px'; }
    renderClock('hour');
};
 
function renderClock(mode) {
    const container = document.getElementById('clockNumbers');
    if (!container) return;
    container.innerHTML = '';
    const label = document.getElementById('clockLabel');
    if (label) label.innerText = mode === 'hour' ? 'Pilih Jam' : 'Pilih Menit';
    const radius = 95, inner = 60;
    if (mode === 'hour') {
        for (let i = 0; i < 24; i++) {
            const r     = (i === 0 || i < 12) ? inner : radius;
            const angle = (i % 12) * 30 - 90;
            const rad   = angle * Math.PI / 180;
            const num   = document.createElement('div');
            num.className   = 'clock-number';
            num.style.left  = (120 + r * Math.cos(rad)) + 'px';
            num.style.top   = (120 + r * Math.sin(rad)) + 'px';
            num.innerText   = i === 0 ? '00' : i;
            num.onclick     = () => selectHour(i, angle, r);
            container.appendChild(num);
        }
    } else {
        for (let i = 0; i < 60; i += 5) {
            const angle = (i / 5) * 30 - 90;
            const rad   = angle * Math.PI / 180;
            const num   = document.createElement('div');
            num.className   = 'clock-number';
            num.style.left  = (120 + radius * Math.cos(rad)) + 'px';
            num.style.top   = (120 + radius * Math.sin(rad)) + 'px';
            num.innerText   = i < 10 ? '0' + i : i;
            num.onclick     = () => selectMinute(i, angle, radius);
            container.appendChild(num);
        }
    }
}
 
window.selectHour = function(h, angle, r) {
    const hand = document.getElementById('clockHand');
    hand.style.transform = `translate(-50%,-100%) rotate(${angle + 90}deg)`;
    hand.style.height    = r + 'px';
    matchTempHour = h.toString().padStart(2, '0');
    renderClock('minute');
};
 
window.selectMinute = function(m, angle, r) {
    const hand = document.getElementById('clockHand');
    hand.style.transform = `translate(-50%,-100%) rotate(${angle + 90}deg)`;
    hand.style.height    = r + 'px';
    const formatted = matchTempHour + ':' + m.toString().padStart(2, '0');
    if (matchCurrentPickMode === 'start') {
        matchTempStart = formatted;
        document.getElementById('dispStartTime').innerText = formatted;
        setPickMode('end');
    } else {
        matchTempEnd = formatted;
        document.getElementById('dispEndTime').innerText = formatted;
        renderClock('hour');
    }
};
 
window.confirmTimeAndMatch = function() {
    closeMatchScheduleModal();
    document.getElementById("sportNameStep3").textContent = `${selectedSport.name} — ${selectedMode.label}`;
    goToStep(3);
    startMatchmaking();
};
 
// Checkbox "Abaikan Waktu"
document.addEventListener('DOMContentLoaded', () => {
    const cb = document.getElementById('ignoreTimeCheckbox');
    if (cb) {
        cb.addEventListener('change', function() {
            const c = document.getElementById('timeFilterContainer');
            c.style.opacity       = this.checked ? '0.4' : '1';
            c.style.pointerEvents = this.checked ? 'none' : 'auto';
        });
    }
    document.querySelectorAll('#matchDaysSelector .day-btn').forEach(btn => {
        btn.addEventListener('click', function() { this.classList.toggle('selected'); });
    });
});
 
// ============================================================
// STEP 3 — MATCHMAKING
// ============================================================
async function startMatchmaking() {
    const searchAnim  = document.getElementById("searchingAnim");
    const resultsWrap = document.getElementById("matchResults");
    const footer      = document.getElementById("step3Footer");
    const cards       = document.getElementById("matchCards");
    const noMatch     = document.getElementById("noMatchMsg");
 
    searchAnim.style.display  = "flex";
    resultsWrap.style.display = "none";
    footer.style.display      = "none";
    cards.innerHTML           = "";
    noMatch.style.display     = "none";
 
    // Hapus invited banner lama
    const oldBanner = document.querySelector(".invited-in-match");
    if (oldBanner) oldBanner.remove();
 
    try {
        // Ambil semua user dengan sport yang sama
        const snap = await getDocs(
            query(collection(db, "users"), where("sport", "==", selectedSport.name))
        );
 
        allMatchPool = [];
        snap.forEach(d => {
            if (d.id !== currentUser.uid) {
                allMatchPool.push({ uid: d.id, ...d.data() });
            }
        });
 
        // Hitung berapa banyak pemain yang dibutuhkan
        const needed = selectedMode.playersNeeded
            ? selectedMode.playersNeeded - 1 - invitedFriends.length
            : null;
 
        // Waktu filter
        const ignoreTime     = document.getElementById('ignoreTimeCheckbox')?.checked || false;
        const selectedDays   = [...document.querySelectorAll('#matchDaysSelector .day-btn.selected')].map(b => b.dataset.day);
        const filterStart    = matchTempStart;
        const filterEnd      = matchTempEnd;
 
        // Filter waktu jika aktif
        let pool = [...allMatchPool];
        if (!ignoreTime && selectedDays.length > 0) {
            pool = pool.filter(u => {
                const userDays = u.sportDays || [];
                return selectedDays.some(d => userDays.includes(d));
            });
        }
        if (!ignoreTime && filterStart !== '--:--' && filterEnd !== '--:--') {
            pool = pool.filter(u => {
                const ranges = u.sportTimeRanges || [];
                return ranges.some(r => {
                    return r.start <= filterEnd && r.end >= filterStart;
                });
            });
        }
 
        allMatchPool = pool;
 
        await delay(2000); // animasi radar
 
        searchAnim.style.display  = "none";
        resultsWrap.style.display = "block";
        footer.style.display      = "flex";
 
        if (allMatchPool.length === 0) {
            noMatch.style.display = "block";
            return;
        }
 
        // Tambah ke matchHistory (increment counter)
        await incrementMatchCount();
 
        // Tampilkan banner teman yang diajak
        if (invitedFriends.length > 0) {
            const banner = document.createElement("div");
            banner.className = "invited-in-match";
            banner.innerHTML = `<span class="label">👥 Bermain bersama:</span> ${invitedFriends.map(f => `<span class="invited-chip">${escHtml(f.name)}</span>`).join("")}`;
            cards.before(banner);
        }
 
        renderMatchResults(cards, noMatch, needed);
        showToast(`🎉 Ditemukan ${allMatchPool.length} partner ${selectedSport.emoji} ${selectedSport.name}!`);
 
    } catch (err) {
        console.error(err);
        searchAnim.style.display  = "none";
        resultsWrap.style.display = "block";
        footer.style.display      = "flex";
        noMatch.textContent       = "Gagal mencari partner. Coba lagi.";
        noMatch.style.display     = "block";
    }
}
 
function renderMatchResults(cards, noMatch, needed) {
    cards.innerHTML = "";
    const shuffled = [...allMatchPool];
    shuffleArray(shuffled);
 
    const toShow = needed ? shuffled.slice(0, needed) : shuffled.slice(0, 9);
 
    if (toShow.length === 0) {
        noMatch.style.display = "block";
        return;
    }
    noMatch.style.display = "none";
 
    toShow.forEach(user => cards.appendChild(buildMatchCard(user)));
}
 
// ============================================================
// BUILD MATCH CARD (dengan Pro badge & border animasi)
// ============================================================
function buildMatchCard(user) {
    const card    = document.createElement("div");
    const isPro   = user.isPro === true;
    const initial = (user.name || "?")[0].toUpperCase();
 
    // Avatar — Pro mendapat border animasi khusus
    let avatarHtml;
    if (user.photo) {
        avatarHtml = isPro
            ? `<div class="avatar-wrap pro-avatar-wrap">
                   <img src="${escHtml(user.photo)}" onerror="this.style.display='none'; this.nextSibling.style.display='flex';">
                   <div class="avatar-placeholder" style="display:none;">${initial}</div>
               </div>`
            : `<div class="avatar-wrap">
                   <img src="${escHtml(user.photo)}" onerror="this.style.display='none'; this.nextSibling.style.display='flex';">
                   <div class="avatar-placeholder" style="display:none;">${initial}</div>
               </div>`;
    } else {
        avatarHtml = isPro
            ? `<div class="avatar-wrap pro-avatar-wrap"><div class="avatar-placeholder">${initial}</div></div>`
            : `<div class="avatar-wrap"><div class="avatar-placeholder">${initial}</div></div>`;
    }
 
    // Badge Pro
    const proBadgeHtml = isPro
        ? `<span class="pro-badge-card">⚡ PRO</span>`
        : '';
 
    // Status tombol tambah teman
    const alreadyFriend = friendsList.some(f => f.uid === user.uid);
    const alreadySent   = sentUids.has(user.uid);
    let addBtnHtml;
    if (alreadyFriend) {
        addBtnHtml = `<button class="btn-add-friend" disabled>✓ Sudah Teman</button>`;
    } else if (alreadySent) {
        addBtnHtml = `<button class="btn-add-friend btn-pending-friend" disabled>⏳ Terkirim</button>`;
    } else {
        addBtnHtml = `<button class="btn-add-friend" id="add-${user.uid}" onclick="addFriend('${user.uid}', '${escHtml(user.name || 'Pengguna')}')">➕ Tambah Teman</button>`;
    }
 
    card.className = `match-card${isPro ? ' match-card-pro' : ''}`;
    card.innerHTML = `
        ${avatarHtml}
        <div class="match-card-body">
            <div class="match-name">${escHtml(user.name || "Pengguna")} ${proBadgeHtml}</div>
            <span class="match-sport">${selectedSport.emoji} ${escHtml(selectedSport.name)}</span>
            <div class="match-city">📍 ${escHtml(user.city || "Kota tidak diketahui")}</div>
            <div class="match-bio">${escHtml(user.bio || "Belum ada bio.")}</div>
            <div class="match-actions">
                ${addBtnHtml}
                <button class="btn-chat" onclick="window.location.href='chat.html'" title="Chat">💬</button>
            </div>
        </div>
    `;
    return card;
}
 
// ============================================================
// TAMBAH TEMAN
// ============================================================
window.addFriend = async function(targetUid, targetName) {
    const btn = document.getElementById(`add-${targetUid}`);
    if (!btn || btn.disabled) return;
    btn.disabled     = true;
    btn.textContent  = "Mengirim...";
 
    try {
        const existing = await getDocs(
            query(collection(db, "friendRequests"),
                  where("senderUid",   "==", currentUser.uid),
                  where("receiverUid", "==", targetUid))
        );
        if (!existing.empty) {
            btn.textContent = "⏳ Terkirim";
            btn.classList.add("btn-pending-friend");
            showToast("Permintaan sudah dikirim sebelumnya.");
            return;
        }
 
        await addDoc(collection(db, "friendRequests"), {
            senderUid:   currentUser.uid,
            receiverUid: targetUid,
            status:      "pending",
            createdAt:   Date.now()
        });
 
        sentUids.add(targetUid);
        btn.textContent = "⏳ Terkirim";
        btn.classList.add("btn-pending-friend");
        showToast(`✅ Permintaan dikirim ke ${targetName}!`);
    } catch (err) {
        console.error(err);
        btn.disabled    = false;
        btn.textContent = "➕ Tambah Teman";
        showToast("Gagal mengirim permintaan.");
    }
};
 
// ============================================================
// RESET & REROLL
// ============================================================
window.resetAll = function() {
    selectedSport  = null;
    selectedMode   = null;
    invitedFriends = [];
    allMatchPool   = [];
    matchTempStart = '--:--';
    matchTempEnd   = '--:--';
 
    document.querySelectorAll(".sport-card").forEach(c => c.classList.remove("selected"));
    document.getElementById("selectedSportInfo").style.display = "none";
    document.getElementById("btnStep1").disabled = true;
 
    const modeEl   = document.getElementById("modeSelectorWrapper");
    const bannerEl = document.querySelector(".invited-in-match");
    if (modeEl)   modeEl.remove();
    if (bannerEl) bannerEl.remove();
 
    goToStep(1);
};
 
window.rerollMatches = function() {
    const cards   = document.getElementById("matchCards");
    const noMatch = document.getElementById("noMatchMsg");
    const needed  = selectedMode?.playersNeeded
        ? selectedMode.playersNeeded - 1 - invitedFriends.length
        : null;
 
    renderMatchResults(cards, noMatch, needed);
    showToast("🔄 Menampilkan kombinasi partner baru!");
};
 
// ============================================================
// NAVIGASI STEP
// ============================================================
window.goToStep = function(n) {
    document.querySelectorAll(".page-step").forEach(p => p.classList.remove("active"));
    document.getElementById(`page-step-${n}`).classList.add("active");
 
    for (let i = 1; i <= 3; i++) {
        const dot = document.getElementById(`step-dot-${i}`);
        dot.classList.remove("active", "done");
        if (i < n)  dot.classList.add("done");
        if (i === n) dot.classList.add("active");
    }
    for (let i = 1; i <= 2; i++) {
        document.getElementById(`line-${i}`).classList.toggle("done", i < n);
    }
};
 
// ============================================================
// HELPERS
// ============================================================
function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
}
 
function showToast(msg) {
    const toast = document.getElementById("toast");
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3000);
}
 
function delay(ms) {
    return new Promise(res => setTimeout(res, ms));
}
 
function escHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}