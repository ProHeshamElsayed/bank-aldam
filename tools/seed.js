/* تعبئة أولية للفروع والإعدادات: node tools/seed.js */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const path = require('path');
const admin = require('firebase-admin');
const keyPath = process.env.SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;
const serviceAccount = keyPath ? require(path.resolve(__dirname, '..', keyPath)) : undefined;
admin.initializeApp({
  credential: serviceAccount ? admin.credential.cert(serviceAccount) : admin.credential.applicationDefault(),
  projectId: process.env.FB_PROJECT_ID
});
const db = admin.firestore();

/* مصدر واحد للفروع: public/js/config.js */
const fs = require('fs');
const vm = require('vm');
const cfgPath = path.join(__dirname, '..', 'public', 'js', 'config.js');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(cfgPath, 'utf8'), sandbox);
const CFG = sandbox.window.BB_CONFIG;
const BRANCHES = CFG.defaultBranches;

(async () => {
  const batch = db.batch();
  BRANCHES.forEach(b => {
    const { id, name, city, address, phone, hours, stock, active } = b;
    batch.set(db.collection('branches').doc(id), { name, city, address, phone, hours, active: active !== false, stock, updatedAt: new Date().toISOString() }, { merge: true });
  });
  batch.set(db.collection('settings').doc('site'), {
    siteName: 'بنك الدم - محافظة الدقهلية', founder: 'هشام السيد',
    ministry: 'تحت إدارة وإشراف وزارة الصحة (لحين الموافقة والتصريح بالتطبيق)',
    verseText: 'وَمَنْ أَحْيَاهَا فَكَأَنَّمَا أَحْيَا النَّاسَ جَمِيعًا', verseSource: 'سورة المائدة - الآية 30',
    verseAudioUrl: '', audioEnabled: true, cooldownDays: 180, branchesNote: CFG.branchesNote,
    banner: { title: 'أعطِ الحياة.. تبرّع بالدم', text: 'كل كيس دم قد يكون الفرق بين حياةٍ جديدة وفقدانها. سجّل كمتبرع أو اطلب دمًا الآن.', image: '', enabled: true },
    popup: { enabled: false, title: 'انضم إلى بنك الدم', body: 'تبرّعك البسيط قد ينقذ حياة إنسان.', image: '', cta: 'سجّل الآن', link: 'donor.html' },
    contact: { phone: '01000000000', email: 'bloodbank.dakahliya@gmail.com', address: 'المنصورة - محافظة الدقهلية' },
    theme: { primary: '#ff1f35', font: 'Cairo' }, maintenance: false, updatedAt: new Date().toISOString()
  }, { merge: true });
  await batch.commit();
  console.log(`✅ تمت تعبئة ${BRANCHES.length} فرعًا والإعدادات العامة.`);
})().catch(e => { console.error('❌', e.message); process.exit(1); });
