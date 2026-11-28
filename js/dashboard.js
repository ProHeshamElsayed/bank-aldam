/* لوحة تحكم بنك الدم - إدارة كاملة للموقع */
(function () {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = BB.escape;
  const COLLECTIONS = ['donors', 'users', 'requests', 'donations', 'branches', 'messages', 'notifications', 'volunteers', 'auditLogs', 'reports'];
  const state = {};
  let currentReport = null;

  function log(action, detail = '') {
    return BB.store.add('auditLogs', { action, detail, by: BB.user?.email || 'admin', at: Date.now(), createdAt: BB.store.ts() });
  }
  function fmt(v) { return BB.dateText(v); }
  function statusPill(s) {
    const map = { pending: ['warn', 'قيد المراجعة'], approved: ['ok', 'معتمد'], rejected: ['', 'مرفوض'], fulfilled: ['ok', 'تم التنفيذ'], active: ['ok', 'نشط'], new: ['', 'جديد'], replied: ['ok', 'تم الرد'] };
    const [cls, label] = map[s] || ['', s || '—'];
    return `<span class="pill ${cls}">${label}</span>`;
  }
  function badgeCount(id, n) { const el = $('#' + id); if (el) el.textContent = n.toLocaleString('ar-EG'); }

  /* ---------------- التحميل ---------------- */
  function loadAll() {
    return Promise.all(COLLECTIONS.map(c => BB.store.list(c))).then(results => {
      COLLECTIONS.forEach((c, i) => state[c] = results[i]);
      renderAll();
    });
  }
  function renderAll() {
    badgeCount('sDonors', state.donors.length);
    badgeCount('sRequests', state.requests.length);
    badgeCount('sDonations', state.donations.length);
    badgeCount('sBranches', state.branches.filter(b => b.active !== false).length);
    $('#cooldownLabel').textContent = BB.cooldownDays();
    renderOverview(); renderDonors(); renderRecipients(); renderRequests(); renderDonations();
    renderMessages(); renderNotifications(); renderBranches(); renderSecurity(); renderSync();
    fillSettingsForms();
  }

  /* ---------------- التنقل ---------------- */
  function initNav() {
    $$('.dash-nav [data-panel]').forEach(a => a.addEventListener('click', () => {
      const key = a.dataset.panel;
      $$('.dash-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === key));
      $$('.dash-nav a').forEach(x => x.classList.toggle('active', x === a));
      $('#panelTitle').textContent = a.textContent.trim();
      if (key === 'reports' && !currentReport) generateReport('donors');
    }));
    $$('[data-goto]').forEach(b => b.addEventListener('click', () => $(`.dash-nav [data-panel="${b.dataset.goto}"]`)?.click()));
  }

  /* ---------------- overview ---------------- */
  function renderOverview() {
    const box = $('#overviewRequests');
    box.innerHTML = state.requests.length ? state.requests.slice(0, 5).map(r => `
      <div class="d-flex justify-content-between align-items-center py-2" style="border-bottom:1px solid var(--bb-border);font-size:13px">
        <span>${esc(r.patientName)} <span class="pill">${esc(r.bloodType)}</span></span>
        <span>${statusPill(r.status)} <small class="text-muted">${fmt(r.createdAt)}</small></span>
      </div>`).join('') : '<div class="empty"><i class="fa-solid fa-inbox"></i> لا توجد طلبات بعد.</div>';
  }

  /* ---------------- المتبرعون ---------------- */
  function renderDonors() {
    const body = $('#donorRows');
    const q = $('#donorSearch')?.value?.toLowerCase() || '';
    const type = $('#donorType')?.value || '';
    const rows = state.donors.filter(d => (!q || [d.name, d.phone, d.city, d.nationalId].join(' ').toLowerCase().includes(q)) && (!type || d.bloodType === type));
    body.innerHTML = rows.length ? rows.map(d => {
      const last = d.lastDonationAt || state.donations.filter(x => x.donorId === d.id).reduce((m, x) => Math.max(m, BB.toMs(x.donationDate) || 0), 0);
      const ok = BB.canDonate(last);
      const next = BB.nextEligibleDate(last);
      return `<tr>
        <td><b>${esc(d.name)}</b><div class="hint">${esc(d.email || '')}</div></td>
        <td><span class="pill">${esc(d.bloodType || '—')}</span></td>
        <td dir="ltr" style="text-align:right">${esc(d.phone || '—')}</td>
        <td>${esc(d.city || '—')}</td>
        <td>${last ? fmt(last) : 'لم يتبرع'}</td>
        <td>${last ? (ok ? '<span class="pill ok">يحق له الآن</span>' : `<span class="pill warn">${BB.daysUntilEligible(last)} يوم</span><div class="hint">${next.toLocaleDateString('ar-EG')}</div>`) : '—'}</td>
        <td>${statusPill(d.status || (d.available ? 'active' : 'new'))}</td>
        <td><button class="bb-btn sm ghost" data-view-donor="${d.id}"><i class="fa-solid fa-eye"></i></button>
            <button class="bb-btn sm ghost" data-del="donors:${d.id}"><i class="fa-solid fa-trash"></i></button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="8"><div class="empty"><i class="fa-solid fa-users"></i> لا يوجد متبرعون مطابقون.</div></td></tr>';
    $$('[data-view-donor]').forEach(b => b.onclick = () => showRecord('بيانات المتبرع', state.donors.find(d => d.id === b.dataset.viewDonor)));
    bindDeletes();
  }

  function renderRecipients() {
    const body = $('#recipientRows');
    const rows = state.requests;
    body.innerHTML = rows.length ? rows.map(r => `<tr>
      <td><b>${esc(r.patientName)}</b><div class="hint">${r.patientAge || '—'} سنة</div></td>
      <td><span class="pill">${esc(r.bloodType)}</span></td><td>${esc(r.hospital || '—')}</td>
      <td>${esc(r.contactName || '—')}</td><td dir="ltr" style="text-align:right">${esc(r.phone || '—')}</td>
      <td>${fmt(r.createdAt)}</td><td>${statusPill(r.status)}</td></tr>`).join('') : '<tr><td colspan="7"><div class="empty">لا يوجد طالبو دم مسجلون.</div></td></tr>';
  }

  /* ---------------- الطلبات ---------------- */
  function renderRequests() {
    const body = $('#requestRows');
    const f = $('#requestFilter')?.value || '';
    const rows = state.requests.filter(r => !f || r.status === f);
    body.innerHTML = rows.length ? rows.map(r => `<tr>
      <td><b>${esc(r.patientName)}</b><div class="hint">${esc(r.city || '')}</div></td>
      <td><span class="pill">${esc(r.bloodType)}</span></td><td>${r.units || 1}</td><td>${esc(r.hospital || '—')}</td>
      <td dir="ltr" style="text-align:right">${esc(r.phone || '—')}</td><td>${fmt(r.createdAt)}</td>
      <td>
        <select class="control" style="padding:5px 8px;font-size:12px" data-status="${r.id}">
          ${['pending', 'approved', 'rejected', 'fulfilled'].map(s => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${statusPill(s).replace(/<[^>]+>/g, '')}</option>`).join('')}
        </select>
      </td>
      <td><button class="bb-btn sm ghost" data-view-req="${r.id}"><i class="fa-solid fa-eye"></i></button>
          <button class="bb-btn sm ghost" data-del="requests:${r.id}"><i class="fa-solid fa-trash"></i></button></td></tr>`).join('') : '<tr><td colspan="8"><div class="empty"><i class="fa-solid fa-inbox"></i> لا توجد طلبات.</div></td></tr>';
    $$('[data-status]').forEach(s => s.onchange = () => {
      BB.store.set('requests', s.dataset.status, { status: s.value, updatedAt: BB.store.ts() }).then(() => {
        log('تحديث حالة طلب', s.dataset.status + ' => ' + s.value); loadAll(); BB.toast('تم تحديث الحالة', 'ok');
      });
    });
    $$('[data-view-req]').forEach(b => b.onclick = () => showRecord('تفاصيل الطلب', state.requests.find(r => r.id === b.dataset.viewReq)));
    bindDeletes();
  }

  /* ---------------- التبرعات / الحظر ---------------- */
  function fillDonationSelects() {
    const d = $('#donationDonor'), b = $('#donationBranch');
    d.innerHTML = '<option value="">اختر المتبرع</option>' + state.donors.map(x => `<option value="${x.id}">${esc(x.name)} (${esc(x.bloodType || '—')})</option>`).join('');
    b.innerHTML = '<option value="">اختر الفرع</option>' + state.branches.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
  }
  function checkDonationEligibility() {
    const id = $('#donationDonor')?.value;
    const box = $('#donationCheck'); const btn = $('#donationForm button[type=submit]');
    if (!id) { box.style.display = 'none'; if (btn) btn.disabled = false; return; }
    const donor = state.donors.find(d => d.id === id);
    const last = donor?.lastDonationAt || state.donations.filter(x => x.donorId === id).reduce((m, x) => Math.max(m, BB.toMs(x.donationDate) || 0), 0);
    box.style.display = 'block';
    if (last && !BB.canDonate(last)) {
      box.className = 'cooldown-note';
      box.innerHTML = `<i class="fa-solid fa-ban"></i> هذا المتبرع تبرّع في ${fmt(last)}. المتبقي <b>${BB.daysUntilEligible(last)} يومًا</b> حتى ${BB.nextEligibleDate(last).toLocaleDateString('ar-EG')} - لا يمكن تسجيل تبرع جديد.`;
      if (btn) btn.disabled = true;
    } else {
      box.className = 'cooldown-note'; box.style.background = 'rgba(40,199,111,.08)'; box.style.borderColor = 'rgba(40,199,111,.35)';
      box.innerHTML = `<i class="fa-solid fa-circle-check"></i> المتبرع مؤهل للتبرع${last ? ' (آخر تبرع: ' + fmt(last) + ')' : ''}.`;
      btn.disabled = false;
    }
  }
  function renderDonations() {
    fillDonationSelects();
    const box = $('#donationList');
    box.innerHTML = state.donations.length ? state.donations.slice(0, 10).map(d => {
      const donor = state.donors.find(x => x.id === d.donorId);
      return `<div class="d-flex justify-content-between py-2" style="border-bottom:1px solid var(--bb-border);font-size:13px">
        <span><i class="fa-solid fa-droplet text-danger"></i> ${esc(donor?.name || d.donorId)} <span class="pill">${esc(donor?.bloodType || d.bloodType || '')}</span></span>
        <span>${fmt(d.donationDate)} <button class="bb-btn sm ghost" data-del="donations:${d.id}"><i class="fa-solid fa-trash"></i></button></span>
      </div>`;
    }).join('') : '<div class="empty"><i class="fa-solid fa-droplet"></i> لا توجد تبرعات مسجلة.</div>';
    bindDeletes();
  }

  /* ---------------- الرسائل ---------------- */
  function renderMessages() {
    const body = $('#messageRows');
    body.innerHTML = state.messages.length ? state.messages.map(m => `<tr>
      <td>${esc(m.name || '')}</td><td>${esc(m.email || '')}</td><td>${esc(m.subject || '')}</td>
      <td style="max-width:320px">${esc((m.body || '').slice(0, 120))}</td><td>${fmt(m.createdAt)}</td>
      <td><button class="bb-btn sm ghost" data-view-msg="${m.id}"><i class="fa-solid fa-eye"></i></button>
          <button class="bb-btn sm ghost" data-del="messages:${m.id}"><i class="fa-solid fa-trash"></i></button></td></tr>`).join('') : '<tr><td colspan="6"><div class="empty"><i class="fa-solid fa-envelope"></i> لا توجد رسائل.</div></td></tr>';
    $$('[data-view-msg]').forEach(b => b.onclick = () => showRecord('الرسالة', state.messages.find(m => m.id === b.dataset.viewMsg)));
    bindDeletes();
  }

  /* ---------------- الإشعارات ---------------- */
  function renderNotifications() {
    const box = $('#notifyList');
    box.innerHTML = state.notifications.length ? state.notifications.map(n => `<div class="d-flex justify-content-between align-items-start py-2" style="border-bottom:1px solid var(--bb-border)">
      <div><b style="font-size:13px">${esc(n.title)}</b><div class="hint">${esc(n.body || '').slice(0, 90)}</div>
      <span class="pill">${n.bloodType || 'كل الفصائل'}</span> <span class="pill">${esc(n.city || 'كل المدن')}</span></div>
      <button class="bb-btn sm ghost" data-del="notifications:${n.id}"><i class="fa-solid fa-trash"></i></button></div>`).join('') : '<div class="empty"><i class="fa-solid fa-bell"></i> لا توجد إشعارات.</div>';
    bindDeletes();
  }

  /* ---------------- الفروع والمخزون ---------------- */
  function renderBranches() {
    const body = $('#branchRows');
    body.innerHTML = state.branches.length ? state.branches.map(b => `<tr data-branch="${b.id}">
      <td><b>${esc(b.name)}</b><div class="hint">${esc(b.address || '')} ${esc(b.phone || '')}</div></td>
      <td>${esc(b.city || '—')}</td>
      <td><label class="switch"><input type="checkbox" data-active="${b.id}" ${b.active !== false ? 'checked' : ''}><span class="slider"></span></label></td>
      <td><div class="d-flex flex-wrap gap-1">${BB.types.map(t => `<span style="font-size:11px"><b class="text-danger">${t}</b><input class="stock-input" type="number" min="0" data-stock="${b.id}:${t}" value="${Number(b.stock?.[t] || 0)}"></span>`).join('')}</div></td>
      <td><button class="bb-btn sm" data-save-stock="${b.id}">حفظ</button></td>
      <td><button class="bb-btn sm ghost" data-del="branches:${b.id}"><i class="fa-solid fa-trash"></i></button></td></tr>`).join('') : '<tr><td colspan="6"><div class="empty">لا توجد فروع - أضف فرعًا جديدًا.</div></td></tr>';
    $$('[data-save-stock]').forEach(btn => btn.onclick = () => {
      const id = btn.dataset.saveStock, stock = {};
      $$(`[data-stock^="${id}:"]`).forEach(i => stock[i.dataset.stock.split(':')[1]] = Math.max(0, Number(i.value) || 0));
      BB.store.set('branches', id, { stock, updatedAt: BB.store.ts() }).then(() => { log('تحديث مخزون فرع', id); BB.toast('تم حفظ المخزون ✅', 'ok'); loadAll(); });
    });
    $$('[data-active]').forEach(i => i.onchange = () => BB.store.set('branches', i.dataset.active, { active: i.checked }).then(() => loadAll()));
    bindDeletes();
  }

  /* ---------------- الأمان ---------------- */
  function renderSecurity() {
    $('#maintenanceMode').checked = !!BB.settings.maintenance;
    const rows = state.auditLogs.slice(0, 30);
    $('#auditList').innerHTML = rows.length ? rows.map(a => `<div style="border-bottom:1px solid var(--bb-border);padding:5px 0">${fmt(a.at || a.createdAt)} - ${esc(a.by)} - ${esc(a.action)} ${esc(a.detail || '')}</div>`).join('') : 'لا توجد عمليات مسجلة.';
  }

  /* ---------------- المزامنة ---------------- */
  function renderSync() {
    $('#dbMode').textContent = BB.mode === 'firebase' ? 'Firestore متصل' : 'وضع المعاينة المحلية';
    $('#syncInfo').textContent = BB.mode === 'firebase' ? `المشروع: ${BB.CFG.firebase.projectId} - المزامنة فورية عبر Firestore` : 'البيانات محفوظة في متصفح هذا الجهاز فقط.';
    $('#syncCollections').innerHTML = COLLECTIONS.map(c => `<div class="d-flex justify-content-between py-2" style="border-bottom:1px solid var(--bb-border);font-size:13px"><span>${c}</span><b>${state[c]?.length || 0}</b></div>`).join('');
  }

  /* ---------------- النوافذ والإعدادات ---------------- */
  function showRecord(title, data) {
    $('#recordTitle').textContent = title;
    $('#recordBody').textContent = JSON.stringify(stripTimes(data), null, 2);
    BB.openModal('recordModal');
  }
  function stripTimes(o) {
    const c = JSON.parse(JSON.stringify(o || {}));
    Object.keys(c).forEach(k => { if (/At$|^at$/.test(k) && typeof c[k] === 'object' && c[k]?.seconds) c[k] = new Date(c[k].seconds * 1000).toISOString(); });
    return c;
  }
  function bindDeletes() {
    $$('[data-del]').forEach(b => b.onclick = () => {
      const [col, id] = b.dataset.del.split(':');
      BB.confirm('هل تريد حذف هذا السجل نهائيًا؟', () => BB.store.remove(col, id).then(() => { log('حذف سجل', col + '/' + id); loadAll(); BB.toast('تم الحذف'); }));
    });
  }

  function fillSettingsForms() {
    const s = BB.settings, b = s.banner || {}, p = s.popup || {}, ct = s.contact || {};
    const f = $('#bannerForm'); if (f) {
      f.title.value = b.title || ''; f.text.value = b.text || ''; f.image.value = b.image || ''; f.enabled.checked = b.enabled !== false;
      f.verseText.value = s.verseText || ''; f.verseSource.value = s.verseSource || ''; f.cooldownDays.value = BB.cooldownDays();
      f.audioUrl.value = s.audioUrl || ''; f.audioEnabled.checked = s.audioEnabled !== false;
      f.verseAutoplay.checked = s.verseAutoplay !== false; f.verseVisible.checked = s.verseVisible !== false;
    }
    const idf = $('#identityForm'); if (idf) {
      idf.siteName.value = s.siteName || ''; idf.founder.value = s.founder || ''; idf.ministry.value = s.ministry || '';
      idf.phone.value = ct.phone || ''; idf.email.value = ct.email || ''; idf.address.value = ct.address || '';
    }
    const pf = $('#popupForm'); if (pf) {
      pf.enabled.checked = !!p.enabled; pf.title.value = p.title || ''; pf.body.value = p.body || '';
      pf.image.value = p.image || ''; pf.cta.value = p.cta || ''; pf.link.value = p.link || '';
      $('#popupPreview').innerHTML = p.enabled ? `<img src="${esc(p.image)}" style="max-height:140px;border-radius:10px;display:${p.image ? 'block' : 'none'};margin:auto"><h6 class="mt-3">${esc(p.title)}</h6><p style="color:var(--bb-muted);font-size:13px">${esc(p.body)}</p><span class="bb-btn sm">${esc(p.cta || 'سجّل الآن')}</span>` : '<i class="fa-solid fa-window-maximize fa-3x text-danger"></i><p class="mt-3" style="color:var(--bb-muted)">النافذة غير مفعّلة.</p>';
    }
  }

  /* ---------------- التقارير ---------------- */
  function generateReport(type) {
    let rows = [], cols = [];
    if (type === 'donors') {
      cols = ['الاسم', 'الفصيلة', 'الهاتف', 'المدينة', 'آخر تبرع', 'التالي المسموح'];
      rows = state.donors.map(d => {
        const last = d.lastDonationAt; const next = BB.nextEligibleDate(last);
        return [d.name, d.bloodType, d.phone, d.city, fmt(last), next ? next.toLocaleDateString('ar-EG') : 'مؤهل الآن'];
      });
    } else if (type === 'requests') {
      cols = ['المريض', 'الفصيلة', 'الوحدات', 'المستشفى', 'الهاتف', 'الحالة', 'التاريخ'];
      rows = state.requests.map(r => [r.patientName, r.bloodType, r.units, r.hospital, r.phone, r.status, fmt(r.createdAt)]);
    } else {
      cols = ['الفرع', 'المدينة'] .concat(BB.types);
      rows = state.branches.map(b => [b.name, b.city].concat(BB.types.map(t => Number(b.stock?.[t] || 0))));
    }
    currentReport = { type, cols, rows };
    $('#reportBox').innerHTML = `<div class="p-3"><h6 class="text-danger mb-3">${esc(type)} - ${rows.length} سجل</h6>
      <table class="bb-table"><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  /* رفع صور/صوت: Firebase Storage في وضع الإنتاج، أو Data URL في المعاينة المحلية */
  function bindUpload(inputId, folder, targetInput) {
    const input = document.getElementById(inputId); if (!input) return;
    input.onchange = () => {
      const file = input.files[0]; if (!file) return;
      BB.toast('جارٍ رفع الملف...');
      if (BB.mode === 'firebase' && BB.storage) {
        const ref = BB.storage.ref(`${folder}/${Date.now()}_${file.name}`);
        ref.put(file).then(() => ref.getDownloadURL()).then(url => {
          targetInput.value = url; BB.toast('تم الرفع ✅ لا تنسَ الحفظ', 'ok');
        }).catch(err => BB.toast('تعذر الرفع: ' + BB.escape(err.message || ''), 'err'));
      } else {
        const r = new FileReader();
        r.onload = () => { targetInput.value = r.result; BB.toast('تم اختيار الملف ✅ لا تنسَ الحفظ', 'ok'); };
        r.readAsDataURL(file);
      }
    };
  }

  /* ---------------- الأحداث ---------------- */
  function initEvents() {
    bindUpload('bannerUpload', 'banners', $('#bannerForm')?.elements.image);
    bindUpload('audioUpload', 'audio', $('#bannerForm')?.elements.audioUrl);
    $('#testVerse')?.addEventListener('click', () => {
      const state = $('#testVerseState');
      state.textContent = 'جارٍ التشغيل...';
      const f = $('#bannerForm');
      if (f) { BB.settings.verseText = f.verseText.value; BB.settings.verseSource = f.verseSource.value; BB.settings.audioUrl = f.audioUrl.value; }
      BB.playVerse(true).then(ok => { state.textContent = ok ? 'تم التشغيل ✅' : 'الصوت مكتوم أو المتصفح يمنع التشغيل التلقائي'; });
    });
    bindUpload('popupUpload', 'banners', $('#popupForm')?.elements.image);
    $$('[data-report]').forEach(b => b.onclick = () => generateReport(b.dataset.report));
    $('#printReport').onclick = () => window.print();
    $('#csvReport').onclick = () => {
      if (!currentReport) return;
      const csv = [currentReport.cols, ...currentReport.rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
      download('\uFEFF' + csv, 'report-' + currentReport.type + '.csv', 'text/csv');
    };
    $('#donorSearch').oninput = renderDonors; $('#donorType').onchange = renderDonors;
    $('#requestFilter').onchange = renderRequests; $('#refreshRequests').onclick = loadAll;
    $('#exportDonors').onclick = () => {
      const csv = ['الاسم,الفصيلة,الهاتف,المدينة,آخر تبرع', ...state.donors.map(d => [d.name, d.bloodType, d.phone, d.city, fmt(d.lastDonationAt)].map(v => `"${String(v ?? '')}"`).join(','))].join('\n');
      download('\uFEFF' + csv, 'donors.csv', 'text/csv');
    };
    $('#donationDonor').onchange = checkDonationEligibility;
    $('#donationForm').onsubmit = e => {
      e.preventDefault();
      const f = e.target, id = f.donorId.value;
      const donor = state.donors.find(d => d.id === id);
      const last = donor?.lastDonationAt || state.donations.filter(x => x.donorId === id).reduce((m, x) => Math.max(m, BB.toMs(x.donationDate) || 0), 0);
      if (last && !BB.canDonate(last)) return BB.toast('المتبرع لم يكتمل فترة الـ 6 شهور بعد', 'err');
      const date = new Date(f.date.value).getTime();
      const data = { donorId: id, donorName: donor?.name, bloodType: donor?.bloodType, branchId: f.branchId.value, donationDate: date, units: Number(f.units.value), recordedBy: BB.user?.email || 'admin', createdAt: BB.store.ts() };
      const branch = state.branches.find(b => b.id === f.branchId.value);
      const stock = { ...(branch?.stock || {}) };
      if (data.bloodType) stock[data.bloodType] = Number(stock[data.bloodType] || 0) + data.units;
      const ops = [
        { type: 'set', collection: 'donations', id: BB.store.newId('donations'), data },
        { type: 'set', collection: 'donors', id, data: { lastDonationAt: date, lastBranchId: f.branchId.value } }
      ];
      if (branch) ops.push({ type: 'set', collection: 'branches', id: branch.id, data: { stock } });
      /* دفعة واحدة: شرط getAfter في قواعد Firestore يتطلب تحديث المتبرع مع التبرع */
      BB.store.batch(ops).then(() => { log('تسجيل تبرع', `${donor?.name} - ${data.bloodType}`); BB.toast('تم تسجيل التبرع وتحديث موعد التبرع القادم ✅', 'ok'); f.reset(); loadAll(); })
        .catch(err => BB.toast('تعذر تسجيل التبرع: ' + BB.escape(err.message || 'تأكد من انقضاء فترة الـ 6 شهور'), 'err'));
    };
    $('#notifyForm').onsubmit = e => {
      e.preventDefault(); const f = e.target;
      BB.store.add('notifications', { title: f.title.value, body: f.body.value, bloodType: f.bloodType.value, city: f.city.value, sentAt: BB.store.ts(), createdAt: BB.store.ts() })
        .then(() => { log('إرسال إشعار', f.title.value); BB.toast('تم حفظ الإشعار ✅', 'ok'); f.reset(); loadAll(); });
    };
    $('#bannerForm').onsubmit = e => {
      e.preventDefault(); const f = e.target;
      BB.saveSettings({
        banner: { title: f.title.value, text: f.text.value, image: f.image.value, enabled: f.enabled.checked },
        verseText: f.verseText.value, verseSource: f.verseSource.value,
        cooldownDays: Math.max(1, Number(f.cooldownDays.value) || 180),
        audioUrl: f.audioUrl.value, audioEnabled: f.audioEnabled.checked,
        verseAutoplay: f.verseAutoplay.checked, verseVisible: f.verseVisible.checked
      }).then(() => { log('تعديل البنر والنصوص والآية'); BB.toast('تم حفظ البنر والآية ✅', 'ok'); loadAll(); });
    };
    $('#identityForm').onsubmit = e => {
      e.preventDefault(); const f = e.target;
      BB.saveSettings({ siteName: f.siteName.value, founder: f.founder.value, ministry: f.ministry.value,
        contact: { phone: f.phone.value, email: f.email.value, address: f.address.value } })
        .then(() => { log('تعديل بيانات الموقع'); BB.toast('تم الحفظ ✅', 'ok'); BB.loadSettings().then(loadAll); });
    };
    $('#popupForm').onsubmit = e => {
      e.preventDefault(); const f = e.target;
      BB.saveSettings({ popup: { enabled: f.enabled.checked, title: f.title.value, body: f.body.value, image: f.image.value, cta: f.cta.value, link: f.link.value } })
        .then(() => { log('تعديل النافذة المنبثقة'); BB.toast('تم الحفظ ✅', 'ok'); fillSettingsForms(); });
    };
    $('#branchForm').onsubmit = e => {
      e.preventDefault(); const f = e.target;
      const stock = Object.fromEntries(BB.types.map(t => [t, 0]));
      BB.store.add('branches', { name: f.name.value, city: f.city.value, phone: f.phone.value, address: f.address.value, hours: f.hours.value, active: true, stock, createdAt: BB.store.ts() })
        .then(() => { log('إضافة فرع', f.name.value); BB.toast('تمت إضافة الفرع ✅', 'ok'); f.reset(); loadAll(); });
    };
    $('#maintenanceMode').onchange = e => BB.saveSettings({ maintenance: e.target.checked }).then(() => BB.toast('تم تحديث وضع الصيانة'));
    $('#grantAdmin').onclick = () => {
      const email = $('#adminEmail').value.trim();
      $('#grantHint').textContent = email ? `نفّذ: node tools/set-admin.js ${email} (بعد إعداد firebase service account).` : 'أدخل البريد أولًا.';
    };
    $('#clearAudit').onclick = () => BB.confirm('مسح سجل العمليات؟', () => BB.store.list('auditLogs').then(rs => Promise.all(rs.map(r => BB.store.remove('auditLogs', r.id)))).then(loadAll));
    $('#backupDownload').onclick = exportBackup;
    $('#backupFile').onchange = importBackup;
    $('#syncNow').onclick = () => { loadAll().then(() => { BB.toast('تمت المزامنة ✅', 'ok'); $('#syncState').textContent = 'تمت المزامنة الآن'; }); };
    $('#openFirebase').onclick = () => window.open(`https://console.firebase.google.com/project/${encodeURIComponent(BB.CFG.firebase.projectId)}/firestore`, '_blank');
    $('#previewSite').onclick = () => window.open('index.html', '_blank');
    $('#dashLogout').onclick = () => BB.logout();
  }
  function download(content, name, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: type || 'application/json' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportBackup() {
    Promise.all(COLLECTIONS.map(c => BB.store.list(c))).then(results => {
      const dump = { exportedAt: new Date().toISOString(), version: 1, settings: BB.settings, data: {} };
      COLLECTIONS.forEach((c, i) => dump.data[c] = results[i]);
      download(JSON.stringify(dump, null, 2), 'bloodbank-backup-' + new Date().toISOString().slice(0, 10) + '.json');
      localStorage.setItem('bb_last_backup', new Date().toLocaleString('ar-EG'));
      $('#backupStatus').textContent = 'آخر نسخة: ' + localStorage.getItem('bb_last_backup');
      log('نسخة احتياطية');
    });
  }
  function importBackup(e) {
    const file = e.target.files[0]; if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const dump = JSON.parse(r.result);
        if (!dump.data || !confirm('سيتم استيراد البيانات ودمجها مع الموجود. متابعة؟')) return;
        const tasks = [];
        Object.entries(dump.data).forEach(([col, rows]) => (rows || []).forEach(row => tasks.push(BB.store.set(col, row.id, row))));
        if (dump.settings) tasks.push(BB.saveSettings(dump.settings));
        Promise.all(tasks).then(() => { log('استيراد نسخة احتياطية'); BB.toast('تم استيراد النسخة ✅', 'ok'); loadAll(); });
      } catch (err) { BB.toast('ملف النسخة غير صالح', 'err'); }
    };
    r.readAsText(file);
  }

  /* ---------------- البدء ---------------- */
  document.addEventListener('DOMContentLoaded', () => {
    initNav(); initEvents();
    $('#backupStatus').textContent = 'آخر نسخة: ' + (localStorage.getItem('bb_last_backup') || '—');
    document.addEventListener('bb:auth', e => {
      const allowed = BB.mode === 'local' || e.detail.admin;
      $('#adminGate').style.display = allowed ? 'none' : 'grid';
      $('#dashApp').style.display = allowed ? 'grid' : 'none';
      if (allowed) loadAll();
    });
    /* تحميل أولي مباشر: حدث bb:auth قد يُرسل قبل تسجيل المستمع أثناء تهيئة النواة */
    if (BB.user || BB.mode === 'local') {
      $('#adminGate').style.display = 'none'; $('#dashApp').style.display = 'grid';
      BB.loadSettings().then(loadAll);
    }
  });
})();
