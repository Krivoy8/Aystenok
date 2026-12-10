/* Общие функции: меню, анимации, уведомления и отправка заявок в Telegram. */
(function () {
  'use strict';

  const MONTHS = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
  ];
  const MONTHS_SHORT = [
    'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
    'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'
  ];

  function pad(n) { return String(n).padStart(2, '0'); }

  function parseDate(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function formatDate(value) {
    const d = parseDate(value);
    if (!d) return '';
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatDateShort(value) {
    const d = parseDate(value);
    if (!d) return '';
    return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatDateTime(value) {
    const d = parseDate(value);
    if (!d) return '';
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatPhone(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) {
      return `+7 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`;
    }
    return value;
  }

  let toastTimer = null;
  function toast(message, type) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = 'toast' + (type ? ` toast--${type}` : '');
    requestAnimationFrame(() => el.classList.add('is-visible'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 4200);
  }

  /* Экранирование под HTML-разметку Telegram. */
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /* Локальный номер заявки — нужен только для удобства, в базе не хранится. */
  function makeReference() {
    const d = new Date();
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `A-${stamp}-${suffix}`;
  }

  /* Отправка сообщения напрямую в Telegram Bot API (без своего сервера). */
  async function sendToTelegram(text) {
    const cfg = (window.AISTENOK_CONFIG && window.AISTENOK_CONFIG.telegram) || {};
    if (!cfg.botToken || !cfg.chatId) {
      throw new Error('Отправка не настроена: укажите данные бота в js/config.js.');
    }

    const url = `https://api.telegram.org/bot${cfg.botToken}/sendMessage`;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), cfg.timeoutMs || 15000) : null;

    try {
      // URLSearchParams даёт «простой» запрос без CORS-префлайта.
      const res = await fetch(url, {
        method: 'POST',
        body: new URLSearchParams({
          chat_id: cfg.chatId,
          parse_mode: 'HTML',
          disable_web_page_preview: 'true',
          text: text
        }),
        signal: controller ? controller.signal : undefined
      });

      let data = null;
      try { data = await res.json(); } catch (e) { data = null; }

      if (!res.ok || !data || data.ok !== true) {
        const desc = data && data.description ? data.description : `Ошибка ${res.status}`;
        throw new Error(desc);
      }
      return data.result;
    } catch (error) {
      if (error && error.name === 'AbortError') {
        throw new Error('Telegram не отвечает. Попробуйте ещё раз или позвоните нам.');
      }
      if (error instanceof TypeError) {
        throw new Error('Не удалось связаться с Telegram. Проверьте интернет или позвоните нам.');
      }
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /* ---------- Отправка заявок на почту (без своего сервера) ---------- */

  function emailConfig() {
    return (window.AISTENOK_CONFIG && window.AISTENOK_CONFIG.email) || {};
  }

  /* Web3Forms: POST на api.web3forms.com. Письмо приходит на почту,
     привязанную к ключу. Работает из РФ и с любого устройства. */
  async function sendToWeb3Forms(subject, text, fields) {
    const cfg = emailConfig();
    const key = cfg.web3formsAccessKey;
    if (!key) throw new Error('Приём заявок на почту ещё не настроен.');

    const payload = Object.assign({
      access_key: key,
      subject: subject || 'Новая заявка с сайта «АИСТЁНОК»',
      from_name: 'Сайт «АИСТЁНОК»',
      message: text
    }, fields || {});

    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    });

    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok || !data || data.success !== true) {
      throw new Error((data && data.message) || `Ошибка ${res.status}`);
    }
    return data;
  }

  /* EmailJS: REST-отправка по шаблону из личного кабинета. */
  async function sendToEmailJS(text, fields) {
    const cfg = emailConfig();
    const e = cfg.emailjs || {};
    if (!e.serviceId || !e.templateId || !e.publicKey) {
      throw new Error('Приём заявок на почту ещё не настроен.');
    }

    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: e.serviceId,
        template_id: e.templateId,
        user_id: e.publicKey,
        template_params: Object.assign({ message: text }, fields || {})
      })
    });

    if (!res.ok) {
      let msg = `Ошибка ${res.status}`;
      try { const t = await res.text(); if (t) msg = t; } catch (err) { /* ignore */ }
      throw new Error(msg);
    }
    return true;
  }

  /* Единая отправка: почта, если настроена, иначе Telegram (резерв). */
  async function sendRequest(options) {
    const cfg = emailConfig();
    const js = cfg.emailjs || {};
    const emailReady = (cfg.provider === 'emailjs')
      ? Boolean(js.serviceId && js.templateId && js.publicKey)
      : Boolean(cfg.web3formsAccessKey);

    if (emailReady) {
      return (cfg.provider === 'emailjs')
        ? sendToEmailJS(options.text, options.fields)
        : sendToWeb3Forms(options.subject, options.text, options.fields);
    }

    // Запасной вариант — Telegram (работает только вне РФ).
    return sendToTelegram(options.html || options.text);
  }

  /* Единый вид цены: «3 500 ₽», «от 3 500 ₽», «500 ₽ / час». */
  function formatPrice(value) {
    if (value == null) return '';
    const raw = String(value).trim();
    if (!raw || !/\d/.test(raw)) return raw; // «По запросу» и тексты без цифр не трогаем

    const match = raw.match(/^([^\d]*)(\d[\d\s\u00a0.,]*)([\s\S]*)$/);
    if (!match) return raw;

    const prefix = match[1].trim();                       // «от», «до»
    const digits = match[2].replace(/\D/g, '');           // 3000 -> «3000»
    let tail = match[3].trim();                           // «₽», «руб.», «/ час»
    if (!digits) return raw;

    const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    /* Убираем уже написанную валюту — знак ₽ добавим сами. */
    tail = tail.replace(/^(₽|руб\.?|р\.?)\s*/i, '')
               .replace(/\s*(₽|руб\.?|р\.?)\s*$/i, '')
               .trim();

    let out = (prefix ? prefix + ' ' : '') + grouped + ' ₽';
    if (tail) {
      const slash = tail.match(/^[/|]\s*(.+)$/);
      out += slash ? ' / ' + slash[1].trim() : ' ' + tail;
    }
    return out;
  }

  /* Первое предложение описания — для компактных карточек на телефоне. */
  function firstSentence(value) {
    const text = String(value == null ? '' : value).trim();
    const match = text.match(/^[\s\S]*?[.!?](?=\s|$)/);
    return match ? match[0].trim() : text;
  }

  /* Универсальная карточка педагога (главная и страница записи). */
  function teacherCard(t) {
    const short = firstSentence(t.about);
    const rest = String(t.about || '').slice(short.length);
    const price = formatPrice(t.priceMonth) || 'По запросу';
    const priceNote = t.priceNote || (t.priceMonth ? '/ месяц' : '');
    return `
      <article class="teacher-card reveal">
        <div class="teacher-card__photo">
          <img src="${t.photo}" alt="${escapeHtml(t.name)}" loading="lazy">
          <span class="teacher-card__badge">${escapeHtml(t.role)}</span>
        </div>
        <div class="teacher-card__body">
          <h3>${escapeHtml(t.name)}</h3>
          <div class="teacher-role">${escapeHtml(t.role)}</div>
          <p class="teacher-about">${escapeHtml(short)}<span class="teacher-about__rest">${escapeHtml(rest)}</span></p>
          <ul class="teacher-helps">
            ${t.helps.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
          </ul>
          <div class="teacher-footer">
            <div class="teacher-price">
              <strong>${escapeHtml(price)}</strong>
              <span>${escapeHtml(priceNote)}</span>
            </div>
            <a class="btn btn--sm btn--ghost" href="enroll.html?teacher=${encodeURIComponent(t.id)}">Записаться</a>
          </div>
          <button class="btn btn--sm teacher-more" type="button" data-teacher-more="${escapeHtml(t.id)}">Подробнее</button>
        </div>
      </article>`;
  }

  function teacherById(id) {
    const list = (window.AISTENOK && window.AISTENOK.teachers) || [];
    return list.find((t) => t.id === id);
  }

  /* Модальное окно педагога: полное описание, цена и запись. */
  function ensureTeacherModal() {
    let modal = document.getElementById('teacherModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'modal teacher-modal';
    modal.id = 'teacherModal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
      <div class="modal__overlay" data-close-modal></div>
      <div class="modal__dialog" role="dialog" aria-modal="true" aria-labelledby="teacherModalTitle">
        <button class="modal__close" type="button" data-close-modal aria-label="Закрыть">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
        <div class="modal__media"><img alt=""></div>
        <div class="modal__body">
          <div class="teacher-role" data-field="role"></div>
          <h2 id="teacherModalTitle" data-field="name"></h2>
          <p class="modal__text" data-field="about"></p>
          <ul class="teacher-helps" data-field="helps"></ul>
          <div class="teacher-price" data-field="price"></div>
          <div class="modal__actions">
            <a class="btn" data-field="enroll" href="enroll.html">Записаться</a>
            <button class="btn btn--ghost" type="button" data-close-modal>Закрыть</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', closeTeacherModal);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && modal.classList.contains('is-open')) closeTeacherModal();
    });
    return modal;
  }

  function openTeacherModal(id) {
    const t = teacherById(id);
    if (!t) return;
    const modal = ensureTeacherModal();
    const field = (name) => modal.querySelector(`[data-field="${name}"]`);

    modal.querySelector('.modal__media img').src = t.photo;
    modal.querySelector('.modal__media img').alt = t.name;
    field('role').textContent = t.role;
    field('name').textContent = t.name;
    field('about').textContent = t.about;
    field('helps').innerHTML = (t.helps || []).map((h) => `<li>${escapeHtml(h)}</li>`).join('');
    const price = formatPrice(t.priceMonth) || 'По запросу';
    const priceNote = t.priceNote || (t.priceMonth ? '/ месяц' : '');
    field('price').innerHTML = `<strong>${escapeHtml(price)}</strong><span>${escapeHtml(priceNote)}</span>`;
    field('enroll').href = `enroll.html?teacher=${encodeURIComponent(t.id)}`;

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    const close = modal.querySelector('.modal__close');
    if (close) close.focus({ preventScroll: true });
  }

  function closeTeacherModal() {
    const modal = document.getElementById('teacherModal');
    if (!modal || !modal.classList.contains('is-open')) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
  }

  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-teacher-more]');
    if (btn) {
      event.preventDefault();
      openTeacherModal(btn.getAttribute('data-teacher-more'));
    }
  });

  function initHeader() {
    const header = document.querySelector('.site-header');
    if (header) {
      const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });

      const toggle = header.querySelector('.nav-toggle');
      if (toggle) {
        toggle.addEventListener('click', () => {
          const open = header.classList.toggle('nav-open');
          toggle.setAttribute('aria-expanded', String(open));
        });
        header.querySelectorAll('.nav a').forEach((link) => {
          link.addEventListener('click', () => {
            header.classList.remove('nav-open');
            toggle.setAttribute('aria-expanded', 'false');
          });
        });
      }
    }

    const page = document.body.dataset.page;
    if (page) {
      document.querySelectorAll('.nav a[data-nav]').forEach((link) => {
        if (link.dataset.nav === page) link.classList.add('is-active');
      });
    }

    document.querySelectorAll('[data-phone]').forEach((el) => {
      el.setAttribute('href', `tel:${(window.AISTENOK_CONFIG && window.AISTENOK_CONFIG.phoneHref) || '+79511841792'}`);
    });

    document.querySelectorAll('[data-year]').forEach((el) => {
      el.textContent = String(new Date().getFullYear());
    });
  }

  function initReveal() {
    const items = Array.from(document.querySelectorAll('.reveal'));
    if (!items.length) return;
    if (!('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach((el) => observer.observe(el));
  }

  window.AISTENOK_UI = {
    formatDate,
    formatDateShort,
    formatDateTime,
    formatPhone,
    toast,
    escapeHtml,
    makeReference,
    sendToTelegram,
    sendToWeb3Forms,
    sendToEmailJS,
    sendRequest,
    firstSentence,
    formatPrice,
    teacherCard,
    openTeacherModal,
    closeTeacherModal,
    initReveal
  };

  /* ---------- Вход в админку по паролю (ссылка «Для админа» в подвале) ---------- */
  const ADMIN_SECRET_KEY = 'aistenok_admin_secret';

  async function verifyAdminSecret(secret) {
    const cfg = (window.AISTENOK_CONFIG && window.AISTENOK_CONFIG.storage) || {};
    const base = String(cfg.supabaseUrl || '').replace(/\/+$/, '');
    const key = cfg.supabaseKey || '';
    if (!base || !key) return false;
    const res = await fetch(base + '/rest/v1/rpc/admin_check_secret', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_secret: secret })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return (await res.json()) === true;
  }

  function ensureAdminLogin() {
    let modal = document.getElementById('adminLogin');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'admin-login';
    modal.id = 'adminLogin';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
      <div class="admin-login__overlay" data-admin-close></div>
      <div class="admin-login__dialog" role="dialog" aria-modal="true" aria-labelledby="adminLoginTitle">
        <h3 id="adminLoginTitle">Вход для администратора</h3>
        <p class="admin-login__lead">Введите пароль, чтобы открыть панель редактирования сайта.</p>
        <input class="admin-login__input" id="adminLoginInput" type="password" placeholder="Пароль" autocomplete="current-password">
        <div class="admin-login__error" id="adminLoginError" hidden></div>
        <div class="admin-login__actions">
          <button class="btn btn--ghost btn--sm" type="button" data-admin-close>Отмена</button>
          <button class="btn btn--sm" type="button" id="adminLoginSubmit">Войти</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelectorAll('[data-admin-close]').forEach((el) => el.addEventListener('click', closeAdminLogin));
    modal.querySelector('#adminLoginSubmit').addEventListener('click', submitAdminLogin);
    modal.querySelector('#adminLoginInput').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); submitAdminLogin(); }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && modal.classList.contains('is-open')) closeAdminLogin();
    });
    return modal;
  }

  function openAdminLogin() {
    const modal = ensureAdminLogin();
    const input = modal.querySelector('#adminLoginInput');
    const err = modal.querySelector('#adminLoginError');
    err.hidden = true;
    err.textContent = '';
    input.value = '';
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    setTimeout(() => input.focus(), 30);
  }

  function closeAdminLogin() {
    const modal = document.getElementById('adminLogin');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
  }

  let adminChecking = false;
  async function submitAdminLogin() {
    if (adminChecking) return;
    const modal = document.getElementById('adminLogin');
    if (!modal) return;
    const input = modal.querySelector('#adminLoginInput');
    const err = modal.querySelector('#adminLoginError');
    const secret = input.value.trim();
    if (!secret) { err.textContent = 'Введите пароль'; err.hidden = false; return; }
    adminChecking = true;
    err.hidden = true;
    try {
      const ok = await verifyAdminSecret(secret);
      if (ok) {
        localStorage.setItem(ADMIN_SECRET_KEY, secret);
        location.href = 'admin.html';
      } else {
        err.textContent = 'Неверный пароль';
        err.hidden = false;
        input.select();
      }
    } catch (error) {
      err.textContent = 'Не удалось проверить пароль. Попробуйте ещё раз.';
      err.hidden = false;
    } finally {
      adminChecking = false;
    }
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-admin-link]');
    if (link) {
      event.preventDefault();
      openAdminLogin();
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    initHeader();
    initReveal();
  });

  /* Когда страница перерисует карточки после загрузки данных из базы —
     снова включаем анимацию появления. */
  document.addEventListener('aistenok:rendered', initReveal);
})();
