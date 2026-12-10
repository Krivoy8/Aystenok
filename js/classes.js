/* Страница занятий: все направления, фильтры по возрасту и направлению, поиск. */
(function () {
  'use strict';

  const ui = window.AISTENOK_UI;
  if (!ui) return;

  const grid = document.getElementById('classesGrid');
  const countEl = document.getElementById('classesCount');
  const emptyEl = document.getElementById('classesEmpty');
  const ageBox = document.getElementById('ageFilters');
  const dirBox = document.getElementById('dirFilters');
  const searchEl = document.getElementById('classesSearch');
  const resetBtn = document.getElementById('classesReset');
  const emptyResetBtn = document.getElementById('classesEmptyReset');
  if (!grid) return;

  /* Возрастные группы для известных направлений. */
  const AGE_TAGS = {
    early: ['baby'],
    school: ['preschool'],
    speech: ['preschool', 'school'],
    psych: ['baby', 'preschool', 'school'],
    english: ['school'],
    mathread: ['preschool', 'school'],
    art: ['school'],
    health: ['baby'],
    russian: ['school']
  };

  /* Крупные направления для фильтра. */
  const DIR_TAGS = {
    early: 'development',
    speech: 'development',
    psych: 'development',
    school: 'school',
    mathread: 'school',
    english: 'school',
    russian: 'school',
    art: 'creative',
    health: 'health'
  };

  let data = window.AISTENOK;
  let age = 'all';
  let dir = 'all';
  let query = '';

  function ageTags(s) {
    if (AGE_TAGS[s.id]) return AGE_TAGS[s.id];
    const text = String(s.ages || '').toLowerCase().replace(/[–—−]/g, '-');
    const tags = [];
    if (/1[,.]5|от 0|0\+/.test(text)) tags.push('baby');
    if (/3|4|5|6|7|дошкол/.test(text)) tags.push('preschool');
    if (/школ|7\+|8|9|10|11|12/.test(text)) tags.push('school');
    return tags.length ? tags : ['baby', 'preschool', 'school'];
  }

  function matches(s) {
    if (age !== 'all' && ageTags(s).indexOf(age) === -1) return false;
    if (dir !== 'all' && DIR_TAGS[s.id] !== dir) return false;
    if (query) {
      const haystack = [s.title, s.summary, s.ages, s.format].join(' ').toLowerCase();
      if (haystack.indexOf(query) === -1) return false;
    }
    return true;
  }

  function plural(n, forms) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return forms[0];
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
    return forms[2];
  }

  function card(s) {
    const title = ui.escapeHtml(s.title);
    const price = s.priceMonth
      ? `${ui.escapeHtml(ui.formatPrice(s.priceMonth))} <span style="font-size:12px;color:var(--muted);font-weight:700">/ мес</span>`
      : 'По запросу';
    return `
      <article class="service-card c-${ui.escapeHtml(s.color)}">
        <div class="service-card__top">
          <span class="service-icon ic-${ui.escapeHtml(s.color)}" aria-hidden="true">${ui.serviceIcon(s.icon)}</span>
          <span class="service-card__age">${ui.escapeHtml(s.ages)}</span>
        </div>
        <h3>${title}</h3>
        <p>${ui.escapeHtml(s.summary)}</p>
        <div class="service-card__price">
          <strong>${price}</strong>
          <span>${s.priceSingle ? `${ui.escapeHtml(ui.formatPrice(s.priceSingle))} / занятие` : ''}</span>
        </div>
        <div class="service-card__meta">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <span>${ui.escapeHtml(s.format)}</span>
        </div>
        <a class="service-card__link" href="enroll.html?direction=${encodeURIComponent(s.id)}" aria-label="Записаться на направление «${title}»"></a>
      </article>
    `;
  }

  function syncChips(box, attr, value) {
    if (!box) return;
    box.querySelectorAll('.filter-chip').forEach((chip) => {
      chip.classList.toggle('is-active', chip.dataset[attr] === value);
    });
  }

  function render() {
    const services = (data && data.services) || [];
    const list = services.filter(matches);

    grid.innerHTML = list.map(card).join('');
    if (countEl) {
      countEl.textContent = `${list.length} ${plural(list.length, ['занятие', 'занятия', 'занятий'])}`;
    }
    if (emptyEl) emptyEl.classList.toggle('is-visible', list.length === 0);
    if (resetBtn) resetBtn.hidden = age === 'all' && dir === 'all' && !query;

    document.dispatchEvent(new CustomEvent('aistenok:rendered'));
  }

  function resetFilters() {
    age = 'all';
    dir = 'all';
    query = '';
    if (searchEl) searchEl.value = '';
    syncChips(ageBox, 'age', age);
    syncChips(dirBox, 'dir', dir);
    render();
  }

  if (ageBox) {
    ageBox.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-age]');
      if (!chip) return;
      age = chip.dataset.age;
      syncChips(ageBox, 'age', age);
      render();
    });
  }

  if (dirBox) {
    dirBox.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-dir]');
      if (!chip) return;
      dir = chip.dataset.dir;
      syncChips(dirBox, 'dir', dir);
      render();
    });
  }

  if (searchEl) {
    searchEl.addEventListener('input', () => {
      query = searchEl.value.trim().toLowerCase();
      render();
    });
  }

  if (resetBtn) resetBtn.addEventListener('click', resetFilters);
  if (emptyResetBtn) emptyResetBtn.addEventListener('click', resetFilters);

  function boot() {
    data = window.AISTENOK;
    render();
  }

  if (window.AISTENOK_READY && typeof window.AISTENOK_READY.then === 'function') {
    window.AISTENOK_READY.then(boot);
  } else {
    boot();
  }
})();
