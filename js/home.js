/* Главная страница: направления, педагоги, цены и превью новостей. */
(function () {
  'use strict';

  const data = window.AISTENOK;
  const news = (window.AISTENOK_NEWS || []).slice();
  const ui = window.AISTENOK_UI;
  if (!data || !ui) return;

  const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const check = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m20 6-11 11-5-5"/></svg>';

  function renderServices() {
    const grid = document.getElementById('servicesGrid');
    if (!grid) return;
    grid.innerHTML = data.services.map((s) => `
      <article class="service-card c-${s.color} reveal">
        <div class="service-card__top">
          <span class="service-icon" aria-hidden="true">${s.icon}</span>
          <span class="service-card__age">${s.ages}</span>
        </div>
        <h3>${s.title}</h3>
        <p>${s.summary}</p>
        <div class="service-card__price">
          <strong>${s.priceMonth ? `${s.priceMonth} <span style="font-size:12px;color:var(--muted);font-weight:700">/ мес</span>` : 'По запросу'}</strong>
          <span>${s.priceSingle ? `${s.priceSingle} / занятие` : ''}</span>
        </div>
        <div class="service-card__meta">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <span>${s.format}</span>
        </div>
        <a class="service-card__link" href="enroll.html?direction=${encodeURIComponent(s.id)}" aria-label="Записаться на направление «${s.title}»"></a>
      </article>
    `).join('');
  }

  function renderTeachers() {
    const grid = document.getElementById('teachersGrid');
    if (!grid) return;
    grid.innerHTML = data.teachers.map((t) => `
      <article class="teacher-card reveal">
        <div class="teacher-card__photo">
          <img src="${t.photo}" alt="${t.name}" loading="lazy">
          <span class="teacher-card__badge">${t.role}</span>
        </div>
        <div class="teacher-card__body">
          <h3>${t.name}</h3>
          <div class="teacher-role">${t.role}</div>
          <p class="teacher-about">${t.about}</p>
          <ul class="teacher-helps">
            ${t.helps.map((h) => `<li>${h}</li>`).join('')}
          </ul>
          <div class="teacher-footer">
            <div class="teacher-price">
              <strong>${t.priceMonth || 'По запросу'}</strong>
              <span>${t.priceNote || (t.priceMonth ? '/ месяц' : '')}</span>
            </div>
            <a class="btn btn--sm btn--ghost" href="enroll.html?teacher=${encodeURIComponent(t.id)}">Записаться</a>
          </div>
        </div>
      </article>
    `).join('');
  }

  function renderPrices() {
    const tbody = document.getElementById('priceTable');
    if (!tbody) return;
    tbody.innerHTML = data.services.map((s) => `
      <tr>
        <td>${s.title}<br><span class="muted">${s.ages}</span></td>
        <td><span class="muted">${s.format}</span></td>
        <td>${s.priceMonth ? `<strong>${s.priceMonth}</strong>` : '<span class="muted">по запросу</span>'}</td>
        <td>${s.priceSingle ? `<strong>${s.priceSingle}</strong>` : '<span class="muted">—</span>'}</td>
      </tr>
    `).join('');
  }

  const NEWS_PLACEHOLDER_ICONS = {
    'Мастер-классы': '🎨',
    'Набор': '🎒',
    'Праздники': '🎉',
    'Занятия': '📚',
    'Розыгрыши': '🎁',
    'Жизнь центра': '🏡'
  };

  function newsCard(item) {
    const media = item.image
      ? `<img src="${item.image}" alt="${item.title}" loading="lazy">`
      : `<div class="news-card__media--empty" aria-hidden="true">${NEWS_PLACEHOLDER_ICONS[item.tag] || '📰'}</div>`;
    return `
      <article class="news-card reveal">
        <div class="news-card__media">
          ${media}
          <span class="news-tag">${item.tag}</span>
        </div>
        <div class="news-card__body">
          <div class="news-date">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></svg>
            ${ui.formatDate(item.date)}
          </div>
          <h3>${item.title}</h3>
          <p>${item.excerpt}</p>
          <div class="news-card__footer">
            <a class="link-arrow" href="news.html?post=${encodeURIComponent(item.id)}">Читать ${arrow}</a>
            <span class="news-card__source">VK</span>
          </div>
        </div>
      </article>
    `;
  }

  function renderNews() {
    const grid = document.getElementById('newsPreview');
    if (!grid) return;
    grid.innerHTML = news.slice(0, 3).map(newsCard).join('');
  }

  renderServices();
  renderTeachers();
  renderPrices();
  renderNews();

  /* Повторно наблюдаем за новыми элементами после рендера. */
  document.dispatchEvent(new CustomEvent('aistenok:rendered'));
})();
