import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let currentUid = null;
let currentUserData = null;
let currentEvent = null;

onAuthStateChanged(auth, async function (user) {
    if (!user) {
        window.location.href = '../index.html';
        return;
    }
    currentUid = user.uid;
    await loadUser();
    await loadEventDetails();
});

async function loadUser() {
    const userRef = doc(db, "users", currentUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
        currentUserData = userSnap.data();
        
        // Auto-fill form if data is available
        if(currentUserData.name) {
            document.getElementById('fullName').value = currentUserData.name;
        }
        if(currentUserData.email) {
            document.getElementById('email').value = currentUserData.email;
        }
    }
}

async function loadEventDetails() {
    const urlParams = new URLSearchParams(window.location.search);
    const eventId = urlParams.get('id');
    const detailsContainer = document.getElementById('eventDetails');

    if (!eventId) {
        detailsContainer.innerHTML = '<div class="loading-text">ID Event tidak valid.</div>';
        return;
    }

    try {
        const eventRef = doc(db, "events", eventId);
        const eventSnap = await getDoc(eventRef);

        if (!eventSnap.exists()) {
            detailsContainer.innerHTML = '<div class="loading-text">Event tidak ditemukan.</div>';
            return;
        }

        currentEvent = { id: eventSnap.id, ...eventSnap.data() };

        detailsContainer.innerHTML = `
            <img src="${currentEvent.image}" alt="${currentEvent.title}">
            <div class="event-date">${currentEvent.date}</div>
            <h2>${currentEvent.title}</h2>
            <p>${currentEvent.description}</p>
        `;

        document.getElementById('qrisAmount').innerText = currentEvent.price || "Gratis";

    } catch (error) {
        console.error("Gagal memuat detail event:", error);
        detailsContainer.innerHTML = '<div class="loading-text">Gagal memuat event. Coba lagi nanti.</div>';
    }
}

window.handleRegistration = async function(event) {
    event.preventDefault();

    if (!currentEvent) {
        alert("Event tidak valid.");
        return;
    }

    const fullName = document.getElementById('fullName').value;
    const phone = document.getElementById('phone').value;

    if (!fullName || !phone) {
        alert("Harap lengkapi semua data wajib.");
        return;
    }

    // Process payment and registration (Simulated)
    const submitBtn = document.querySelector('.submit-btn');
    submitBtn.innerText = "Memproses...";
    submitBtn.disabled = true;

    try {
        const userRef = doc(db, "users", currentUid);
        let joinedEvents = currentUserData.joinedEvents || [];
        
        if (!joinedEvents.includes(currentEvent.id)) {
            joinedEvents.push(currentEvent.id);
            
            await updateDoc(userRef, {
                joinedEvents: joinedEvents,
                eventsJoined: joinedEvents.length,
                updatedAt: Date.now()
            });
        }
        
        alert("Pendaftaran berhasil! Terima kasih telah bergabung.");
        window.location.href = "event.html";
        
    } catch (error) {
        console.error(error);
        alert("Gagal melakukan pendaftaran: " + error.message);
        submitBtn.innerText = "Selesaikan Pendaftaran";
        submitBtn.disabled = false;
    }
}

window.logout = async function () {
    await signOut(auth);
    localStorage.removeItem('currentUser');
    window.location.href = '../index.html';
}
