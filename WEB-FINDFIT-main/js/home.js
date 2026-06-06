// 1. IMPORT AREA
// Ambil koneksi pusat
import { auth, db } from "./firebase-config.js";

// Ambil asisten Google
import { 
    onAuthStateChanged, 
    signOut 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { 
    doc, 
    getDoc, 
    collection, 
    getDocs 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// 2. VARIABLE GLOBAL
let currentUserData = null;

// 3. CEK LOGIN & TAMPILKAN PROFIL
onAuthStateChanged(auth, async function(user) {
    if (!user) {
        window.location.href = '../index.html';
        return;
    }

    localStorage.setItem('currentUser', user.uid);
    
    try {
        const userRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
            currentUserData = userSnap.data();

            // Update UI Profil di Beranda
            const userPhoto = document.getElementById('userPhoto');
            const welcomeName = document.getElementById('welcomeName');
            const userSport = document.getElementById('userSport');
            const userCity = document.getElementById('userCity');

            if (userPhoto) userPhoto.src = currentUserData.photo || '../assets/logobulat.png';
            if (welcomeName) welcomeName.innerText = `Halo, ${currentUserData.name} 👋`;
            if (userSport) userSport.innerText = currentUserData.sport || 'Olahraga';
            if (userCity) userCity.innerText = currentUserData.city || 'Kota';

            // Muat Rekomendasi Partner
            await loadRecommendedUsers(user.uid);

            // Hilangkan Loading
            const loadingElem = document.getElementById('loading');
            const pageContent = document.getElementById('pageContent');
            if (loadingElem) loadingElem.style.display = 'none';
            if (pageContent) pageContent.style.display = 'block';
            
        } else {
            alert('Data profil belum ditemukan.');
            window.location.href = '../index.html';
        }
    } catch (error) {
        console.error("Error loading home:", error);
    }
});

// 4. LOGIKA REKOMENDASI PARTNER (Matchmaking)
async function loadRecommendedUsers(currentUid) {
    const matchesBox = document.getElementById('matchesBox');
    if (!matchesBox) return;

    matchesBox.innerHTML = '';
    const usersRef = collection(db, "users");
    const snapshot = await getDocs(usersRef);

    let users = [];
    snapshot.forEach(function(docItem) {
        const userData = docItem.data();
        // Jangan masukkan diri sendiri ke daftar rekomendasi
        if (userData.uid !== currentUid) {
            users.push(userData);
        }
    });

    // Hitung skor kecocokan
    users.sort(function(a, b) {
        let scoreA = 0;
        let scoreB = 0;
        
        // Skor +2 jika olahraga sama
        if (a.sport === currentUserData.sport) scoreA += 2;
        if (b.sport === currentUserData.sport) scoreB += 2;
        
        // Skor +1 jika kota sama
        if (a.city === currentUserData.city) scoreA += 1;
        if (b.city === currentUserData.city) scoreB += 1;
        
        return scoreB - scoreA; // Urutkan dari yang paling cocok
    });

    // Ambil 3 partner terbaik
    const recommended = users.slice(0, 3);

    if (recommended.length === 0) {
        matchesBox.innerHTML = `
            <div class="match-card">
                <div class="match-info">
                    <h3>Belum ada teman lain</h3>
                    <p>Nanti kalau ada user lain daftar, mereka otomatis muncul di sini.</p>
                    <span class="tag">Firebase Aktif</span>
                </div>
            </div>`;
        return;
    }

    recommended.forEach(function(friend) {
        let badge = 'Rekomendasi';
        if (friend.sport === currentUserData.sport) {
            badge = 'Hobi Cocok';
        } else if (friend.city === currentUserData.city) {
            badge = 'Sekota';
        }

        matchesBox.innerHTML += `
            <div class="match-card">
                <img src="${friend.photo || '../assets/logobulat.png'}" alt="profile">
                <div class="match-info">
                    <h3>${friend.name}</h3>
                    <p>${friend.city} • ${friend.sport}</p>
                    <span class="tag">${badge}</span>
                    <button class="connect-btn" onclick="location.href='friends.html'">Hubungkan</button>
                </div>
            </div>`;
    });
}

// 5. LOGOUT (Global)
window.logout = async function() {
    try {
        await signOut(auth);
        localStorage.removeItem('currentUser');
        window.location.href = '../index.html';
    } catch (error) {
        console.error("Logout Error:", error);
    }
}