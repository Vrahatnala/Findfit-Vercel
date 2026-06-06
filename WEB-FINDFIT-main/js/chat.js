import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, getDoc, getDocs, addDoc, updateDoc, setDoc,
  collection, onSnapshot, orderBy, query,
  serverTimestamp, arrayUnion, arrayRemove, where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ─── STATE ───────────────────────────────────────────────────────────────────
let currentUser = null;
let currentUserData = null;
let currentChatId = null;       // chatId yang sedang aktif
let currentIsComm = true;       // apakah chat aktif adalah komunitas?
let unsubMessages = null;       // unsubscribe listener pesan
let selectedLocation = null;    // menyimpan lokasi sementara sebelum dikirim

// ─── AUTH ─────────────────────────────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = '../index.html'; return; }
  currentUser = user;

  const snap = await getDoc(doc(db, "users", user.uid));
  if (snap.exists()) currentUserData = snap.data();

  requestNotificationPermission();

  // Load sidebar dulu
  await loadCommunities();
  await loadFriends();

  // Cek apakah diarahkan dari community.html via localStorage
  const commId = localStorage.getItem('openCommunityChat');
  const commName = localStorage.getItem('openCommunityChatName');

  if (commId && commName) {
    // Bersihkan localStorage
    localStorage.removeItem('openCommunityChat');
    localStorage.removeItem('openCommunityChatName');

    // Ambil data komunitas untuk mengisi info sidebar
    const cSnap = await getDoc(doc(db, "communities", commId));
    const cData = cSnap.exists() ? { id: commId, ...cSnap.data() } : null;
    const isOwner = cData?.createdBy === currentUser.uid;
    const isAdmin = (cData?.admins || []).includes(currentUser.uid);

    switchChat(commId, commName, true, isOwner || isAdmin, cData);

    // Highlight item komunitas yang bersangkutan di sidebar
    highlightSidebarItem(commId);
  } else {
    // Default: buka FindFit Community
    switchChat('community', 'FindFit Community', true);
  }
});

// ─── NOTIFIKASI ───────────────────────────────────────────────────────────────
function requestNotificationPermission() {
  if ("Notification" in window && Notification.permission === "default")
    Notification.requestPermission();
}
function showNotification(title, body) {
  if ("Notification" in window && Notification.permission === "granted")
    new Notification(title, { body, icon: "../assets/logobulat.png" });
}

// ─── HIGHLIGHT SIDEBAR ITEM ───────────────────────────────────────────────────
function highlightSidebarItem(chatId) {
  document.querySelectorAll('.friend-item').forEach(el => {
    el.classList.remove('active-chat');
  });
  const target = document.querySelector(`.friend-item[data-chatid="${chatId}"]`);
  if (target) target.classList.add('active-chat');
}

// ─── LOAD KOMUNITAS DI SIDEBAR ────────────────────────────────────────────────
async function loadCommunities() {
  const container = document.getElementById('communityContainer');

  // Default FindFit Community selalu ada
  container.innerHTML = `
    <div class="friend-item" data-chatid="community" onclick="switchChat('community','FindFit Community',true)">
      <div class="avatar community-avatar">FF</div>
      <div class="friend-info">
        <div class="friend-name">FindFit Community</div>
        <div class="friend-status">Grup semua member</div>
      </div>
    </div>
  `;

  // Komunitas yang user ini ikuti
  const q = query(
    collection(db, "communities"),
    where("members", "array-contains", currentUser.uid)
  );
  const snap = await getDocs(q);

  snap.forEach((commDoc) => {
    const comm = commDoc.data();
    const isOwner = comm.createdBy === currentUser.uid;
    const isAdmin = (comm.admins || []).includes(currentUser.uid);
    const initials = (comm.name || 'C').slice(0, 2).toUpperCase();
    const pending = comm.pending || [];
    const canManage = isOwner || isAdmin;

    const item = document.createElement('div');
    item.className = 'friend-item';
    item.dataset.chatid = commDoc.id;
    item.onclick = () => switchChat(commDoc.id, comm.name, true, canManage, { ...comm, id: commDoc.id });
    item.innerHTML = `
      <div class="avatar community-avatar">${initials}</div>
      <div class="friend-info">
        <div class="friend-name">${comm.name}</div>
        <div class="friend-status">
          ${comm.type === 'private' ? '🔒 Private' : '🌐 Publik'} · 
          ${(comm.members || []).length} member
          ${comm.sport ? ` · ${comm.sport}` : ''}
        </div>
      </div>
      ${canManage && pending.length > 0
        ? `<span class="pending-badge">${pending.length}</span>`
        : ''}
    `;
    container.appendChild(item);
  });
}

// ─── LOAD TEMAN DI SIDEBAR ────────────────────────────────────────────────────
async function loadFriends() {
  const container = document.getElementById('friendContainer');
  container.innerHTML = '';

  const q = query(
    collection(db, "friends"),
    where("users", "array-contains", currentUser.uid)
  );
  const snap = await getDocs(q);

  if (snap.empty) {
    container.innerHTML = '<div class="empty-box">Belum ada teman</div>';
    return;
  }

  for (const friendDoc of snap.docs) {
    const data = friendDoc.data();
    const users = data.users || [];
    const friendId = users.find(uid => uid !== currentUser.uid);
    if (!friendId) continue;

    const userSnap = await getDoc(doc(db, "users", friendId));
    if (!userSnap.exists()) continue;

    const friend = userSnap.data();
    const initials = (friend.name || 'U').slice(0, 2).toUpperCase();
    const chatId = friendDoc.id;

    const item = document.createElement('div');
    item.className = 'friend-item';
    item.dataset.chatid = chatId;
    item.onclick = () => switchChat(chatId, friend.name, false, false, friend);
    item.innerHTML = `
      ${friend.photo
        ? `<img src="${friend.photo}" class="avatar" style="object-fit:cover; border-radius:50%;">`
        : `<div class="avatar">${initials}</div>`
      }
      <div class="friend-info">
        <div class="friend-name">${friend.name || 'User'}</div>
        <div class="friend-status">Teman</div>
      </div>
    `;
    container.appendChild(item);
  }
}

// ─── SWITCH CHAT ──────────────────────────────────────────────────────────────
window.switchChat = function (chatId, chatName, isCommunity, canManage = false, extraData = null) {
  currentChatId = chatId;
  currentIsComm = isCommunity;

  // Highlight item aktif di sidebar
  highlightSidebarItem(chatId);

  // Update header chat
  const initials = (chatName || 'C').slice(0, 2).toUpperCase();
  document.getElementById('chatTopAvatar').textContent = initials;
  document.getElementById('chatTitle').textContent = chatName || 'Chat';

  // Subtitle & badge pending
  if (isCommunity) {
    const members = extraData?.members?.length || 0;
    const sport = extraData?.sport ? ` · ${extraData.sport}` : '';
    document.getElementById('chatSubtitle').textContent = members
      ? `${members} anggota${sport}`
      : 'Grup komunitas';
  } else {
    document.getElementById('chatSubtitle').textContent = 'Percakapan pribadi';
  }

  // Panel request join (khusus owner/admin komunitas private)
  const reqPanel = document.getElementById('requestPanel');
  if (canManage && extraData?.type === 'private' && isCommunity) {
    reqPanel.style.display = 'block';
    loadJoinRequests(chatId, extraData);
  } else {
    reqPanel.style.display = 'none';
  }

  // Update info sidebar kanan
  updateInfoSidebar(chatName, isCommunity, canManage, extraData);

  // Mulai listen pesan
  listenMessages(chatId, !isCommunity);
};

// ─── UPDATE INFO SIDEBAR KANAN ────────────────────────────────────────────────
function updateInfoSidebar(chatName, isCommunity, canManage, data) {
  const initials = (chatName || 'C').slice(0, 2).toUpperCase();
  document.getElementById('infoAvatar').textContent = initials;
  document.getElementById('infoName').textContent = chatName || 'Chat';

  const communitySection = document.getElementById('communityInfoSection');
  const infoActions = document.getElementById('infoActions');
  const infoType = document.getElementById('infoType');
  const infoDesc = document.getElementById('infoDesc');

  if (isCommunity && data) {
    const members = data.members?.length || 0;
    const maxMem = data.maxMembers ? `/${data.maxMembers}` : '';
    const typeLabel = data.type === 'private' ? '🔒 Private' : '🌐 Publik';

    infoType.textContent = typeLabel;
    infoDesc.textContent = data.description || 'Komunitas olahraga FindFit.';

    communitySection.style.display = 'block';
    document.getElementById('communityStats').innerHTML = `
      <div class="stat-pill">👥 <strong>${members}${maxMem}</strong> anggota</div>
      ${data.sport ? `<div class="stat-pill">🏃 <strong>${data.sport}</strong></div>` : ''}
      <div class="stat-pill">${typeLabel}</div>
    `;

    infoActions.innerHTML = '';
    if (canManage) {
      infoActions.innerHTML = `
        <button class="info-action-btn" onclick="window.location.href='community.html'">
          ⚙️ Kelola di Komunitas
        </button>
      `;
    } else if (data.id && data.id !== 'community') {
      infoActions.innerHTML = `
        <button class="info-action-btn danger" onclick="leaveCommunityFromChat('${data.id}','${chatName}')">
          🚪 Keluar Komunitas
        </button>
      `;
    }
  } else if (!isCommunity && data) {
    // Chat pribadi
    infoType.textContent = 'Teman';
    infoDesc.textContent = data.bio || 'Member FindFit.';
    communitySection.style.display = 'none';
    infoActions.innerHTML = '';
  } else {
    // Default community
    infoType.textContent = 'Grup semua member';
    infoDesc.textContent = 'Gabung komunitas olahraga, temukan partner workout, dan mulai perjalanan fitness kamu bersama FindFit.';
    communitySection.style.display = 'none';
    infoActions.innerHTML = '';
  }
}

// ─── TOGGLE INFO SIDEBAR ──────────────────────────────────────────────────────
window.toggleInfoSidebar = function () {
  const sidebar = document.getElementById('infoSidebar');
  sidebar.classList.toggle('hidden');
};

// ─── LISTEN PESAN ─────────────────────────────────────────────────────────────
function listenMessages(chatId, isPrivate = false) {
  if (unsubMessages) unsubMessages();

  const colRef = isPrivate
    ? collection(db, "privateChats", chatId, "messages")
    : collection(db, "Chatsystem", chatId, "messages");

  const q = query(colRef, orderBy("timestamp", "asc"));

  unsubMessages = onSnapshot(q, (snapshot) => {
    const container = document.getElementById('messages');
    container.innerHTML = '';

    if (snapshot.empty) {
      container.innerHTML = `
        <div class="empty-chat">
          <div class="empty-chat-icon">💬</div>
          <h2>Belum ada pesan</h2>
          <p>Jadilah yang pertama menulis pesan!</p>
        </div>`;
      return;
    }

    snapshot.forEach((d) => renderMessage(d.data(), !isPrivate));
    container.scrollTop = container.scrollHeight;
  });
}

// ─── RENDER PESAN ─────────────────────────────────────────────────────────────
function renderMessage(msg, isCommunity) {
  const container = document.getElementById('messages');
  const isMe = msg.senderId === currentUser.uid;

  const time = msg.timestamp
    ? new Date(msg.timestamp.toDate()).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    : '';

  let scheduleHTML = '';
  if (msg.schedule) {
    const fmt = new Date(msg.schedule).toLocaleString('id-ID', {
      weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
    });
    scheduleHTML = `
      <div class="schedule-box" onclick="setReminder('${msg.schedule}','${msg.text}')">
        📅 <strong>Jadwal:</strong> ${fmt}
        <span class="set-alarm-btn">⏰ Set Alarm</span>
      </div>`;
  }

  let locationHTML = '';
  if (msg.isLocation && msg.mapsUrl) {
    const gmapsUrl = msg.mapsUrl.includes('google.com')
      ? msg.mapsUrl
      : `https://maps.google.com/?q=${msg.lat},${msg.lon}`;

    locationHTML = `
    <div class="location-box" onclick="window.open('${gmapsUrl}','_blank')">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="font-size:20px;">📍</span>
        <div>
          <div style="font-weight:700;font-size:13px;">${msg.locationName || 'Lokasi'}</div>
          <div style="font-size:11px;opacity:0.7;">Buka di Google Maps →</div>
        </div>
      </div>
    </div>`;
  }
  const wrapper = document.createElement('div');
  wrapper.className = `message-wrapper ${isMe ? 'me' : 'other'}`;

  if (isMe) {
    wrapper.innerHTML = `
      <div class="msg-content">
        <div class="message me">
          ${msg.isLocation ? locationHTML : msg.text}${scheduleHTML}
          <span class="msg-time">${time}</span>
        </div>
      </div>`;
  } else {
    wrapper.innerHTML = `
      <img src="${msg.senderPhoto || '../assets/logobulat.png'}" class="chat-avatar-img" onerror="this.src='../assets/logobulat.png'">
      <div class="msg-content">
        ${isCommunity ? `<span class="msg-name">${msg.senderName || 'User'}</span>` : ''}
        <div class="message other">
          ${msg.isLocation ? locationHTML : msg.text}${scheduleHTML}
          <span class="msg-time">${time}</span>
        </div>
      </div>`;
  }
  container.appendChild(wrapper);
}

// ─── KIRIM PESAN ──────────────────────────────────────────────────────────────
window.sendMessage = async function () {
  const input = document.getElementById('messageInput');
  const schedule = document.getElementById('scheduleInput')?.value || null;
  const text = input.value.trim();
  if (!text || !currentUser || !currentUserData || !currentChatId) return;

  const colRef = currentIsComm
    ? collection(db, "Chatsystem", currentChatId, "messages")
    : collection(db, "privateChats", currentChatId, "messages");

  try {
    await addDoc(colRef, {
      text,
      senderId: currentUser.uid,
      senderName: currentUserData.name || 'User',
      senderPhoto: currentUserData.photo || '',
      timestamp: serverTimestamp(),
      schedule: schedule || null
    });
    input.value = '';
    if (document.getElementById('scheduleInput'))
      document.getElementById('scheduleInput').value = '';
    hideSchedulePicker();
  } catch (err) {
    console.error(err);
    alert('Gagal kirim pesan: ' + err.message);
  }
};

window.handleKeyPress = (e) => { if (e.key === 'Enter') window.sendMessage(); };

// ─── SCHEDULE PICKER ──────────────────────────────────────────────────────────
window.toggleSchedulePicker = () => {
  const p = document.getElementById('schedulePicker');
  p.style.display = p.style.display === 'none' ? 'block' : 'none';
};
function hideSchedulePicker() {
  const p = document.getElementById('schedulePicker');
  if (p) p.style.display = 'none';
}

// ─── LOCATION PICKER (GPS otomatis) ──────────────────────────────────────────
window.toggleLocationPicker = function () {
  const p = document.getElementById('locationPicker');
  if (p.style.display === 'block') {
    p.style.display = 'none';
    return;
  }

  p.style.display = 'block';
  const resultsDiv = document.getElementById('locationResults');
  resultsDiv.innerHTML = '<div style="font-size:13px;color:#999;padding:8px 0;">📡 Mengambil lokasi kamu...</div>';
  document.getElementById('mapPreview').style.display = 'none';

  if (!navigator.geolocation) {
    resultsDiv.innerHTML = '<div style="font-size:13px;color:red;">Browser tidak mendukung GPS.</div>';
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;

      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`,
          { headers: { 'Accept-Language': 'id' } }
        );
        const data = await res.json();
        const shortName = data.display_name?.split(',').slice(0, 3).join(',') || 'Lokasi saya';
        const mapsUrl = `https://maps.google.com/?q=${lat},${lon}`;

        // Simpan ke selectedLocation
        selectedLocation = { lat, lon, display_name: data.display_name };

        // Preview peta
        const mapFrame = document.getElementById('mapFrame');
        mapFrame.src = `https://www.openstreetmap.org/export/embed.html?bbox=${lon - 0.005},${lat - 0.005},${lon + 0.005},${lat + 0.005}&layer=mapnik&marker=${lat},${lon}`;
        document.getElementById('mapPreview').style.display = 'block';

        resultsDiv.innerHTML = `
          <div style="background:white;border:1px solid #27ae60;border-radius:10px;padding:10px 14px;font-size:13px;display:flex;align-items:center;gap:10px;">
            <span style="font-size:18px;">📍</span>
            <span style="flex:1;color:#333;font-weight:600;">${shortName}</span>
            <button onclick="sendLocationMessage()"
              style="background:#27ae60;color:white;border:none;padding:6px 14px;border-radius:8px;cursor:pointer;font-weight:700;font-size:12px;font-family:DM Sans,sans-serif;">
              Kirim
            </button>
          </div>
          <div style="font-size:11px;color:#999;margin-top:6px;padding:0 4px;">
            Bukan lokasi yang tepat? 
            <span onclick="showManualSearch()" style="color:#6C5CE7;cursor:pointer;font-weight:700;">Cari manual →</span>
          </div>
        `;
      } catch (err) {
        console.error("Gagal reverse geocode:", err);
        resultsDiv.innerHTML = '<div style="font-size:13px;color:red;">Gagal mendapatkan nama lokasi. Pastikan koneksi internet stabil.</div>';
      }
    },
    (err) => {
      console.log('GPS error:', err.code, err.message);
      document.getElementById('locationResults').innerHTML = '';
      showManualSearch();
    },
    { enableHighAccuracy: false, timeout: 15000 }
  );
};

// Fallback manual search (muncul kalau GPS ditolak atau user mau cari tempat lain)
window.showManualSearch = function () {
  const resultsDiv = document.getElementById('locationResults');
  resultsDiv.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:6px;">
      <input type="text" id="locationSearchInput" placeholder="Contoh: GBK, Senayan, Jakarta..."
        style="flex:1;padding:8px 12px;border:1px solid #ddd;border-radius:10px;font-family:'DM Sans',sans-serif;font-size:13px;"
        onkeypress="if(event.key==='Enter') searchLocation()">
      <button onclick="searchLocation()"
        style="padding:8px 16px;background:#27ae60;color:white;border:none;border-radius:10px;font-weight:700;cursor:pointer;font-size:13px;">Cari</button>
    </div>
    <div id="manualSearchResults" style="display:flex;flex-direction:column;gap:6px;max-height:140px;overflow-y:auto;"></div>
  `;
};

window.searchLocation = async function () {
  const input = document.getElementById('locationSearchInput');
  if (!input) return;
  const q = input.value.trim();
  if (!q) return;

  const resultsTarget = document.getElementById('manualSearchResults') || document.getElementById('locationResults');
  resultsTarget.innerHTML = '<div style="font-size:12px;color:#999;">Mencari...</div>';

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=4&countrycodes=id`,
      { headers: { 'Accept-Language': 'id' } }
    );
    const data = await res.json();
    if (!data.length) { resultsTarget.innerHTML = '<div style="font-size:12px;color:#999;">Tidak ditemukan.</div>'; return; }

    resultsTarget.innerHTML = '';
    data.forEach(place => {
      const btn = document.createElement('button');
      btn.style.cssText = 'width:100%;text-align:left;padding:8px 12px;background:white;border:1px solid #ddd;border-radius:10px;cursor:pointer;font-size:12px;font-family:DM Sans,sans-serif;';
      btn.textContent = place.display_name;
      btn.onclick = () => selectLocation(place);
      resultsTarget.appendChild(btn);
    });
  } catch (err) {
    console.error("Gagal cari manual:", err);
    resultsTarget.innerHTML = '<div style="font-size:12px;color:red;">Gagal mencari.</div>';
  }
};

window.selectLocation = function(place) {
  const lat = parseFloat(place.lat);
  const lon = parseFloat(place.lon);
  selectedLocation = { lat, lon, display_name: place.display_name };

  const resultsDiv = document.getElementById('locationResults') || document.getElementById('manualSearchResults');
  const shortName = place.display_name.split(',').slice(0, 3).join(',');

  const mapFrame = document.getElementById('mapFrame');
  if(mapFrame) {
      mapFrame.src = `https://www.openstreetmap.org/export/embed.html?bbox=${lon - 0.005},${lat - 0.005},${lon + 0.005},${lat + 0.005}&layer=mapnik&marker=${lat},${lon}`;
      document.getElementById('mapPreview').style.display = 'block';
  }

  // Tampilkan tombol kirim di area results
  const mainResults = document.getElementById('locationResults');
  mainResults.innerHTML = `
    <div style="background:white;border:1px solid #27ae60;border-radius:10px;padding:10px 14px;font-size:13px;display:flex;align-items:center;gap:10px;">
      <span style="font-size:18px;">📍</span>
      <span style="flex:1;color:#333;font-weight:600;">${shortName}</span>
      <button onclick="sendLocationMessage()"
        style="background:#27ae60;color:white;border:none;padding:6px 14px;border-radius:8px;cursor:pointer;font-weight:700;font-size:12px;font-family:DM Sans,sans-serif;">
        Kirim
      </button>
    </div>
  `;
};

window.sendLocationMessage = async function () {
  if (!selectedLocation || !currentUser || !currentUserData || !currentChatId) return;

  const colRef = currentIsComm
    ? collection(db, "Chatsystem", currentChatId, "messages")
    : collection(db, "privateChats", currentChatId, "messages");

  try {
    await addDoc(colRef, {
      text: "Lokasi", // Fallback text
      senderId: currentUser.uid,
      senderName: currentUserData.name || 'User',
      senderPhoto: currentUserData.photo || '',
      timestamp: serverTimestamp(),
      schedule: null,
      isLocation: true,
      lat: selectedLocation.lat,
      lon: selectedLocation.lon,
      locationName: selectedLocation.display_name,
      mapsUrl: `https://maps.google.com/?q=${selectedLocation.lat},${selectedLocation.lon}`
    });
    
    // Reset dan tutup panel lokasi
    document.getElementById('locationPicker').style.display = 'none';
    selectedLocation = null;
  } catch (err) {
    console.error(err);
    alert('Gagal kirim lokasi: ' + err.message);
  }
};

// ─── SET REMINDER ─────────────────────────────────────────────────────────────
window.setReminder = function (scheduleStr, activityText) {
  const scheduleDate = new Date(scheduleStr);
  const diff = scheduleDate - new Date();
  if (diff <= 0) { alert('Jadwal ini sudah lewat!'); return; }

  const fmt = scheduleDate.toLocaleString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
  });
  alert(`⏰ Alarm diset untuk:\n${fmt}\n\nKamu akan diingatkan 10 menit sebelumnya!`);

  // Fungsi bunyikan alarm (Web Audio API — no file needed)
  function playAlarm(reps = 3) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < reps; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.5, ctx.currentTime + i * 0.6);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.6 + 0.5);
      osc.start(ctx.currentTime + i * 0.6);
      osc.stop(ctx.currentTime + i * 0.6 + 0.5);
    }
  }

  // 10 menit sebelum
  const reminderTime = diff - 10 * 60 * 1000;
  if (reminderTime > 0) {
    setTimeout(() => {
      playAlarm(2);
      showNotification('⏰ Reminder FindFit!', `10 menit lagi: ${activityText}`);
    }, reminderTime);
  }

  // Tepat waktu
  setTimeout(() => {
    playAlarm(5);
    showNotification('🏃 Waktunya Olahraga!', `Sekarang waktunya: ${activityText}`);
    // Tampilkan banner di halaman juga
    const banner = document.createElement('div');
    banner.style.cssText = 'position:fixed;top:100px;left:50%;transform:translateX(-50%);z-index:9999;background:#6C5CE7;color:white;padding:16px 28px;border-radius:20px;font-family:DM Sans,sans-serif;font-size:15px;font-weight:700;box-shadow:0 8px 30px rgba(108,92,231,0.4);';
    banner.textContent = `🏃 Waktunya: ${activityText}`;
    document.body.appendChild(banner);
    setTimeout(() => banner.remove(), 6000);
  }, diff);
};

// ─── LOAD JOIN REQUESTS (owner komunitas private) ─────────────────────────────
async function loadJoinRequests(commId, commData) {
  const list = document.getElementById('requestList');
  list.innerHTML = '';

  // Coba baca dari subcollection requests dulu (sesuai community.js baru)
  try {
    const reqSnap = await getDocs(
      query(collection(db, "communities", commId, "requests"), where("status", "==", "pending"))
    );

    if (!reqSnap.empty) {
      reqSnap.forEach(d => {
        const r = d.data();
        const item = document.createElement('div');
        item.className = 'request-item';
        item.innerHTML = `
          <span class="request-name">${r.name || r.uid}</span>
          <button class="approve-btn" onclick="approveRequest('${commId}','${r.uid}')">✓ Terima</button>
          <button class="reject-btn"  onclick="rejectRequest('${commId}','${r.uid}')">✕ Tolak</button>
        `;
        list.appendChild(item);
      });
      return;
    }
  } catch { }

  // Fallback: baca dari array pending (kompatibilitas lama)
  const pending = commData?.pending || [];
  if (pending.length === 0) {
    list.innerHTML = '<p style="padding:6px 0;font-size:12px;color:#999;">Tidak ada permintaan.</p>';
    return;
  }
  for (const uid of pending) {
    const userSnap = await getDoc(doc(db, "users", uid));
    const name = userSnap.exists() ? userSnap.data().name : uid;
    const item = document.createElement('div');
    item.className = 'request-item';
    item.innerHTML = `
      <span class="request-name">${name}</span>
      <button class="approve-btn" onclick="approveRequest('${commId}','${uid}')">✓ Terima</button>
      <button class="reject-btn"  onclick="rejectRequest('${commId}','${uid}')">✕ Tolak</button>
    `;
    list.appendChild(item);
  }
}

window.toggleRequestList = function () {
  const list = document.getElementById('requestList');
  list.style.display = list.style.display === 'none' ? 'block' : 'none';
};

window.approveRequest = async function (commId, uid) {
  const commRef = doc(db, "communities", commId);
  await updateDoc(commRef, { members: arrayUnion(uid), pending: arrayRemove(uid) });
  // Update subcollection juga
  try {
    await setDoc(doc(db, "communities", commId, "requests", uid), { status: 'approved' }, { merge: true });
  } catch { }
  const snap = await getDoc(commRef);
  loadJoinRequests(commId, snap.data());
  loadCommunities();
};

window.rejectRequest = async function (commId, uid) {
  const commRef = doc(db, "communities", commId);
  await updateDoc(commRef, { pending: arrayRemove(uid) });
  try {
    await setDoc(doc(db, "communities", commId, "requests", uid), { status: 'rejected' }, { merge: true });
  } catch { }
  const snap = await getDoc(commRef);
  loadJoinRequests(commId, snap.data());
};

// ─── LEAVE COMMUNITY DARI CHAT ────────────────────────────────────────────────
window.leaveCommunityFromChat = async function (commId, commName) {
  if (!confirm(`Keluar dari komunitas "${commName}"?`)) return;
  try {
    await updateDoc(doc(db, "communities", commId), {
      members: arrayRemove(currentUser.uid),
      admins: arrayRemove(currentUser.uid)
    });
    alert(`Kamu telah keluar dari ${commName}`);
    await loadCommunities();
    // Kembali ke default
    switchChat('community', 'FindFit Community', true);
  } catch (err) {
    alert('Gagal keluar: ' + err.message);
  }
};

// ─── FILTER SIDEBAR ───────────────────────────────────────────────────────────
window.filterSidebar = function () {
  const q = document.getElementById('sidebarSearch').value.toLowerCase();
  document.querySelectorAll('.friend-item').forEach(el => {
    const name = el.querySelector('.friend-name')?.textContent?.toLowerCase() || '';
    el.style.display = name.includes(q) ? '' : 'none';
  });
};

// ─── LOGOUT ───────────────────────────────────────────────────────────────────
window.logout = async function () {
  await signOut(auth);
  window.location.href = '../index.html';
};
