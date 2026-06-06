const midtransClient = require('midtrans-client');

export default async function handler(req, res) {
  // Hanya menerima metode POST
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const { plan, price, uid } = req.body;

  if (!plan || !price || !uid) {
    return res.status(400).json({ error: 'Missing plan, price, or uid' });
  }

  // Mengubah format harga (misal "Rp 24.000" menjadi 24000)
  const grossAmount = parseInt(String(price).replace(/[^0-9]/g, ''), 10);

  // Membuat Order ID unik
  const orderId = `PRO-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  // Inisialisasi Snap Midtrans
  // Kita menggunakan Environment Variable dari Vercel
  let snap = new midtransClient.Snap({
    isProduction: false, // Ubah ke true jika sudah live production
    serverKey: process.env.MIDTRANS_SERVER_KEY || '',
    clientKey: process.env.MIDTRANS_CLIENT_KEY || ''
  });

  let parameter = {
    transaction_details: {
      order_id: orderId,
      gross_amount: grossAmount
    },
    item_details: [{
      id: plan,
      price: grossAmount,
      quantity: 1,
      name: `FindFit Pro - ${plan}`
    }],
    // KITA SIMPAN UID USER DI SINI AGAR BISA DIBACA OLEH WEBHOOK NANTI
    custom_field1: uid
  };

  try {
    const transaction = await snap.createTransaction(parameter);
    
    // Mengembalikan Token Snap ke frontend
    res.status(200).json({ token: transaction.token, orderId: orderId });
  } catch (error) {
    console.error('Midtrans API Error:', error);
    res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}
