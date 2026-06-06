import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, getDocs, doc, deleteDoc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let currentUid = null;
let events = [];

onAuthStateChanged(auth, async function (user) {
    if (!user) {
        window.location.href = '../index.html';
        return;
    }
    currentUid = user.uid;
    await checkAdminAccess();
});

async function checkAdminAccess() {
    try {
        const userRef = doc(db, "users", currentUid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
            const userData = userSnap.data();
            if (userData.role === 'admin') {
                loadStats();
                loadCommunities();
                await loadEvents();
            } else {
                alert('Akses Ditolak! Halaman ini khusus Administrator.');
                window.location.href = 'event.html';
            }
        } else {
            alert('User tidak ditemukan.');
            window.location.href = '../index.html';
        }
    } catch (error) {
        console.error("Error checking admin:", error);
        window.location.href = 'event.html';
    }
}

async function loadEvents() {
    const tbody = document.getElementById('adminEventsList');
    tbody.innerHTML = '<tr><td colspan="6" class="loading-text">Memuat data event...</td></tr>';

    try {
        const eventsRef = collection(db, "events");
        const snapshot = await getDocs(eventsRef);
        
        events = [];
        snapshot.forEach(doc => {
            events.push({ id: doc.id, ...doc.data() });
        });
        
        // Sort by createdAt descending
        events.sort((a, b) => b.createdAt - a.createdAt);
        
        document.getElementById('statEvents').innerText = events.length;
        renderTable();
    } catch (error) {
        console.error("Gagal memuat event:", error);
        tbody.innerHTML = '<tr><td colspan="6" class="loading-text" style="color:red;">Gagal memuat data dari database.</td></tr>';
    }
}

async function loadStats() {
    try {
        // Load Pro Users Count
        const usersRef = collection(db, "users");
        const usersSnap = await getDocs(usersRef);
        let proCount = 0;
        usersSnap.forEach(doc => {
            if (doc.data().isPro === true) {
                proCount++;
            }
        });
        document.getElementById('statProUsers').innerText = proCount;

        // Load Revenue from transactions collection
        const transRef = collection(db, "transactions");
        const transSnap = await getDocs(transRef);
        let totalRevenue = 0;
        transSnap.forEach(doc => {
            const data = doc.data();
            if (data.price) {
                totalRevenue += data.price;
            }
        });
        document.getElementById('statRevenue').innerText = 'Rp ' + totalRevenue.toLocaleString('id-ID');

    } catch (error) {
        console.error("Gagal memuat statistik:", error);
    }
}

let communities = [];
async function loadCommunities() {
    const tbody = document.getElementById('adminCommunitiesList');
    try {
        const commRef = collection(db, "communities");
        const snapshot = await getDocs(commRef);
        communities = [];
        snapshot.forEach(doc => {
            communities.push({ id: doc.id, ...doc.data() });
        });
        
        document.getElementById('statCommunities').innerText = communities.length;
        renderCommunities();
    } catch (error) {
        console.error("Gagal memuat komunitas:", error);
        tbody.innerHTML = '<tr><td colspan="5" class="loading-text" style="color:red;">Gagal memuat data komunitas.</td></tr>';
    }
}

function renderCommunities() {
    const tbody = document.getElementById('adminCommunitiesList');
    if (communities.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="loading-text">Belum ada komunitas.</td></tr>';
        return;
    }
    tbody.innerHTML = '';
    communities.forEach((comm, index) => {
        const name = comm.name || 'Tanpa Nama';
        const sport = comm.sport || '-';
        const membersCount = comm.members ? comm.members.length : 0;
        
        tbody.innerHTML += `
            <tr>
                <td>${index + 1}</td>
                <td><strong>${name}</strong><br><small style="color:#666;">ID: ${comm.id}</small></td>
                <td>${sport}</td>
                <td>${membersCount} Anggota</td>
                <td>
                    <button class="action-btn" onclick="deleteCommunity('${comm.id}')">Hapus</button>
                </td>
            </tr>
        `;
    });
}

window.deleteCommunity = async function(commId) {
    const confirmDelete = confirm("Apakah kamu yakin ingin menghapus komunitas ini?");
    if (!confirmDelete) return;

    try {
        await deleteDoc(doc(db, "communities", commId));
        alert("Komunitas berhasil dihapus!");
        await loadCommunities();
    } catch (error) {
        console.error("Gagal menghapus komunitas:", error);
        alert("Gagal menghapus komunitas: " + error.message);
    }
}

function renderTable() {
    const tbody = document.getElementById('adminEventsList');
    
    if (events.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="loading-text">Belum ada event yang didaftarkan.</td></tr>';
        return;
    }

    tbody.innerHTML = '';
    
    events.forEach((event, index) => {
        // Fallback for missing fields just in case
        const title = event.title || 'Tanpa Judul';
        const date = event.date || '-';
        const location = event.location || '-';
        const imageSrc = event.image || 'https://via.placeholder.com/120x70?text=No+Image';

        tbody.innerHTML += `
            <tr>
                <td>${index + 1}</td>
                <td><img src="${imageSrc}" class="event-banner-img" alt="Banner"></td>
                <td><strong>${title}</strong><br><small style="color:#666;">ID: ${event.id}</small></td>
                <td>${date}</td>
                <td>${location}</td>
                <td>
                    <button class="action-btn" onclick="deleteEvent('${event.id}')">Hapus</button>
                </td>
            </tr>
        `;
    });
}

window.deleteEvent = async function(eventId) {
    const confirmDelete = confirm("Apakah kamu yakin ingin menghapus event ini? Tindakan ini tidak dapat dibatalkan.");
    if (!confirmDelete) return;

    try {
        await deleteDoc(doc(db, "events", eventId));
        alert("Event berhasil dihapus!");
        // Reload table
        await loadEvents();
    } catch (error) {
        console.error("Gagal menghapus event:", error);
        alert("Gagal menghapus event: " + error.message);
    }
}

window.logout = async function () {
    await signOut(auth);
    localStorage.removeItem('currentUser');
    window.location.href = '../index.html';
}
