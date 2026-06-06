// 1. IMPORT AREA
// Ambil kabel pusat dari config
import { auth, db } from "./firebase-config.js";

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, updateDoc, collection, addDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// 2. FUNGSI MODAL PEMBAYARAN (Global)
window.openPayment = function(plan, price) {
    const modal = document.getElementById('paymentModal');
    const title = document.getElementById('paymentTitle');
    const priceElem = document.getElementById('paymentPrice');

    if (modal && title && priceElem) {
        modal.style.display = 'flex';
        title.innerText = plan;
        priceElem.innerText = price;
    }
}

window.closePayment = function() {
    const modal = document.getElementById('paymentModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

// BAGIAN YANG DIUBAH
window.confirmPayment = async function() {
    const userId = localStorage.getItem('currentUser');
    const fileInput = document.getElementById('paymentProof'); // Mengambil data input file

    if (userId) {
        try {
            const planName = document.getElementById('paymentTitle').innerText;
            const planPriceText = document.getElementById('paymentPrice').innerText;
            const planPrice = parseInt(planPriceText.replace(/[^0-9]/g, ''), 10) || 0;

            // Update status isPro ke true di Firestore
            await updateDoc(doc(db, "users", userId), {
                isPro: true
            });

            // Catat transaksi ke koleksi baru
            await addDoc(collection(db, "transactions"), {
                userId: userId,
                plan: planName,
                price: planPrice,
                timestamp: new Date().getTime()
            });

            // Mengecek apakah user mengupload file atau tidak untuk menyesuaikan pesan alert
            let message = 'Terima kasih! Pembayaran QRIS Anda berhasil. Status Pro Anda sudah aktif 🔥';
            if (fileInput && fileInput.files.length > 0) {
                message = 'Terima kasih! Bukti pembayaran berhasil diunggah. Status Pro Anda sudah aktif 🔥';
            }

            alert(message);
            closePayment();
            // Arahkan pengguna ke halaman profil untuk melihat perubahan statusnya
            window.location.href = 'profile.html';
            
        } catch (error) {
            console.error(error);
            alert('Terjadi kesalahan saat memproses pembayaran.');
            closePayment();
        }
    } else {
        alert('Silakan login terlebih dahulu.');
        closePayment();
    }
}

// 3. FUNGSI LOGOUT (Global & Firebase Connected)
window.logout = async function() {
    try {
        // Melakukan logout resmi dari Firebase
        await signOut(auth);
        
        // Membersihkan data lokal
        localStorage.removeItem('currentUser');
        
        // Pindah ke halaman utama
        window.location.href = '../index.html';
    } catch (error) {
        console.error("Gagal Logout:", error);
        // Tetap pindah halaman jika terjadi error demi keamanan
        window.location.href = '../index.html';
    }
}