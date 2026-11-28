/* نماذج: تسجيل متبرع / طلب نقل دم / تسجيل متطوع */
(function () {
  const $ = s => document.querySelector(s);
  const val = name => $(`[name="${name}"]`)?.value?.trim() || '';
  const checked = name => !!$(`[name="${name}"]`)?.checked;

  function requireAuth() {
    if (BB.user) return Promise.resolve(BB.user);
    BB.openModal('loginModal');
    BB.toast('سجّل الدخول أولًا لإتمام التسجيل', 'err');
    return Promise.reject(new Error('_login_required'));
  }

  function success(title, msg, extra = '') {
    const f = $('#formCard'), s = $('#successCard');
    if (f) f.style.display = 'none';
    if (s) {
      s.style.display = 'block';
      s.innerHTML = `<i class="fa-solid fa-circle-check fa-3x text-success mb-3"></i>
        <h4>${title}</h4><p class="bb-subtitle mx-auto">${msg}</p>${extra}
        <div class="mt-4 d-flex justify-content-center gap-2 flex-wrap">
          <a href="index.html" class="bb-btn"><i class="fa-solid fa-house"></i> الصفحة الرئيسية</a>
          <button class="bb-btn ghost" onclick="location.reload()"><i class="fa-solid fa-rotate"></i> تسجيل آخر</button>
        </div>`;
    }
  }

  function fail(err) {
    if (err?.message === '_login_required') return;
    BB.toast(BB.escape(err?.message || 'حدث خطأ، حاول مرة أخرى'), 'err');
  }

  /* ---------------- متبرع ---------------- */
  async function initDonor() {
    const form = $('#donorForm'); if (!form) return;
    const page = $('#cooldownInfo');
    requireAuth().then(async user => {
      const donor = await BB.store.get('donors', user.uid);
      const donations = await BB.store.list('donations', { field: 'donorId', value: user.uid });
      const last = donor?.lastDonationAt || donations.reduce((m, d) => Math.max(m, BB.toMs(d.donationDate) || 0), 0);
      if (last) {
        const days = BB.daysUntilEligible(last);
        const next = BB.nextEligibleDate(last);
        page.style.display = 'block';
        if (days > 0) {
          page.className = 'cooldown-note';
          page.innerHTML = `<i class="fa-solid fa-clock"></i> آخر تبرع مسجّل لك: <b>${BB.dateText(last)}</b>.
            يحق لك التبرع مرة أخرى بعد <b>${BB.cooldownDays()} يومًا</b>، أي في <b>${next.toLocaleDateString('ar-EG')}</b>.
            المتبقي <b>${days} يومًا</b> - لا يمكن إتمام التسجيل قبل هذا الموعد.`;
          form.querySelectorAll('input,select,textarea,button').forEach(el => el.disabled = true);
        } else {
          page.className = 'cooldown-note';
          page.style.background = 'rgba(40,199,111,.08)';
          page.style.borderColor = 'rgba(40,199,111,.35)';
          page.innerHTML = `<i class="fa-solid fa-circle-check"></i> انقضت فترة الحظر، يمكنك التبرع الآن. آخر تبرع: ${BB.dateText(last)}.`;
          if (donor) {
            const map = { fullName: 'name', nationalId: 'nationalId', birthDate: 'birthDate', city: 'city', phone: 'phone', whatsapp: 'whatsapp', bloodType: 'bloodType', gender: 'gender', weight: 'weight', address: 'address' };
            Object.entries(map).forEach(([field, key]) => { const el = form.elements[field]; if (el && donor[key]) el.value = key === 'birthDate' ? BB.dateInput(donor[key]) : donor[key]; });
          }
        }
      } else {
        page.style.display = 'none';
        if (user.displayName) form.elements.fullName.value = user.displayName;
      }
    }).catch(fail);

    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!checked('agree')) return BB.toast('يجب الموافقة على الشروط والموانع', 'err');
      const phone = val('phone');
      if (!/^01[0-9]{9}$/.test(phone.replace(/[^0-9]/g, ''))) return BB.toast('أدخل رقم هاتف مصري صحيح (11 رقمًا)', 'err');
      requireAuth().then(async user => {
        const donor = await BB.store.get('donors', user.uid);
        const last = donor?.lastDonationAt;
        if (last && !BB.canDonate(last)) return BB.toast(`لا يحق لك التبرع قبل ${BB.nextEligibleDate(last).toLocaleDateString('ar-EG')} (مرّ ${BB.daysUntilEligible(last)} يومًا)`, 'err');
        const record = {
          uid: user.uid,
          name: val('fullName'), nationalId: val('nationalId'), birthDate: val('birthDate'),
          governorate: val('governorate'), city: val('city'), address: val('address'),
          phone, whatsapp: val('whatsapp'), email: user.email || val('email'),
          bloodType: val('bloodType'), gender: val('gender'), weight: Number(val('weight')),
          chronic: val('chronic'), lastDonationAt: donor?.lastDonationAt || null,
          available: checked('available'), status: 'active',
          medicalConsent: checked('healthAgree'), consent: true,
          createdAt: donor?.createdAt || BB.store.ts(), updatedAt: BB.store.ts()
        };
        await BB.store.set('donors', user.uid, record);
        await BB.store.set('users', user.uid, { uid: user.uid, name: record.name, email: record.email, role: 'donor', phone, bloodType: record.bloodType, updatedAt: BB.store.ts() });
        success('تم تسجيلك كمتبرع ✅', 'شكرًا لك! بياناتك محفوظة، وسنتواصل معك عند الحاجة إلى فصيلة دمك.',
          `<div class="alert alert-info py-2" style="background:rgba(255,31,53,.08);border-color:var(--bb-border);color:var(--bb-text)">
             تذكّر: يحق لك التبرع مرة كل <b>${BB.cooldownDays()} يومًا</b> فقط، وفق تعليمات وزارة الصحة.</div>`);
      }).catch(fail);
    });
  }

  /* ---------------- طالب نقل دم ---------------- */
  function initRecipient() {
    const form = $('#requestForm'); if (!form) return;
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!checked('agree')) return BB.toast('يجب تأكيد صحة البيانات', 'err');
      const phone = val('contactPhone').replace(/[^0-9]/g, '');
      if (!/^01[0-9]{9}$/.test(phone)) return BB.toast('أدخل رقم هاتف صحيحًا', 'err');
      const data = {
        patientName: val('patientName'), patientAge: Number(val('patientAge')), gender: val('gender'),
        bloodType: val('bloodType'), units: Number(val('units')),
        hospital: val('hospital'), city: val('city'), governorate: 'الدقهلية',
        neededBy: val('neededBy') ? new Date(val('neededBy')).getTime() : null,
        contactName: val('contactName'), phone, relation: val('relation'), notes: val('notes'),
        status: 'pending', createdBy: BB.user?.uid || 'guest', createdAt: BB.store.ts()
      };
      BB.store.add('requests', data).then(() => {
        success('تم استلام طلبك ✅', 'سيتم مراجعة الطلب من الفريق المختص والتواصل معك في أقرب وقت.')
      }).catch(fail);
    });
  }

  /* ---------------- متطوع ---------------- */
  function initVolunteer() {
    const form = $('#volunteerForm'); if (!form) return;
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!checked('agree')) return BB.toast('يجب الموافقة على شروط التطوع', 'err');
      const phone = val('phone').replace(/[^0-9]/g, '');
      if (!/^01[0-9]{9}$/.test(phone)) return BB.toast('أدخل رقم هاتف صحيحًا', 'err');
      BB.store.add('volunteers', {
        name: val('fullName'), phone, email: val('email'), city: val('city'),
        area: val('area'), availability: val('availability'), skills: val('skills'),
        status: 'active', uid: BB.user?.uid || null, createdAt: BB.store.ts()
      }).then(() => success('تم تسجيلك كمتطوع ✅', 'شكرًا لوقتك وجهدك، سنتواصل معك قريبًا للمشاركة في الحملات.'))
        .catch(fail);
    });
  }

  document.addEventListener('DOMContentLoaded', () => { initDonor(); initRecipient(); initVolunteer(); });
})();
