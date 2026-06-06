import { auth, db, storage } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, collection, addDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

let currentUid = null;
let currentUserData = null;

onAuthStateChanged(auth, async function (user) {
    if (!user) {
        window.location.href = '../index.html';
        return;
    }
    currentUid = user.uid;
    await loadUser();
});

async function loadUser() {
    const userRef = doc(db, "users", currentUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
        currentUserData = userSnap.data();
    }
}

window.handlePromotion = async function(event) {
    event.preventDefault();

    const eventName = document.getElementById('eventName').value;
    const eventDate = document.getElementById('eventDate').value;
    const eventLocation = document.getElementById('eventLocation').value;
    const eventDescription = document.getElementById('eventDescription').value;
    const eventBanner = document.getElementById('eventBanner').files[0];
    const paymentProof = document.getElementById('paymentProof').files[0];

    if (!eventName || !eventDate || !eventLocation || !eventDescription || !eventBanner || !paymentProof) {
        alert("Harap lengkapi semua data dan unggah file yang diperlukan.");
        return;
    }

    const submitBtn = document.querySelector('.submit-btn');
    submitBtn.innerText = "Memproses Gambar...";
    submitBtn.disabled = true;

    try {

        // Convert image to Base64 (compress with Canvas)
        const reader = new FileReader();
        reader.readAsDataURL(eventBanner);
        reader.onload = function (e) {
            const img = new Image();
            img.src = e.target.result;
            img.onload = async function () {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 800;
                let width = img.width;
                let height = img.height;

                if (width > MAX_WIDTH) {
                    height *= MAX_WIDTH / width;
                    width = MAX_WIDTH;
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                const bannerUrl = canvas.toDataURL('image/jpeg', 0.7);

                submitBtn.innerText = "Menyimpan Event...";

                try {
                    await addDoc(collection(db, "events"), {
                        title: eventName,
                        date: eventDate,
                        location: eventLocation,
                        description: eventDescription,
                        image: bannerUrl,
                        price: "Rp 150.000 (Promosi)", 
                        createdAt: Date.now(),
                        promoterId: currentUid
                    });

                    alert("Pengajuan promosi event berhasil dikirim dan event telah tayang!");
                    window.location.href = "event.html";
                } catch (dbError) {
                    console.error(dbError);
                    alert("Gagal menyimpan event: " + dbError.message);
                    submitBtn.innerText = "Ajukan Promosi Event";
                    submitBtn.disabled = false;
                }
            };
        };
    } catch (error) {
        console.error(error);
        alert("Terjadi kesalahan: " + error.message);
        submitBtn.innerText = "Ajukan Promosi Event";
        submitBtn.disabled = false;
    }
}

window.logout = async function () {
    await signOut(auth);
    localStorage.removeItem('currentUser');
    window.location.href = '../index.html';
}
