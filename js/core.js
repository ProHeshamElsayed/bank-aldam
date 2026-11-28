/* ==========================================================
   بنك دم الدقهلية - النواة المشتركة (Firebase / واجهة / صوت / ثيم)
   ========================================================== */
window.BB = window.BB || {};

(function () {
  const C = window.BB_CONFIG || {};
  BB.CFG = C;
  BB.db = null;
  BB.auth = null;
  BB.user = null;
  BB.isAdminUser = false;
  BB.mode = 'local';
  BB.settings = {};
  BB._listeners = {};
  BB.types = C.bloodTypes || ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

  const DEFAULT_SETTINGS = {
    siteName: 'بنك الدم - محافظة الدقهلية',
    founder: C.founder || 'هشام السيد',
    ministry: C.ministry || '',
    verseText: C.verseText,
    verseSource: C.verseSource,
    verseVisible: C.verseVisible !== false,
    verseAutoplay: C.verseAutoplay !== false,
    audioUrl: C.verseAudioUrl,
    audioEnabled: true,
    banner: {
      title: 'أعطِ الحياة.. تبرّع بالدم',
      text: 'كل كيس دم قد يكون الفرق بين حياةٍ جديدة وفقدانها. سجّل كمتبرع أو اطلب دمًا الآن.',
      image: '', enabled: true
    },
    popup: { enabled: false, title: 'انضم إلى بنك الدم', body: 'تبرّعك البسيط قد ينقذ حياة إنسان.', image: '', cta: 'سجّل الآن', link: 'donor.html' },
    cooldownDays: C.donationCooldownDays || 180,
    contact: { phone: '01000000000', email: 'bloodbank.dakahliya@gmail.com', address: 'المنصورة - محافظة الدقهلية' },
    theme: { primary: '#ff1f35', font: 'Cairo' },
    maintenance: false
  };

  /* ---------------- شاشة التحميل ---------------- */
  let loaderTimer = null, loaderDone = false, loaderHiding = false, loaderStarted = Date.now();
  BB.loaderProgress = function (pct) {
    const bar = document.querySelector('.bb-loader-bar i');
    const num = document.querySelector('.bb-loader-percent');
    if (bar) bar.style.width = Math.min(100, Math.max(0, pct)) + '%';
    if (num) num.textContent = Math.min(100, Math.max(0, Math.round(pct))) + '%';
  };
  BB.hideLoader = function () {
    if (loaderDone || loaderHiding) return;
    loaderHiding = true;
    clearInterval(loaderTimer);
    /* لا يقل ظهور اللودر عن 900ms حتى يظهر بشكل جميل */
    setTimeout(() => {
      loaderDone = true;
      BB.loaderProgress(100);
      const el = document.getElementById('bbLoader');
      if (!el) return;
      el.classList.add('done');
      setTimeout(() => el.remove(), 500);
    }, Math.max(0, 900 - (Date.now() - loaderStarted)));
  };
  function injectLoader() {
    if (document.getElementById('bbLoader') || /dashboard\.html$/i.test(location.pathname)) return;
    const el = document.createElement('div');
    el.id = 'bbLoader'; el.className = 'bb-loader';
    el.innerHTML = `
      <div class="bb-loader-card">
        <div class="bb-loader-ring"><i class="fa-solid fa-droplet"></i></div>
        <div class="bb-loader-title">بنك دم الدقهلية</div>
        <div class="bb-loader-sub">جارٍ تجهيز التطبيق...</div>
        <div class="bb-loader-verse">وَمَنْ أَحْيَاهَا فَكَأَنَّمَا أَحْيَا النَّاسَ جَمِيعًا</div>
        <div class="bb-loader-bar"><i></i></div>
        <div class="bb-loader-percent">4%</div>
      </div>`;
    document.body.appendChild(el);
    let p = 4;
    loaderTimer = setInterval(() => {
      p = Math.min(92, p + Math.max(1, Math.round((92 - p) / 9)));
      BB.loaderProgress(p);
    }, 90);
  }
  injectLoader();

  /* ---------------- تهيئة Firebase ---------------- */
  function initFirebase() {
    const fc = C.firebase || {};
    const ready = fc.apiKey && !/ضع_|your-project/.test(fc.apiKey + fc.projectId);
    if (typeof firebase === 'undefined' || !ready) {
      BB.mode = 'local';
      console.warn('[BB] Firebase غير مُعدّ بعد - يعمل النظام في وضع المعاينة المحلية (localStorage).');
      return;
    }
    try {
      firebase.initializeApp(fc);
      BB.db = firebase.firestore();
      BB.auth = firebase.auth();
      BB.storage = firebase.storage();
      BB.mode = 'firebase';
      if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
        // BB.db.useEmulator('127.0.0.1', 8080); // فعّله عند استخدام emulator
      }
    } catch (e) {
      BB.mode = 'local';
      console.warn('[BB] تعذر تهيئة Firebase:', e);
    }
  }

  /* ---------------- طبقة بيانات موحّدة (Firestore / محلي) ---------------- */
  const LOCAL_KEY = 'bb_local_db_v1';
  function localDB() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}'); }
    catch (e) { return {}; }
  }
  function saveLocal(db) { localStorage.setItem(LOCAL_KEY, JSON.stringify(db)); }

  const store = {
    ts() { return BB.mode === 'firebase' ? firebase.firestore.FieldValue.serverTimestamp() : Date.now(); },
    newId(collection) {
      return BB.mode === 'firebase' ? BB.db.collection(collection).doc().id : 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    },
    get(collection, id) {
      if (BB.mode === 'firebase') return BB.db.collection(collection).doc(id).get().then(s => s.exists ? { id: s.id, ...s.data() } : null);
      return Promise.resolve(localDB()[collection]?.[id] ? { id, ...localDB()[collection][id] } : null);
    },
    set(collection, id, data, merge = true) {
      if (BB.mode === 'firebase') return BB.db.collection(collection).doc(id).set(data, { merge });
      const db = localDB(); db[collection] = db[collection] || {};
      const old = merge ? (db[collection][id] || {}) : {};
      db[collection][id] = { ...old, ...clean(data), updatedAt: Date.now() };
      saveLocal(db); store._emit(collection); return Promise.resolve(true);
    },
    add(collection, data) {
      if (BB.mode === 'firebase') return BB.db.collection(collection).add(data).then(r => r.id);
      const db = localDB(); db[collection] = db[collection] || {};
      const id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      db[collection][id] = { ...clean(data), createdAt: Date.now() };
      saveLocal(db); store._emit(collection); return Promise.resolve(id);
    },
    remove(collection, id) {
      if (BB.mode === 'firebase') return BB.db.collection(collection).doc(id).delete();
      const db = localDB(); if (db[collection]) delete db[collection][id];
      saveLocal(db); store._emit(collection); return Promise.resolve(true);
    },
    list(collection, where = null, orderBy = 'createdAt') {
      if (BB.mode === 'firebase') {
        let q = BB.db.collection(collection);
        if (where) q = q.where(where.field, where.op || '==', where.value);
        if (orderBy) q = q.orderBy(orderBy, 'desc');
        return q.get().then(s => s.docs.map(d => ({ id: d.id, ...d.data() })));
      }
      let rows = Object.entries(localDB()[collection] || {}).map(([id, d]) => ({ id, ...d }));
      if (where) rows = rows.filter(r => compare(r[where.field], where.value, where.op || '=='));
      if (orderBy) rows.sort((a, b) => (toMs(b[orderBy]) || 0) - (toMs(a[orderBy]) || 0));
      return Promise.resolve(rows);
    },
    watch(collection, cb, where = null) {
      if (BB.mode === 'firebase') {
        let q = BB.db.collection(collection);
        if (where) q = q.where(where.field, where.op || '==', where.value);
        return q.onSnapshot(s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), e => console.warn(e));
      }
      BB._listeners[collection] = BB._listeners[collection] || [];
      BB._listeners[collection].push(cb);
      store.list(collection, where).then(cb);
      return () => { BB._listeners[collection] = (BB._listeners[collection] || []).filter(f => f !== cb); };
    },
    /* دفعة ذرية مطلوبة عند تسجيل تبرع حتى تقبل قواعد Firestore تحديث المتبرع في نفس العملية */
    batch(ops) {
      if (BB.mode === 'firebase') {
        const b = BB.db.batch();
        ops.forEach(op => {
          const ref = BB.db.collection(op.collection).doc(op.id);
          if (op.type === 'set') b.set(ref, op.data, { merge: op.merge !== false });
          else if (op.type === 'delete') b.delete(ref);
        });
        return b.commit();
      }
      return Promise.all(ops.map(op => op.type === 'delete' ? store.remove(op.collection, op.id) : store.set(op.collection, op.id, op.data, op.merge !== false)));
    },
    _emit(collection) { (BB._listeners[collection] || []).forEach(cb => store.list(collection).then(cb)); }
  };
  BB.store = store;

  function clean(obj) {
    return Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v !== undefined));
  }
  function compare(a, b, op) {
    a = toMs(a); b = toMs(b);
    if (op === '>=') return a >= b; if (op === '<=') return a <= b;
    if (op === '>') return a > b; if (op === '<') return a < b;
    if (op === '!=') return a !== b;
    return a === b;
  }
  function toMs(v) {
    if (v == null) return v;
    if (typeof v === 'number') return v;
    if (v.toMillis) return v.toMillis();
    if (v.seconds) return v.seconds * 1000;
    if (typeof v === 'string') return new Date(v).getTime() || v;
    return v;
  }
  BB.toMs = toMs;
  BB.dateText = v => { const n = toMs(v); return n ? new Date(n).toLocaleDateString('ar-EG') : '—'; };
  BB.dateInput = v => { const n = toMs(v); return n ? new Date(n).toISOString().slice(0, 10) : ''; };

  /* ---------------- المصادقة ---------------- */
  BB.onAuth = function (cb) {
    if (BB.mode === 'firebase') return BB.auth.onAuthStateChanged(async u => {
      BB.user = u;
      BB.isAdminUser = false;
      if (u) {
        try { const t = await u.getIdTokenResult(); BB.isAdminUser = !!(t.claims.admin || t.claims.superAdmin); } catch (e) { }
        if (!BB.isAdminUser) {
          const rec = await store.get('users', u.uid);
          if (rec && (rec.role === 'admin' || rec.isAdmin)) BB.isAdminUser = true;
        }
      }
      document.dispatchEvent(new CustomEvent('bb:auth', { detail: { user: u, admin: BB.isAdminUser } }));
      cb && cb(u, BB.isAdminUser);
    });
    const saved = JSON.parse(sessionStorage.getItem('bb_local_user') || 'null');
    BB.user = saved; BB.isAdminUser = !!(saved && saved.admin);
    document.dispatchEvent(new CustomEvent('bb:auth', { detail: { user: saved, admin: BB.isAdminUser } }));
    cb && cb(saved, BB.isAdminUser);
  };
  BB.login = function (email, password) {
    if (BB.mode === 'firebase') return BB.auth.signInWithEmailAndPassword(email, password);
    const users = JSON.parse(localStorage.getItem('bb_local_users') || '{}');
    const u = users[email.trim().toLowerCase()];
    if (!u || u.password !== password) return Promise.reject(new Error('بيانات الدخول غير صحيحة'));
    const s = { uid: u.uid, email, admin: !!u.admin, displayName: u.name };
    sessionStorage.setItem('bb_local_user', JSON.stringify(s));
    BB.user = s; BB.isAdminUser = !!s.admin;
    document.dispatchEvent(new CustomEvent('bb:auth', { detail: { user: s, admin: BB.isAdminUser } }));
    BB.renderAuthUI();
    return Promise.resolve({ user: s });
  };
  BB.register = function (name, email, password, role) {
    if (BB.mode === 'firebase') {
      return BB.auth.createUserWithEmailAndPassword(email, password).then(async r => {
        await r.user.updateProfile({ displayName: name });
        await store.set('users', r.user.uid, { uid: r.user.uid, name, email, role: role || 'donor', createdAt: store.ts() });
        return r;
      });
    }
    const users = JSON.parse(localStorage.getItem('bb_local_users') || '{}');
    if (users[email.trim().toLowerCase()]) return Promise.reject(new Error('البريد مسجل بالفعل'));
    const uid = 'u' + Date.now().toString(36);
    users[email.trim().toLowerCase()] = { uid, password, name, role: role || 'donor', admin: false };
    localStorage.setItem('bb_local_users', JSON.stringify(users));
    return BB.login(email, password);
  };
  BB.logout = function () {
    if (BB.mode === 'firebase') return BB.auth.signOut();
    sessionStorage.removeItem('bb_local_user'); BB.user = null; BB.isAdminUser = false;
    location.reload(); return Promise.resolve();
  };

  /* ---------------- الإعدادات والثيم ---------------- */
  BB.loadSettings = function () {
    return store.get('settings', 'site').then(s => {
      BB.settings = { ...DEFAULT_SETTINGS, ...(s || {}) };
      BB.settings.banner = { ...DEFAULT_SETTINGS.banner, ...(BB.settings.banner || {}) };
      BB.settings.popup = { ...DEFAULT_SETTINGS.popup, ...(BB.settings.popup || {}) };
      BB.settings.contact = { ...DEFAULT_SETTINGS.contact, ...(BB.settings.contact || {}) };
      applyTheme(); applyBanner(); document.dispatchEvent(new CustomEvent('bb:settings'));
      return BB.settings;
    });
  };
  BB.saveSettings = function (patch) {
    return store.set('settings', 'site', patch).then(() => BB.loadSettings());
  };
  function applyTheme() {
    const dark = localStorage.getItem('bb_theme') !== 'light';
    document.documentElement.classList.toggle('dark', dark);
    const primary = BB.settings.theme?.primary;
    if (primary) document.documentElement.style.setProperty('--bb-red', primary);
  }
  BB.toggleTheme = function () {
    const dark = document.documentElement.classList.contains('dark');
    localStorage.setItem('bb_theme', dark ? 'light' : 'dark');
    applyTheme(); updateThemeIcon();
    return !dark;
  };
  /* شكل أيقونة الثيم: هلال/شمس بـ SVG بدل أيقونة Font Awesome اللي كانت شكلها ترس */
  const THEME_ICONS = {
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.9 14.6A8.7 8.7 0 0 1 9.4 3.1a8.8 8.8 0 1 0 11.5 11.5Z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/><path d="M12 2v2M12 20v2M4.9 4.9l1.5 1.5M17.6 17.6l1.5 1.5M2 12h2M20 12h2M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5"/></svg>'
  };
  function updateThemeIcon() {
    const dark = document.documentElement.classList.contains('dark');
    document.querySelectorAll('[data-theme-icon]').forEach(el => {
      el.className = 'bb-theme-ico';
      el.innerHTML = dark ? THEME_ICONS.sun : THEME_ICONS.moon;
    });
  }
  function applyBanner() {
    const s = BB.settings;
    document.querySelectorAll('[data-verse-text]').forEach(el => el.textContent = s.verseText || DEFAULT_SETTINGS.verseText);
    document.querySelectorAll('[data-verse-source]').forEach(el => el.textContent = s.verseSource || DEFAULT_SETTINGS.verseSource);
    document.querySelectorAll('.bb-loader-verse').forEach(el => el.textContent = s.verseText || DEFAULT_SETTINGS.verseText);
    document.querySelectorAll('[data-verse-block]').forEach(el => el.style.display = s.verseVisible === false ? 'none' : '');
    document.querySelectorAll('[data-banner-title]').forEach(el => el.textContent = s.banner?.title || '');
    document.querySelectorAll('[data-banner-text]').forEach(el => el.textContent = s.banner?.text || '');
    document.querySelectorAll('[data-founder]').forEach(el => el.textContent = s.founder || '');
    document.querySelectorAll('[data-ministry]').forEach(el => el.textContent = s.ministry || '');
    document.querySelectorAll('[data-contact-phone]').forEach(el => el.textContent = s.contact?.phone || '');
    document.querySelectorAll('[data-contact-email]').forEach(el => el.textContent = s.contact?.email || '');
    document.querySelectorAll('[data-contact-address]').forEach(el => el.textContent = s.contact?.address || '');
    if (s.banner?.image) document.querySelectorAll('[data-banner-image]').forEach(el => el.src = s.banner.image);
    if (s.banner?.enabled === false) document.querySelectorAll('[data-banner-block]').forEach(el => el.style.display = 'none');
  }

  /* ---------------- الصوت والآية ---------------- */
  let audio = null, speechDone = false, gestureArmed = false;
  BB.audioMuted = () => localStorage.getItem('bb_audio_muted') === '1';
  function updateAudioIcon() {
    document.querySelectorAll('[data-audio-icon]').forEach(el => {
      el.className = BB.audioMuted() ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high';
      el.closest('button')?.classList.toggle('muted', BB.audioMuted());
    });
  }
  function updateAudioState(txt) { document.querySelectorAll('[data-audio-state]').forEach(el => el.textContent = txt || ''); }
  function isSpeaking() { return !!(window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)); }
  function disarmGesture() {
    if (!gestureArmed) return;
    gestureArmed = false;
    document.removeEventListener('pointerdown', onGesture);
    document.removeEventListener('keydown', onGesture);
    document.removeEventListener('touchstart', onGesture);
    document.querySelectorAll('.needs-gesture').forEach(el => el.classList.remove('needs-gesture'));
  }
  function onGesture(e) {
    if (e.target?.closest?.('[data-audio-toggle],[data-play-verse]')) return;
    disarmGesture(); BB.playVerse(true);
  }
  function armGesture() {
    if (gestureArmed || BB.audioMuted()) return;
    gestureArmed = true;
    document.addEventListener('pointerdown', onGesture);
    document.addEventListener('keydown', onGesture);
    document.addEventListener('touchstart', onGesture);
    document.querySelectorAll('[data-play-verse],[data-audio-toggle]').forEach(el => el.closest('button')?.classList.add('needs-gesture'));
    updateAudioState('اضغط في أي مكان للاستماع للآية');
  }
  BB.toggleAudioMute = function () {
    localStorage.setItem('bb_audio_muted', BB.audioMuted() ? '0' : '1');
    disarmGesture();
    if (BB.audioMuted()) { audio && audio.pause(); window.speechSynthesis && speechSynthesis.cancel(); updateAudioState('الصوت مكتوم'); }
    else BB.playVerse(true);
    updateAudioIcon();
  };

  /* أدوات عائمة واحدة: صوت + أعلى + أسفل (أسفل يسار الشاشة) */
  function injectFloatingDock() {
    if (document.getElementById('bbFloatDock')) return;
    const dock = document.createElement('div');
    dock.id = 'bbFloatDock'; dock.className = 'bb-float-dock';
    dock.innerHTML = `
      <button data-audio-toggle title="تشغيل / كتم صوت الآية"><i class="fa-solid fa-volume-high" data-audio-icon></i></button>
      <button data-scroll="up" title="الانتقال إلى أعلى الصفحة"><i class="fa-solid fa-arrow-up"></i></button>
      <button data-scroll="down" title="الانتقال إلى أسفل الصفحة"><i class="fa-solid fa-arrow-down"></i></button>
      <span class="dock-label">الصوت · أعلى · أسفل</span>`;
    document.body.appendChild(dock);
    dock.querySelectorAll('[data-scroll]').forEach(btn => btn.addEventListener('click', () => {
      window.scrollBy({ top: (btn.dataset.scroll === 'up' ? -1 : 1) * window.innerHeight * 0.85, behavior: 'smooth' });
    }));
  }
  function speakVerse(force = false) {
    if (BB.audioMuted() || !('speechSynthesis' in window)) return false;
    if (speechDone && !force) return true;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance((BB.settings.verseText || DEFAULT_SETTINGS.verseText) + '. ' + (BB.settings.verseSource || ''));
    u.lang = 'ar-EG'; u.rate = .82;
    const ar = speechSynthesis.getVoices().find(v => /^ar/i.test(v.lang));
    if (ar) u.voice = ar;
    u.onend = () => { speechDone = true; updateAudioState('تم تشغيل الآية'); };
    u.onerror = () => { updateAudioState('تعذر تشغيل الصوت'); };
    speechSynthesis.speak(u);
    speechDone = true;
    updateAudioState('جارٍ تشغيل الآية');
    return true;
  }
  BB.playVerse = function (manual = false) {
    disarmGesture();
    if (BB.settings.audioEnabled === false) { updateAudioState('تشغيل الصوت متوقف من لوحة التحكم'); return Promise.resolve(false); }
    if (manual && BB.audioMuted()) { localStorage.setItem('bb_audio_muted', '0'); updateAudioIcon(); }
    if (BB.audioMuted()) { updateAudioState('الصوت مكتوم'); return Promise.resolve(false); }
    const url = BB.settings.audioUrl;
    if (!url) { speakVerse(manual); return Promise.resolve(isSpeaking()); }
    if (!audio) { audio = new Audio(url); audio.preload = 'auto'; }
    audio.currentTime = 0;
    updateAudioState('جارٍ تشغيل الآية الكريمة...');
    return audio.play().then(() => true).catch(() => { speakVerse(manual); return isSpeaking(); });
  };
  BB.initAudio = function () {
    updateAudioIcon();
    const auto = BB.settings.verseAutoplay !== false && BB.settings.audioEnabled !== false;
    if (!auto || BB.audioMuted() || sessionStorage.getItem('bb_audio_played')) { updateAudioState('اضغط للاستماع للآية'); return; }
    sessionStorage.setItem('bb_audio_played', '1');
    /* تشغيل الآية بعد ظهور الصفحة مباشرة، مع احتياطي للمتصفحات اللي تمنع التشغيل التلقائي */
    setTimeout(() => {
      const started = BB.playVerse(true);
      Promise.resolve(started).then(ok => setTimeout(() => {
        const playing = (audio && !audio.paused) || isSpeaking();
        if (!ok || !playing) armGesture();
      }, 400));
    }, 700);
  };

  /* ---------------- واجهة مساعدة ---------------- */
  BB.toast = function (msg, type = '') {
    let stack = document.getElementById('toastStack');
    if (!stack) { stack = document.createElement('div'); stack.id = 'toastStack'; document.body.appendChild(stack); }
    const el = document.createElement('div'); el.className = 'toast-bb ' + type; el.innerHTML = msg;
    stack.appendChild(el); setTimeout(() => el.remove(), 4200);
  };
  BB.openModal = function (id) { const m = document.getElementById(id); if (m) m.classList.add('open'); };
  BB.closeModal = function (id) { const m = document.getElementById(id); if (m) m.classList.remove('open'); };
  BB.confirm = function (msg, onYes) {
    if (!window.confirm(msg)) return;
    onYes && onYes();
  };
  BB.escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  BB.showPopup = function () {
    const p = BB.settings.popup || {};
    if (!p.enabled || sessionStorage.getItem('bb_popup_seen')) return;
    sessionStorage.setItem('bb_popup_seen', '1');
    document.getElementById('popupTitle').textContent = p.title || '';
    document.getElementById('popupBody').textContent = p.body || '';
    const img = document.getElementById('popupImage');
    if (p.image) { img.src = p.image; img.style.display = 'block'; } else img.style.display = 'none';
    const cta = document.getElementById('popupCta');
    cta.textContent = p.cta || 'سجّل الآن';
    cta.onclick = () => { BB.closeModal('popupModal'); location.href = p.link || 'donor.html'; };
    BB.openModal('popupModal');
  };

  /* ---------------- فترة الحظر (6 شهور) ---------------- */
  BB.cooldownDays = () => Number(BB.settings.cooldownDays || C.donationCooldownDays || 180);
  BB.nextEligibleDate = function (lastDonation) {
    if (!lastDonation) return null;
    const ms = toMs(lastDonation); if (!ms) return null;
    return new Date(ms + BB.cooldownDays() * 86400000);
  };
  BB.canDonate = function (lastDonation) {
    const next = BB.nextEligibleDate(lastDonation);
    return !next || Date.now() >= next.getTime();
  };
  BB.daysUntilEligible = function (lastDonation) {
    const next = BB.nextEligibleDate(lastDonation);
    return next ? Math.max(0, Math.ceil((next.getTime() - Date.now()) / 86400000)) : 0;
  };

  /* ---------------- تهيئة عامة للصفحات ---------------- */
  BB.initCommon = async function () {
    initFirebase();
    applyTheme(); updateThemeIcon();
    injectFloatingDock();
    document.querySelectorAll('[data-theme-toggle]').forEach(b => b.addEventListener('click', () => BB.toggleTheme()));
    document.querySelectorAll('[data-audio-toggle]').forEach(b => b.addEventListener('click', () => BB.toggleAudioMute()));
    document.querySelectorAll('[data-play-verse]').forEach(b => b.addEventListener('click', () => BB.playVerse(true)));
    document.querySelectorAll('.bb-modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); }));
    document.querySelectorAll('[data-close-modal]').forEach(b => b.addEventListener('click', () => BB.closeModal(b.dataset.closeModal)));
    const toggle = document.querySelector('.menu-toggle');
    if (toggle) toggle.addEventListener('click', () => document.querySelector('.bb-menu')?.classList.toggle('open'));
    document.querySelectorAll('.bb-menu a').forEach(a => { if (a.href === location.href) a.classList.add('active'); });
    const year = document.querySelectorAll('[data-year]'); year.forEach(el => el.textContent = new Date().getFullYear());
    await BB.loadSettings();
    BB.loaderProgress(85);
    if (BB.mode === 'local') {
      const db = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
      const version = localStorage.getItem('bb_branches_v');
      if (version !== '2' || !db.branches || !Object.keys(db.branches).length) {
        db.branches = Object.fromEntries((C.defaultBranches || []).map(b => [b.id, { ...b, active: true }]));
        localStorage.setItem(LOCAL_KEY, JSON.stringify(db));
        localStorage.setItem('bb_branches_v', '2');
      }
    }
    BB.onAuth(() => BB.renderAuthUI());
    BB.initAudio();
    setTimeout(BB.showPopup, 1600);
  };
  BB.renderAuthUI = function () {
    document.querySelectorAll('[data-auth-btn]').forEach(btn => {
      if (BB.user) {
        btn.innerHTML = '<i class="fa-solid fa-circle-user"></i> <span>' + BB.escape(BB.user.displayName || BB.user.email?.split('@')[0] || 'حسابي') + '</span>' + (BB.isAdminUser ? ' <span class="pill">أدمن</span>' : '');
        btn.onclick = () => BB.openModal('accountModal');
      } else {
        btn.innerHTML = '<i class="fa-regular fa-circle-user"></i> <span>تسجيل الدخول</span>';
        btn.onclick = () => BB.openModal('loginModal');
      }
    });
  };
  BB.bindLoginForms = function () {
    const lf = document.getElementById('loginForm');
    if (lf) lf.addEventListener('submit', e => {
      e.preventDefault();
      const email = lf.email.value, pass = lf.password.value;
      BB.login(email, pass).then(() => { BB.closeModal('loginModal'); BB.toast('تم تسجيل الدخول بنجاح ✅', 'ok'); })
        .catch(err => BB.toast(BB.escape(err.message || 'تعذر الدخول'), 'err'));
    });
    const rg = document.getElementById('registerForm');
    if (rg) rg.addEventListener('submit', e => {
      e.preventDefault();
      if (rg.password.value !== rg.confirm.value) return BB.toast('كلمتا المرور غير متطابقتين', 'err');
      BB.register(rg.name.value, rg.email.value, rg.password.value, rg.role.value)
        .then(() => { BB.closeModal('loginModal'); BB.toast('تم إنشاء الحساب بنجاح ✅', 'ok'); location.href = 'donor.html'; })
        .catch(err => BB.toast(BB.escape(err.message || 'تعذر التسجيل'), 'err'));
    });
    document.querySelectorAll('[data-open-register]').forEach(el => el.addEventListener('click', () => {
      document.getElementById('loginPane').style.display = 'none';
      document.getElementById('registerPane').style.display = 'block';
    }));
    document.querySelectorAll('[data-open-login]').forEach(el => el.addEventListener('click', () => {
      document.getElementById('registerPane').style.display = 'none';
      document.getElementById('loginPane').style.display = 'block';
    }));
    const lo = document.getElementById('logoutBtn');
    if (lo) lo.addEventListener('click', () => { BB.logout(); BB.toast('تم تسجيل الخروج'); });
  };

  document.addEventListener('DOMContentLoaded', () => {
    BB.initCommon()
      .then(() => { BB.bindLoginForms(); setTimeout(BB.hideLoader, 320); })
      .catch(e => { console.warn('[BB] تعذر تجهيز الصفحة:', e); BB.hideLoader(); });
    setTimeout(BB.hideLoader, 7000); // احتياطي حتى لو تعذر تحميل إحدى الخدمات
  });
})();
