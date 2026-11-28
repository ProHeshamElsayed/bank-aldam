/* الصفحة الرئيسية: إحصاءات + البحث السريع عن الفصائل */
(function () {
  const $ = id => document.getElementById(id);

  function loadBranches() {
    return BB.store.list('branches').then(rows => rows.length ? rows : (BB.CFG.defaultBranches || []));
  }

  function fillContact() {
    const c = BB.settings.contact || {};
    document.querySelectorAll('[data-contact-phone]').forEach(el => el.textContent = c.phone || '');
    document.querySelectorAll('[data-contact-email]').forEach(el => el.textContent = c.email || '');
    document.querySelectorAll('[data-contact-address]').forEach(el => el.textContent = c.address || '');
  }

  function renderBloodTiles() {
    const box = $('homeBloodTypes'); if (!box) return;
    box.innerHTML = BB.types.map(t => `<div class="blood-tile" data-type="${t}" role="button" tabindex="0"><b>${t}</b><small>اعرض المتاح</small></div>`).join('');
    box.querySelectorAll('.blood-tile').forEach(tile => {
      tile.addEventListener('click', () => showResults(tile.dataset.type));
      tile.addEventListener('keydown', e => { if (e.key === 'Enter') showResults(tile.dataset.type); });
    });
  }

  function showResults(type) {
    document.querySelectorAll('.blood-tile').forEach(t => t.classList.toggle('active', t.dataset.type === type));
    const box = $('homeBranchResults');
    box.style.display = 'block';
    box.innerHTML = '<div class="text-center"><span class="loading"></span></div>';
    loadBranches().then(rows => {
      const active = rows.filter(b => b.active !== false);
      const sorted = active.map(b => ({ ...b, units: Number(b.stock?.[type] || 0) })).sort((a, b) => b.units - a.units);
      box.innerHTML = `
        <div class="d-flex justify-content-between align-items-center flex-wrap mb-3">
          <h6 class="mb-0"><i class="fa-solid fa-droplet text-danger"></i> الفصيلة <span class="text-danger">${type}</span> - ${active.length} فرع</h6>
          <a href="branch.html?type=${encodeURIComponent(type)}" class="bb-btn sm ghost">التفاصيل الكاملة <i class="fa-solid fa-arrow-left"></i></a>
        </div>
        ${sorted.length ? sorted.map(b => `
          <div class="d-flex justify-content-between align-items-center py-2" style="border-bottom:1px solid var(--bb-border)">
            <span><i class="fa-solid fa-hospital text-danger"></i> ${BB.escape(b.name)} <small class="text-muted">(${BB.escape(b.city || '')})</small></span>
            <span class="pill ${b.units > 0 ? 'ok' : 'warn'}">${b.units > 0 ? b.units + ' وحدة متاحة' : 'غير متاح حاليًا'}</span>
          </div>`).join('') : '<div class="empty"><i class="fa-solid fa-hospital"></i> لا توجد فروع مسجّلة بعد.</div>'}
        <p class="hint mt-3">آخر تحديث للبيانات يتم من لوحة التحكم. يُرجى الاتصال بالفرع لتأكيد التوفر.</p>`;
    });
  }

  function stats() {
    Promise.all([BB.store.list('donors'), BB.store.list('requests'), loadBranches()]).then(([d, r, b]) => {
      $('statDonors').textContent = d.length;
      $('statRequests').textContent = r.length;
      $('statBranches').textContent = b.filter(x => x.active !== false).length;
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.addEventListener('bb:settings', () => { fillContact(); }, { once: true });
    fillContact(); renderBloodTiles(); stats();
    document.getElementById('messageForm')?.addEventListener('submit', e => {
      e.preventDefault(); const f = e.target;
      BB.store.add('messages', {
        name: f.name.value, email: f.email.value, subject: f.subject.value,
        body: f.body.value, status: 'new', createdAt: BB.store.ts()
      }).then(() => { BB.toast('تم إرسال رسالتك، شكرًا لتواصلك ✅', 'ok'); f.reset(); })
        .catch(err => BB.toast(BB.escape(err.message || 'تعذر الإرسال'), 'err'));
    });
    const sharer = document.getElementById('shareFacebook');
    if (sharer) sharer.href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(location.href);
  });
})();
