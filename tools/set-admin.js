/* منح صلاحية الإدارة: node tools/set-admin.js admin@example.com
   يتطلب إعداد SERVICE_ACCOUNT_PATH أو GOOGLE_APPLICATION_CREDENTIALS في .env */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const path = require('path');
const admin = require('firebase-admin');

const keyPath = process.env.SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!keyPath && !process.env.FB_PROJECT_ID) {
  console.error('❌ أضف SERVICE_ACCOUNT_PATH أو FB_PROJECT_ID إلى ملف .env');
  process.exit(1);
}
const serviceAccount = keyPath ? require(path.resolve(__dirname, '..', keyPath)) : undefined;
admin.initializeApp({
  credential: serviceAccount ? admin.credential.cert(serviceAccount) : admin.credential.applicationDefault(),
  projectId: process.env.FB_PROJECT_ID
});

(async () => {
  const email = process.argv[2];
  if (!email) { console.error('الاستخدام: node tools/set-admin.js <email>'); process.exit(1); }
  try {
    const user = await admin.auth().getUserByEmail(email);
    await admin.auth().setCustomUserClaims(user.uid, { ...(user.customClaims || {}), admin: true });
    await admin.firestore().collection('users').doc(user.uid).set({ role: 'admin', isAdmin: true, email, updatedAt: new Date().toISOString() }, { merge: true });
    console.log(`✅ منحت صلاحية الإدارة لـ ${email} (uid: ${user.uid})`);
    console.log('   سجّل الدخول من جديد في المتصفح لتفعيل الصلاحية.');
  } catch (e) { console.error('❌', e.message); process.exit(1); }
})();
