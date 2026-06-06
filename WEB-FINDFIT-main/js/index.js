import { auth, db } from "./firebase-config.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
  doc,
  setDoc,
  getDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

//Tab
window.showLogin = function () {
  document.getElementById('loginForm').classList.add('active');
  document.getElementById('registerForm').classList.remove('active');
  document.getElementById('loginTab').className = 'active-tab';
  document.getElementById('registerTab').className = 'inactive-tab';
};

window.showRegister = function () {
  document.getElementById('registerForm').classList.add('active');
  document.getElementById('loginForm').classList.remove('active');
  document.getElementById('registerTab').className = 'active-tab';
  document.getElementById('loginTab').className = 'inactive-tab';
};

// Toggle Password
window.togglePassword = function (inputId, element) {
  const input = document.getElementById(inputId);
  if (input.type === 'password') {
    input.type = 'text';
    element.innerText = '🙈';
  } else {
    input.type = 'password';
    element.innerText = '👁️';
  }
};

// Password Validator
document.getElementById('registerPassword')
  .addEventListener('input', function () {
    const password = this.value;
    const valid =
      /[A-Z]/.test(password) &&
      /[0-9]/.test(password) &&
      /[^A-Za-z0-9]/.test(password) &&
      password.length >= 8;

    const info = document.getElementById('passwordInfo');
    if (valid) {
      info.innerText = 'Password kuat';
      info.className = 'password-info valid';
    } else {
      info.innerText = 'Minimal 8 karakter, huruf besar, angka, dan simbol';
      info.className = 'password-info invalid';
    }
  });

// Priview Foto
document.getElementById('registerPhoto')
  .addEventListener('change', function () {
    const file = this.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = function (e) {
        document.getElementById('previewPhoto').src = e.target.result;
      };
      reader.readAsDataURL(file);
    }
  });

// Register
window.register = async function () {
  const name     = document.getElementById('registerName').value;
  const email    = document.getElementById('registerEmail').value;
  const password = document.getElementById('registerPassword').value;
  const confirmPassword = document.getElementById('registerConfirmPassword').value;
  const city     = document.getElementById('registerCity').value;
  const sport    = document.getElementById('registerSport').value;
  const bio      = document.getElementById('registerBio').value;
  const photo    = document.getElementById('previewPhoto').src;

  if (!name || !email || !password || !confirmPassword || !city || !sport) {
    alert('Isi semua data terlebih dahulu');
    return;
  }

  if (password !== confirmPassword) {
    alert('Password dan Konfirmasi Password tidak cocok!');
    return;
  }

  const valid =
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password) &&
    password.length >= 8;

  if (!valid) {
    alert('Password harus minimal 8 karakter, mengandung huruf besar, angka, dan simbol');
    return;
  }

  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid,
      name, email, city, sport, bio, photo,
      isPro: false,
      eventsJoined: 0,
      createdAt: Date.now()
    });

    localStorage.setItem('currentUser', user.uid);
    alert('Register berhasil');
    window.location.href = 'Pages/home.html';

  } catch (error) {
    alert(error.message);
  }
};

//Login
window.login = async function () {
  const email    = document.getElementById('loginEmail').value;
  const password = document.getElementById('loginPassword').value;

  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const uid = userCredential.user.uid;
    localStorage.setItem('currentUser', uid);
    
    // Check if user is admin
    const userSnap = await getDoc(doc(db, "users", uid));
    let isAdmin = false;
    if (userSnap.exists() && userSnap.data().role === 'admin') {
      isAdmin = true;
    }

    alert('Login berhasil');
    if (isAdmin) {
      window.location.href = 'Pages/admin.html';
    } else {
      window.location.href = 'Pages/home.html';
    }

  } catch (error) {
    alert(error.message);
  }
};