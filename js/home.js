/* Главная страница: направления, педагоги, цены и превью новостей. */
(function () {
  'use strict';

  let data = window.AISTENOK;
  const news = (window.AISTENOK_NEWS || []).slice();
  const ui = window.AISTENOK_UI;
  if (!ui) return;

  const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const check = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m20 6-11 11-5-5"/></svg>';

  /* На главной показываем только несколько направлений — остальные на странице «Занятия». */
  const FEATURED_SERVICE_IDS = ['early', 'school', 'speech', 'psych', 'english', 'art'];

  function featuredServices() {
    const byId = new Map((data.services || []).map((s) => [s.id, s]));
    const picked = FEATURED_SERVICE_IDS.map((id) => byId.get(id)).filter(Boolean);
    return picked.length >= 4 ? picked : (data.services || []).slice(0, 6);
  }

  function renderServices() {
    const grid = document.getElementById('servicesGrid');
    if (!grid) return;
    grid.innerHTML = featuredServices().map((s) => `
      <article class="service-card c-${s.color} reveal">
        <div class="service-card__top">
          <span class="service-icon ic-${ui.escapeHtml(s.color)}" aria-hidden="true">${ui.serviceIcon(s.icon)}</span>
          <span class="service-card__age">${s.ages}</span>
        </div>
        <h3>${s.title}</h3>
        <p>${s.summary}</p>
        <div class="service-card__price">
          <strong>${s.priceMonth ? `${ui.formatPrice(s.priceMonth)} <span style="font-size:12px;color:var(--muted);font-weight:700">/ мес</span>` : 'По запросу'}</strong>
          <span>${s.priceSingle ? `${ui.formatPrice(s.priceSingle)} / занятие` : ''}</span>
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
    grid.innerHTML = ui.sortTeachers(data.teachers).map((t) => ui.teacherCard(t)).join('');
  }

  function renderPrices() {
    const tbody = document.getElementById('priceTable');
    if (!tbody) return;
    tbody.innerHTML = data.services.map((s) => `
      <tr>
        <td>${s.title}<br><span class="muted">${s.ages}</span></td>
        <td><span class="muted">${s.format}</span></td>
        <td>${s.priceMonth ? `<strong>${ui.formatPrice(s.priceMonth)}</strong>` : '<span class="muted">по запросу</span>'}</td>
        <td>${s.priceSingle ? `<strong>${ui.formatPrice(s.priceSingle)}</strong>` : '<span class="muted">—</span>'}</td>
      </tr>
    `).join('');
  }

  const NEWS_PLACEHOLDER_ICONS = {
    'Мастер-классы': 'palette',
    'Набор': 'backpack',
    'Праздники': 'sparkles',
    'Занятия': 'book',
    'Розыгрыши': 'gift',
    'Жизнь центра': 'home'
  };

  function newsCard(item) {
    const media = item.image
      ? `<img src="${item.image}" alt="${item.title}" loading="lazy">`
      : `<div class="news-card__media--empty" aria-hidden="true">${ui.serviceIcon(NEWS_PLACEHOLDER_ICONS[item.tag] || 'news')}</div>`;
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
    ui.markNewsMedia(grid);
  }

  /* Карусель фото интерьера: нативный свайп (scroll-snap) + стрелки и точки. */
  function initCarousel() {
    const root = document.querySelector('[data-carousel]');
    if (!root) return;
    const viewport = root.querySelector('[data-carousel-viewport]');
    const slides = Array.from(root.querySelectorAll('.iz-slide'));
    const prev = root.querySelector('[data-carousel-prev]');
    const next = root.querySelector('[data-carousel-next]');
    const dotsBox = root.querySelector('[data-carousel-dots]');

    if (!viewport || slides.length < 2) {
      if (prev) prev.hidden = true;
      if (next) next.hidden = true;
      if (dotsBox) dotsBox.hidden = true;
      return;
    }

    const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    let index = 0;

    const dots = slides.map((_, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'iz-carousel__dot';
      dot.setAttribute('aria-label', `Фото ${i + 1} из ${slides.length}`);
      dot.addEventListener('click', () => goTo(i));
      if (dotsBox) dotsBox.appendChild(dot);
      return dot;
    });

    function current() {
      const w = viewport.clientWidth || 1;
      return Math.round(viewport.scrollLeft / w);
    }

    function goTo(target) {
      const n = slides.length;
      const i = ((target % n) + n) % n;
      viewport.scrollTo({ left: i * viewport.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
    }

    function sync() {
      index = current();
      dots.forEach((dot, k) => dot.classList.toggle('is-active', k === index));
    }

    /* После изменения ширины возвращаемся к тому же фото. */
    function onResize() {
      viewport.scrollTo({ left: index * viewport.clientWidth, behavior: 'auto' });
      sync();
    }

    if (prev) prev.addEventListener('click', () => goTo(current() - 1));
    if (next) next.addEventListener('click', () => goTo(current() + 1));
    viewport.addEventListener('scroll', () => window.requestAnimationFrame(sync), { passive: true });
    window.addEventListener('resize', onResize);
    sync();
  }

  function boot() {
    data = window.AISTENOK;
    if (!data) return;
    renderServices();
    renderTeachers();
    renderPrices();
    renderNews();
    /* Сообщаем общим модулям, что элементы перерисованы. */
    document.dispatchEvent(new CustomEvent('aistenok:rendered'));
  }

  initCarousel();

  if (window.AISTENOK_READY && typeof window.AISTENOK_READY.then === 'function') {
    window.AISTENOK_READY.then(boot);
  } else {
    boot();
  }
})();
