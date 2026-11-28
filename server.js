/* خادم Node.js لبنك دم الدقهلية
   - يقدّم الواجهة (HTML/CSS/JS/jQuery/Bootstrap)
   - يحقن إعدادات Firebase من متغيرات البيئة في /js/config.js
   - يوفّر API للتحقق من صلاحية الإدارة والنسخ الاحتياطي والمزامنة */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

let admin = null;
try { admin = require('firebase-admin'); } catch (e) { console.warn('firebase-admin غير مثبّت - سيعمل الخادم بدون API الإدارة.'); }
if (admin && !admin.apps.length) {
  const keyPath = process.env.SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;
  try {
    const serviceAccount = keyPath ? require(path.resolve(keyPath)) : undefined;
    admin.initializeApp({
      credential: serviceAccount ? admin.credential.cert(serviceAccount) : admin.credential.applicationDefault(),
      storageBucket: process.env.FB_STORAGE_BUCKET || `${process.env.FB_PROJECT_ID || ''}.appspot.com`
    });
    console.log('✅ Firebase Admin جاهز');
  } catch (e) { console.warn('تعذر تهيئة Firebase Admin:', e.message); admin = null; }
}

app.use(cors({ origin: true }));
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function publicConfig() {
  return {
    firebase: {
      apiKey: process.env.FB_API_KEY || '',
      authDomain: process.env.FB_AUTH_DOMAIN || '',
      projectId: process.env.FB_PROJECT_ID || '',
      storageBucket: process.env.FB_STORAGE_BUCKET || '',
      messagingSenderId: process.env.FB_MESSAGING_SENDER_ID || '',
      appId: process.env.FB_APP_ID || ''
    },
    donationCooldownDays: Number(process.env.DONATION_COOLDOWN_DAYS || 180),
    verseText: 'وَمَنْ أَحْيَاهَا فَكَأَنَّمَا أَحْيَا النَّاسَ جَمِيعًا',
    verseSource: 'سورة المائدة - الآية 30',
    verseAudioUrl: '',
    founder: 'هشام السيد',
    ministry: 'تحت إدارة وإشراف وزارة الصحة (لحين الموافقة والتصريح بالتطبيق)',
    bloodTypes: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
    governorates: ['الدقهلية']
  };
}

/* حقن الإعدادات من البيئة بدل ملف config.js الثابت */
app.get('/js/config.js', (req, res) => {
  res.type('application/javascript').send('window.BB_CONFIG = ' + JSON.stringify(publicConfig()) + ';');
});

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'dakahliya-blood-bank', time: new Date().toISOString(), admin: !!admin }));
app.get('/api/config', (req, res) => res.json(publicConfig()));

async function verifyAdmin(req, res, next) {
  if (!admin) return res.status(503).json({ error: 'Firebase Admin غير مُعدّ' });
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'مطلوب رمز دخول Bearer' });
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    if (!decoded.admin && !decoded.superAdmin) return res.status(403).json({ error: 'صلاحية الإدارة مطلوبة' });
    req.admin = decoded; next();
  } catch (e) { res.status(401).json({ error: 'رمز الدخول غير صالح' }); }
}

app.post('/api/verify-admin', verifyAdmin, (req, res) => res.json({ admin: true, uid: req.admin.uid, email: req.admin.email }));

const COLLECTIONS = ['settings', 'users', 'donors', 'requests', 'donations', 'branches', 'messages', 'notifications', 'volunteers', 'auditLogs', 'reports'];
app.get('/api/backup', verifyAdmin, async (req, res) => {
  try {
    const dump = { exportedAt: new Date().toISOString(), version: 1, data: {} };
    await Promise.all(COLLECTIONS.map(async c => {
      const snap = await admin.firestore().collection(c).get();
      dump.data[c] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }));
    res.json(dump);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/sync', verifyAdmin, async (req, res) => {
  try {
    const counts = {};
    await Promise.all(COLLECTIONS.map(async c => {
      const snap = await admin.firestore().collection(c).get();
      counts[c] = snap.size;
    }));
    res.json({ ok: true, counts, syncedAt: new Date().toISOString() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.use(express.static(PUBLIC, { maxAge: '1h' }));
app.get('*', (req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));

app.listen(PORT, () => console.log(`🚀 بنك دم الدقهلية يعمل على http://localhost:${PORT}`));
