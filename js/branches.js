/* الفروع وفصائل الدم المتاحة */
(function () {
  /* مصدر واحد للفروع: public/js/config.js (يُستخدم أيضًا في تعبئة Firebase) */
  const DEFAULT_BRANCHES = (window.BB && BB.CFG.defaultBranches) || [];
  const params = new URLSearchParams(location.search);
  const typeFilter = params.get('type') || '';

  function status(units) { return units > 0 ? `<span class="pill ok">متاح (${units})</span>` : '<span class="pill warn">غير متاح</span>'; }

  function renderList(rows) {
    const grid = document.getElementById('branchGrid'); if (!grid) return;
    const cities = [...new Set(rows.map(b => b.city).filter(Boolean))];
    const citySel = document.getElementById('branchCity');
    if (citySel && citySel.options.length <= 1) cities.forEach(c => citySel.add(new Option(c, c)));
    const draw = () => {
      const q = (document.getElementById('branchSearch')?.value || '').trim();
      const city = document.getElementById('branchCity')?.value || '';
      const bt = document.getElementById('branchType')?.value || typeFilter || '';
      const list = rows.filter(b => b.active !== false && (!city || b.city === city) &&
        (!bt || Number(b.stock?.[bt] || 0) > 0) && (!q || (b.name + ' ' + b.city + ' ' + b.address).includes(q)));
      grid.innerHTML = list.length ? list.map(b => `
        <div class="bb-card">
          <div class="d-flex justify-content-between align-items-start gap-2">
            <h6 class="mb-1"><i class="fa-solid fa-hospital text-danger"></i> ${BB.escape(b.name)}</h6>
            <span class="pill">${BB.escape(b.city || '')}</span>
          </div>
          <p style="font-size:13px;color:var(--bb-muted);line-height:1.9;margin:6px 0 14px">
            <i class="fa-solid fa-location-dot text-danger"></i> ${BB.escape(b.address || '—')}<br>
            <i class="fa-solid fa-phone text-danger"></i> ${BB.escape(b.phone || '—')}<br>
            <i class="fa-solid fa-clock text-danger"></i> ${BB.escape(b.hours || '—')}
          </p>
          <div class="blood-grid" style="grid-template-columns:repeat(4,1fr);gap:8px">
            ${BB.types.map(t => `<div style="background:var(--bb-bg-2);border:1px solid var(--bb-border);border-radius:8px;padding:8px 4px;text-align:center"><b style="color:var(--bb-red);font-size:13px">${t}</b><div style="font-size:11px;color:var(--bb-muted)">${Number(b.stock?.[t] || 0)} وحدة</div></div>`).join('')}
          </div>
          <a href="branch.html?id=${encodeURIComponent(b.id)}${bt ? '&type=' + encodeURIComponent(bt) : ''}" class="bb-btn sm block mt-3">تفاصيل الفرع والفصائل <i class="fa-solid fa-arrow-left"></i></a>
        </div>`).join('') : '<div class="empty" style="grid-column:1/-1"><i class="fa-solid fa-magnifying-glass"></i> لا توجد فروع مطابقة للبحث.</div>';
    };
    ['branchSearch', 'branchCity', 'branchType'].forEach(id => document.getElementById(id)?.addEventListener('input', draw));
    if (typeFilter) { const sel = document.getElementById('branchType'); if (sel) sel.value = typeFilter; }
    draw();
  }

  function renderDetail(rows) {
    const box = document.getElementById('branchDetail'); if (!box) return;
    const id = params.get('id');
    const b = rows.find(x => x.id === id) || rows[0];
    if (!b) { box.innerHTML = '<div class="empty">لا يوجد فرع.</div>'; return; }
    document.getElementById('branchTitle').textContent = b.name;
    box.innerHTML = `
      <div class="bb-grid grid-2 mb-4">
        <div class="bb-card"><h6><i class="fa-solid fa-location-dot text-danger"></i> العنوان</h6><p class="bb-subtitle mb-2">${BB.escape(b.address || '—')}</p>
          <h6><i class="fa-solid fa-phone text-danger"></i> الهاتف</h6><p class="bb-subtitle mb-2" dir="ltr" style="text-align:right">${BB.escape(b.phone || '—')}</p>
          <h6><i class="fa-solid fa-clock text-danger"></i> مواعيد العمل</h6><p class="bb-subtitle mb-0">${BB.escape(b.hours || '—')}</p></div>
        <div class="bb-card"><h6><i class="fa-solid fa-droplet text-danger"></i> الفصائل المتاحة حاليًا</h6>
          <div class="blood-grid mt-3">${BB.types.map(t => `<div class="blood-tile ${t === (params.get('type') || '') ? 'active' : ''}"><b>${t}</b><small style="color:${Number(b.stock?.[t] || 0) > 0 ? 'var(--bb-ok)' : 'var(--bb-warn)'}">${Number(b.stock?.[t] || 0) > 0 ? Number(b.stock[t]) + ' وحدة' : 'غير متاح'}</small></div>`).join('')}</div>
          <p class="hint mt-3">المخزون يُحدَّث من لوحة التحكم، ويُرجى الاتصال بالفرع للتأكيد قبل التوجه.</p>
        </div>
      </div>
      <div class="d-flex gap-2 flex-wrap">
        <a href="recipient.html" class="bb-btn"><i class="fa-solid fa-bed-pulse"></i> اطلب نقل دم</a>
        <a href="donor.html" class="bb-btn ghost"><i class="fa-solid fa-hand-holding-droplet"></i> سجّل كمتبرع</a>
        <a href="branches.html" class="bb-btn ghost"><i class="fa-solid fa-arrow-right"></i> كل الفروع</a>
      </div>`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-branches-note]').forEach(el => { if (BB.settings?.branchesNote) el.textContent = BB.settings.branchesNote; });
    BB.store.list('branches').then(rows => {
      if (!rows.length && BB.mode === 'local') {
        const db = JSON.parse(localStorage.getItem('bb_local_db_v1') || '{}');
        db.branches = Object.fromEntries(DEFAULT_BRANCHES.map(b => [b.id, b]));
        localStorage.setItem('bb_local_db_v1', JSON.stringify(db));
        rows = DEFAULT_BRANCHES;
      }
      renderList(rows); renderDetail(rows);
      document.getElementById('branchCount')?.replaceChildren(document.createTextNode(rows.filter(b => b.active !== false).length));
    });
  });
})();
