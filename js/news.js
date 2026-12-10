/* Страница новостей: фильтры, «показать ещё» и модальное окно. */
(function () {
  'use strict';

  const allNews = (window.AISTENOK_NEWS || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const ui = window.AISTENOK_UI;
  if (!ui) return;

  const grid = document.getElementById('newsGrid');
  const countEl = document.getElementById('newsCount');
  const emptyEl = document.getElementById('newsEmpty');
  const loadMoreBtn = document.getElementById('loadMoreBtn');
  const filters = document.getElementById('newsFilters');
  const modal = document.getElementById('newsModal');
  const modalMedia = document.getElementById('modalMedia');
  const modalTag = document.getElementById('modalTag');
  const modalDate = document.getElementById('modalDate');
  const modalTitle = document.getElementById('modalTitle');
  const modalText = document.getElementById('modalText');
  const modalVk = document.getElementById('modalVk');
  const pageSize = (window.AISTENOK_CONFIG && window.AISTENOK_CONFIG.newsPageSize) || 9;

  let activeFilter = 'all';
  let visibleCount = pageSize;
  let lastFocus = null;

  const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function plural(n, forms) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return forms[0];
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
    return forms[2];
  }

  function filtered() {
    if (activeFilter === 'all') return allNews;
    return allNews.filter((item) => item.tag === activeFilter);
  }

  const PLACEHOLDER_ICONS = {
    'Мастер-классы': 'palette',
    'Набор': 'backpack',
    'Праздники': 'sparkles',
    'Занятия': 'book',
    'Розыгрыши': 'gift',
    'Жизнь центра': 'home'
  };

  function card(item) {
    const media = item.image
      ? `<img src="${item.image}" alt="${item.title}" loading="lazy">`
      : `<div class="news-card__media--empty" aria-hidden="true">${ui.serviceIcon(PLACEHOLDER_ICONS[item.tag] || 'news')}</div>`;
    return `
      <article class="news-card" data-id="${item.id}">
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
            <button class="link-arrow" type="button" data-open="${item.id}">Читать ${arrow}</button>
            <span class="news-card__source">VK</span>
          </div>
        </div>
      </article>
    `;
  }

  function render() {
    const list = filtered();
    const slice = list.slice(0, visibleCount);
    grid.innerHTML = slice.map(card).join('');

    countEl.textContent = `${list.length} ${plural(list.length, ['новость', 'новости', 'новостей'])}`;
    emptyEl.classList.toggle('is-visible', list.length === 0);
    loadMoreBtn.style.display = list.length > visibleCount ? '' : 'none';

    grid.querySelectorAll('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = allNews.find((n) => n.id === btn.dataset.open);
        if (item) openModal(item, btn);
      });
    });

    ui.markNewsMedia(grid);
  }

  function openModal(item, trigger) {
    lastFocus = trigger || document.activeElement;
    modalTag.textContent = item.tag;
    modalDate.textContent = ui.formatDate(item.date);
    modalTitle.textContent = item.title;
    modalText.textContent = item.text;
    modalVk.href = item.link || 'https://vk.com/club231002199';

    if (item.image) {
      modalMedia.style.display = '';
      modalMedia.innerHTML = `<img src="${item.image}" alt="${item.title}">`;
    } else {
      modalMedia.style.display = 'none';
      modalMedia.innerHTML = '';
    }
    modal.classList.toggle('has-media', !!item.image);

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    modal.querySelector('.modal__close').focus({ preventScroll: true });
  }

  function closeModal() {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus({ preventScroll: true });
  }

  filters.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-filter]');
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    visibleCount = pageSize;
    filters.querySelectorAll('.filter-chip').forEach((chip) => chip.classList.toggle('is-active', chip === btn));
    render();
  });

  loadMoreBtn.addEventListener('click', () => {
    visibleCount += pageSize;
    render();
  });

  modal.querySelectorAll('[data-close-modal]').forEach((el) => el.addEventListener('click', closeModal));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.classList.contains('is-open')) closeModal();
  });

  render();

  const postId = new URLSearchParams(location.search).get('post');
  if (postId) {
    const item = allNews.find((n) => n.id === postId);
    if (item) {
      /* Если новость скрыта фильтром — показываем все. */
      const index = filtered().findIndex((n) => n.id === postId);
      if (index === -1 || index >= visibleCount) {
        activeFilter = 'all';
        visibleCount = allNews.length;
        filters.querySelectorAll('.filter-chip').forEach((chip) => chip.classList.toggle('is-active', chip.dataset.filter === 'all'));
        render();
      }
      openModal(item);
    }
  }
})();
