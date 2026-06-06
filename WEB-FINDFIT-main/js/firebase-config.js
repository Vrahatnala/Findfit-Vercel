import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyB9Z4Uc_eQ1dBkEHiHFnrxAjAhADEPEiig",
  authDomain: "findfit-new.firebaseapp.com",
  projectId: "findfit-new",
  storageBucket: "findfit-new.firebasestorage.app",
  messagingSenderId: "705368680305",
  appId: "1:705368680305:web:3e0140cdfe56db5cf778d0",
  measurementId: "G-99M3N6N56L"
};


const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

export { app, auth, db, storage };