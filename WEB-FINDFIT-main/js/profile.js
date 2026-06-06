import { auth, db } from "./firebase-config.js";
 
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
 
import {
  doc,
  getDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
 
let currentUid      = null;
let currentUserData = null;
let newPhoto        = null;
let newBackground   = null;
window.scheduleSlots = [];
 
onAuthStateChanged(auth, async function(user) {
  if (!user) { window.location.href = '../index.html'; return; }
  currentUid = user.uid;
  localStorage.setItem('currentUser', user.uid);
  await loadProfile();
});
 
// ============================================================
// LOAD PROFIL
// ============================================================
async function loadProfile() {
  const loading     = document.getElementById('loading');
  const pageContent = document.getElementById('pageContent');
 
  try {
    const userSnap = await getDoc(doc(db, "users", currentUid));
    if (!userSnap.exists()) {
      alert('Data profil belum ditemukan.');
      window.location.href = '../index.html';
      return;
    }
 
    currentUserData = userSnap.data();

    // Hitung jumlah teman dari koleksi "friends"
    let friendCount = 0;
    const friendsSnap = await getDocs(
      query(collection(db, "friends"),
            where("users", "array-contains", currentUid))
    );
    friendCount = friendsSnap.size;
 
    const photo           = currentUserData.photo           || '../assets/logobulat.png';
    const name            = currentUserData.name            || 'User FindFit';
    const sport           = currentUserData.sport           || 'Olahraga';
    const city            = currentUserData.city            || 'Kota';
    const bio             = currentUserData.bio             || 'Belum ada bio.';
    const sportDays       = currentUserData.sportDays       || [];
    const sportTimeRanges = currentUserData.sportTimeRanges || [];
    const background      = currentUserData.background      || null;
    const isPro           = currentUserData.isPro           === true;
    
    // Set background cover
    const coverEl = document.querySelector('.cover');
    if (background) {
      coverEl.style.backgroundImage = `url('${background}')`;
      coverEl.style.backgroundSize = 'cover';
      coverEl.style.backgroundPosition = 'center';
    } else {
      coverEl.style.background = 'linear-gradient(135deg, #6C5CE7, #9B59D0)';
    }
    newBackground = background;
 
    // ── Isi elemen dasar ─────────────────────────────────
    document.getElementById('profilePhoto').src       = photo;
    document.getElementById('profileName').innerText  = name;
    document.getElementById('profileSport').innerText = sport;
    document.getElementById('profileCity').innerText  = city;
    document.getElementById('profileBio').innerText   = bio;
    document.getElementById('sportBadge').innerText   = sport;
    document.getElementById('cityBadge').innerText    = city;
    document.getElementById('memberBadge').innerText  = isPro ? 'Pro Member' : 'Free Member';
    document.getElementById('memberStatus').innerText = isPro ? 'Pro' : 'Free';
    document.getElementById('eventCount').innerText   = currentUserData.eventsJoined || 0;
    document.getElementById('matchCount').innerText   = currentUserData.matchCount   || 0;
    document.getElementById('friendCount').innerText  = friendCount;
 
    // Waktu free
    let timeText = 'Belum diatur';
    if (sportDays.length > 0) {
      const daysStr  = sportDays.join(', ');
      const rangeStr = sportTimeRanges.length > 0
          ? sportTimeRanges.map(r => `${r.start}-${r.end}`).join(', ')
          : '';
      timeText = rangeStr ? `${daysStr} (${rangeStr})` : daysStr;
    }
    const profileTimeEl = document.getElementById('profileTime');
    if (profileTimeEl) profileTimeEl.innerText = timeText;
 
    // ── Isi form edit ──────────────────────────────────
    document.getElementById('editName').value  = name;
    document.getElementById('editCity').value  = city;
    document.getElementById('editSport').value = sport;
    document.getElementById('editBio').value   = bio;
    document.getElementById('previewPhoto').src = photo;
 
    document.querySelectorAll('.day-btn').forEach(btn => {
      btn.classList.toggle('selected', sportDays.includes(btn.dataset.day));
    });
    scheduleSlots = [...sportTimeRanges];
    renderSlots();
    newPhoto = photo;
 
    // ── Terapkan styling Pro ────────────────────────────
    applyProStyling(isPro);
 
    loading.style.display     = 'none';
    pageContent.style.display = 'block';
 
  } catch (error) {
    console.error(error);
    loading.innerText = 'Gagal memuat profil T-T';
  }
}
 
// ============================================================
// FITUR PRO — Avatar border animasi & badge khusus
// ============================================================
function applyProStyling(isPro) {
  const photoEl     = document.getElementById('profilePhoto');
  const nameEl      = document.getElementById('profileName');
  const memberBadge = document.getElementById('memberBadge');
 
  // Bersihkan styling lama
  if (photoEl) photoEl.classList.remove('photo-pro-border');
  const oldBadge = document.getElementById('proNameBadge');
  if (oldBadge) oldBadge.remove();
  const oldBox = document.getElementById('proStatBox');
  if (oldBox)  oldBox.remove();
 
  if (!isPro) return;
 
  // 1) Border animasi foto profil
  if (photoEl) photoEl.classList.add('photo-pro-border');
 
  // 2) Badge PRO inline setelah nama
  if (nameEl) {
    const badge = document.createElement('span');
    badge.id          = 'proNameBadge';
    badge.className   = 'pro-name-badge';
    badge.textContent = '⚡ PRO';
    nameEl.insertAdjacentElement('afterend', badge);
  }
 
  // 3) Member badge warna Pro
  if (memberBadge) {
    memberBadge.style.background = 'linear-gradient(135deg, #6C5CE7, #a855f7)';
    memberBadge.style.color      = 'white';
    memberBadge.textContent      = '⚡ Pro Member';
  }
 
  // 4) Info sisa matching Pro (unlimited)
  const statsEl = document.querySelector('.stats');
  if (statsEl) {
    const proBox = document.createElement('div');
    proBox.id        = 'proStatBox';
    proBox.className = 'stat-card stat-card-pro';
    proBox.innerHTML = `
      <h2>∞</h2>
      <p>Matching Pro</p>
    `;
    statsEl.appendChild(proBox);
  }
}
 
// ============================================================
// MODAL EDIT
// ============================================================
window.openEditModal = function() {
  document.getElementById('editModal').style.display = 'flex';
};
window.closeEditModal = function() {
  document.getElementById('editModal').style.display = 'none';
};
 
// ============================================================
// CIRCULAR CLOCK LOGIC
// ============================================================
let currentPickMode = 'start';
let tempHour = '00';
let tempStart = '--:--';
let tempEnd   = '--:--';
 
window.openScheduleModal = function() {
  document.getElementById('scheduleModal').style.display = 'flex';
  setPickMode('start');
};
window.closeScheduleModal = function() {
  document.getElementById('scheduleModal').style.display = 'none';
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
      num.className  = 'clock-number';
      num.style.left = (120 + r * Math.cos(rad)) + 'px';
      num.style.top  = (120 + r * Math.sin(rad)) + 'px';
      num.innerText  = i === 0 ? '00' : i;
      num.onclick    = () => selectHour(i, angle, r);
      container.appendChild(num);
    }
  } else {
    for (let i = 0; i < 60; i += 5) {
      const angle = (i / 5) * 30 - 90;
      const rad   = angle * Math.PI / 180;
      const num   = document.createElement('div');
      num.className  = 'clock-number';
      num.style.left = (120 + radius * Math.cos(rad)) + 'px';
      num.style.top  = (120 + radius * Math.sin(rad)) + 'px';
      num.innerText  = i < 10 ? '0' + i : i;
      num.onclick    = () => selectMinute(i, angle, radius);
      container.appendChild(num);
    }
  }
}
 
window.setPickMode = function(mode) {
  currentPickMode = mode;
  document.getElementById('boxStartTime').style.opacity = mode === 'start' ? '1' : '0.6';
  document.getElementById('boxEndTime').style.opacity   = mode === 'end'   ? '1' : '0.6';
  const hand = document.getElementById('clockHand');
  if (hand) { hand.style.transform = 'translate(-50%,-100%) rotate(0deg)'; hand.style.height = '0px'; }
  renderClock('hour');
};
 
window.selectHour = function(h, angle, r) {
  const hand = document.getElementById('clockHand');
  hand.style.transform = `translate(-50%,-100%) rotate(${angle + 90}deg)`;
  hand.style.height    = r + 'px';
  tempHour = h.toString().padStart(2, '0');
  renderClock('minute');
};
 
window.selectMinute = function(m, angle, r) {
  const hand = document.getElementById('clockHand');
  hand.style.transform = `translate(-50%,-100%) rotate(${angle + 90}deg)`;
  hand.style.height    = r + 'px';
  const formatted = tempHour + ':' + m.toString().padStart(2, '0');
  if (currentPickMode === 'start') {
    tempStart = formatted;
    document.getElementById('dispStartTime').innerText = formatted;
    setPickMode('end');
  } else {
    tempEnd = formatted;
    document.getElementById('dispEndTime').innerText = formatted;
    renderClock('hour');
  }
};
 
window.addTimeSlot = function() {
  if (tempStart !== '--:--' && tempEnd !== '--:--') {
    scheduleSlots.push({ start: tempStart, end: tempEnd });
    renderSlots();
    tempStart = '--:--'; tempEnd = '--:--';
    document.getElementById('dispStartTime').innerText = '--:--';
    document.getElementById('dispEndTime').innerText   = '--:--';
    setPickMode('start');
  } else {
    alert('Pilih jam mulai dan jam selesai terlebih dahulu.');
  }
};
 
window.removeSlot = function(idx) {
  scheduleSlots.splice(idx, 1);
  renderSlots();
};
 
window.renderSlots = function() {
  const list = document.getElementById('slotList');
  if (!list) return;
  list.innerHTML = '';
  scheduleSlots.forEach((slot, idx) => {
    list.innerHTML += `
      <div class="slot-card">
        <span>Sesi ${idx + 1}: ${slot.start} - ${slot.end}</span>
        <span class="slot-del" onclick="removeSlot(${idx})">✕</span>
      </div>
    `;
  });
};
 
window.saveSchedule = function() {
  closeScheduleModal();
};
 
// ── Day button toggle ──
document.querySelectorAll('.day-btn').forEach(btn => {
  btn.addEventListener('click', function() { this.classList.toggle('selected'); });
});
 
// ── Preview foto profil ──
document.getElementById('editPhoto').addEventListener('change', function() {
  const file = this.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      newPhoto = e.target.result;
      document.getElementById('previewPhoto').src = newPhoto;
    };
    reader.readAsDataURL(file);
  }
});

// ── Upload background profil ──
const editBackgroundInput = document.getElementById('editBackground');
if (editBackgroundInput) {
  editBackgroundInput.addEventListener('change', function() {
    const file = this.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        newBackground = e.target.result;
        const coverEl = document.querySelector('.cover');
        coverEl.style.backgroundImage = `url('${newBackground}')`;
        coverEl.style.backgroundSize = 'cover';
        coverEl.style.backgroundPosition = 'center';
      };
      reader.readAsDataURL(file);
    }
  });
}
 
// ============================================================
// SIMPAN PROFIL
// ============================================================
window.saveProfile = async function() {
  const name            = document.getElementById('editName').value.trim();
  const city            = document.getElementById('editCity').value;
  const sport           = document.getElementById('editSport').value;
  const sportDays       = Array.from(document.querySelectorAll('#schedDays .day-btn.selected')).map(b => b.dataset.day);
  const sportTimeRanges = scheduleSlots;
  const bio             = document.getElementById('editBio').value.trim();
 
  if (!name || !city || !sport) {
    alert('Nama, kota, dan olahraga wajib diisi.');
    return;
  }
 
  try {
    await updateDoc(doc(db, "users", currentUid), {
      name, city, sport, bio, sportDays, sportTimeRanges,
      photo: newPhoto,
      background: newBackground,
      updatedAt: Date.now()
    });
    alert('Profil berhasil diperbarui 🔥');
    closeEditModal();
    await loadProfile();
  } catch (error) {
    alert('Gagal menyimpan profil: ' + error.message);
  }
};
 
// ============================================================
// LOGOUT
// ============================================================
window.logout = async function() {
  await signOut(auth);
  localStorage.removeItem('currentUser');
  window.location.href = '../index.html';
};