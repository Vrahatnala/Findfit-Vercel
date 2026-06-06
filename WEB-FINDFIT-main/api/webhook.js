const admin = require('firebase-admin');
const crypto = require('crypto');

// Inisialisasi Firebase Admin jika belum
if (!admin.apps.length) {
  try {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        // Vercel kadang mengganti \n menjadi newline literal, jadi kita replace
        privateKey: process.env.FIREBASE_PRIVATE_KEY ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') : undefined,
      })
    });
  } catch (error) {
    console.error('Firebase Admin Init Error:', error);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  try {
    const notification = req.body;
    
    // 1. Verifikasi Signature Key dari Midtrans
    // Rumus Signature: SHA512(order_id + status_code + gross_amount + server_key)
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    const { 
      order_id, 
      status_code, 
      gross_amount, 
      signature_key, 
      transaction_status,
      custom_field1: uid // Ini adalah UID user yang kita kirim dari midtrans.js
    } = notification;

    const hashString = order_id + status_code + gross_amount + serverKey;
    const generatedSignature = crypto.createHash('sha512').update(hashString).digest('hex');

    if (signature_key !== generatedSignature) {
      return res.status(403).json({ error: 'Invalid signature key. Not from Midtrans.' });
    }

    // 2. Cek apakah UID tersedia
    if (!uid) {
      console.warn('Webhook received but no UID attached to custom_field1 for order:', order_id);
      return res.status(200).json({ status: 'ignored, no uid' });
    }

    const db = admin.firestore();

    // 3. Proses berdasarkan status transaksi
    if (transaction_status === 'capture' || transaction_status === 'settlement') {
      // Pembayaran Sukses!
      // Update dokumen user di Firestore menjadi PRO
      await db.collection('users').doc(uid).set({
        isPro: true,
        proSince: admin.firestore.FieldValue.serverTimestamp(),
        lastOrderId: order_id
      }, { merge: true });

      console.log(`Sukses mengupdate akun ${uid} menjadi PRO.`);
    } else if (transaction_status === 'cancel' || transaction_status === 'deny' || transaction_status === 'expire') {
      // Pembayaran gagal atau kadaluarsa
      console.log(`Pembayaran untuk order ${order_id} gagal/expire.`);
      // Bisa tambahkan logika untuk menghapus status pending jika ada
    }

    // Selalu balas 200 OK ke Midtrans agar Midtrans tahu notifikasi sudah diterima
    res.status(200).json({ status: 'success' });
  } catch (error) {
    console.error('Webhook Error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
}
