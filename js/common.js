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

  /* ---------- Иконки: аккуратные линейные SVG вместо эмодзи ----------
     Один набор в едином стиле (тонкая линия, скруглённые концы). Каждая
     иконка задаётся коротким ключом; на сайте рисуется как SVG в цвете,
     который задаётся фоном плашки. */
  const ICON_PATHS = {
    shapes:    '<circle cx="8" cy="8" r="5"/><rect x="11" y="11" width="10" height="10" rx="2.4"/>',
    backpack:  '<path d="M6 9a6 6 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2Z"/><path d="M9 9V7.5a3 3 0 0 1 6 0V9"/><path d="M6 14h12"/><path d="M10 18h4"/>',
    volume:    '<path d="M11 5 6 9H3v6h3l5 4Z"/><path d="M15.5 8.7a5 5 0 0 1 0 6.6"/><path d="M18.6 5.6a9 9 0 0 1 0 12.8"/>',
    heart:     '<path d="M12 20s-8-4.9-8-10.3A4.4 4.4 0 0 1 12 6a4.4 4.4 0 0 1 8 3.7C20 15.1 12 20 12 20Z"/>',
    languages: '<path d="M2 5h12"/><path d="M8 3v2c0 4-2.5 7-6 8.5"/><path d="M4 9c1 2.5 3.5 4.5 6 5.5"/><path d="m13 21 4-11 4 11"/><path d="M14.5 17h7"/>',
    calc:      '<rect x="4.5" y="2.5" width="15" height="19" rx="3"/><rect x="7.5" y="5.5" width="9" height="3.5" rx="1.2"/><path d="M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17.5h.01M12 17.5h.01M16 17.5h.01"/>',
    palette:   '<path d="M12 3C6.9 3 3 6.9 3 12s3.9 9 9 9c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c2.8 0 5-2.2 5-4.8C21 6.7 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1" fill="currentColor" stroke="none"/><circle cx="10" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="7.5" r="1" fill="currentColor" stroke="none"/>',
    activity:  '<path d="M22 12h-4l-3 8-4-16-3 8H2"/>',
    book:      '<path d="M12 7v14"/><path d="M3 18a2 2 0 0 1 2-2h7v4H5a2 2 0 0 1-2-2Z"/><path d="M21 18a2 2 0 0 0-2-2h-7v4h7a2 2 0 0 0 2-2Z"/><path d="M3 6a2 2 0 0 1 2-2h7v12H5a2 2 0 0 1-2-2Z"/><path d="M21 6a2 2 0 0 0-2-2h-7v12h7a2 2 0 0 0 2-2Z"/>',
    sparkles:  '<path d="M12 3.5 13.6 9 19 10.5 13.6 12 12 17.5 10.4 12 5 10.5 10.4 9Z"/><path d="M18.5 3.5v3M20 5h-3M5.5 16.5v2.5M6.8 17.8H4.3"/>',
    gift:      '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M12 8.5V20"/><path d="M19 12.5V18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5.5"/><path d="M7.7 8.5a2.3 2.3 0 0 1 0-4.6C11 3.9 12 8.5 12 8.5s1-4.6 4.3-4.6a2.3 2.3 0 0 1 0 4.6"/>',
    home:      '<path d="M4 10.5 12 4l8 6.5"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    news:      '<path d="M4 21h15a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v13a2 2 0 0 1-2 2Z"/><path d="M4 21a2 2 0 0 1-2-2V9"/><path d="M10 7h7v4h-7Z"/><path d="M10 15h7M10 18h5"/>',
    search:    '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
    folder:    '<path d="M3 7.5a2 2 0 0 1 2-2h3.5l2 2H19a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    grad:      '<path d="M22 9.5 12 5 2 9.5l10 4.5 10-4.5Z"/><path d="M6 11.5V16c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8v-4.5"/>',
    smile:     '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2"/><path d="M9 9.5h.01M15 9.5h.01"/>',
    users:     '<circle cx="9" cy="8" r="3.4"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0"/><path d="M16 5.1a3.4 3.4 0 0 1 0 6.6"/><path d="M17.6 20a6.2 6.2 0 0 0-2.6-5"/>',
    pin:       '<path d="M20 10.5c0 5.5-8 11-8 11s-8-5.5-8-11a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10.5" r="2.8"/>',
    message:   '<path d="M7.7 19.5A8.5 8.5 0 1 0 4 16.4L2.5 21.5Z"/>'
  };
  const ICON_FALLBACK = 'sparkles';

  /* Список иконок для выбора в админке: [ключ, подпись]. */
  const ICON_LIST = [
    ['shapes', 'Фигуры — раннее развитие'],
    ['backpack', 'Рюкзак — к школе'],
    ['volume', 'Речь — логопед'],
    ['heart', 'Сердце — психолог'],
    ['languages', 'Языки — английский'],
    ['calc', 'Счёт — арифметика'],
    ['palette', 'Палитра — творчество'],
    ['activity', 'Пульс — ЛФК и массаж'],
    ['book', 'Книга — русский язык'],
    ['grad', 'Обучение — шапочка'],
    ['smile', 'Ребёнок'],
    ['users', 'Группа — люди'],
    ['sparkles', 'Искры'],
    ['gift', 'Подарок'],
    ['home', 'Дом — жизнь центра'],
    ['news', 'Новости — газета'],
    ['search', 'Поиск'],
    ['folder', 'Папка — список'],
    ['pin', 'Адрес — метка'],
    ['message', 'Сообщение — чат']
  ];

  /* Старые эмодзи → новая иконка: данные из базы работают без правок. */
  const EMOJI_TO_ICON = {
    '🧸': 'shapes', '🎒': 'backpack', '🗣': 'volume', '🧠': 'heart',
    '🇬🇧': 'languages', '🔢': 'calc', '🎨': 'palette', '🤸': 'activity',
    '📚': 'book', '🎉': 'sparkles', '🎁': 'gift', '🏡': 'home',
    '📰': 'news', '🔎': 'search', '🗂': 'folder', '👩‍🏫': 'grad',
    '👶': 'smile', '💬': 'message', '📍': 'pin', '✨': 'sparkles'
  };

  /* Ключ иконки, если значение распознано, иначе — как есть (ничего не теряем). */
  function toIconKey(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw || ICON_PATHS[raw]) return raw;
    if (EMOJI_TO_ICON[raw]) return EMOJI_TO_ICON[raw];
    const bare = raw.replace(/[\uFE0F\u200D]/g, '');
    if (EMOJI_TO_ICON[bare]) return EMOJI_TO_ICON[bare];
    const first = Array.from(raw)[0];
    if (first && EMOJI_TO_ICON[first]) return EMOJI_TO_ICON[first];
    return raw;
  }

  /* Имя иконки для отрисовки (всегда из набора). */
  function iconName(value) {
    const key = toIconKey(value);
    return ICON_PATHS[key] ? key : ICON_FALLBACK;
  }

  function iconSvg(name) {
    const path = ICON_PATHS[iconName(name)];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
      + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }

  /* Готовая иконка направления: принимает эмодзи, ключ или пусто. */
  function serviceIcon(value) { return iconSvg(value); }

  /* Вертикальным картинкам новостей даём более высокую рамку (3:4 вместо 16:10). */
  function markNewsMedia(root) {
    const scope = root || document;
    scope.querySelectorAll('.news-card__media img').forEach((img) => {
      const media = img.closest('.news-card__media');
      if (!media) return;
      const apply = () => {
        if (!img.naturalWidth || !img.naturalHeight) return;
        media.classList.toggle('is-portrait', img.naturalHeight > img.naturalWidth * 1.02);
      };
      if (img.complete && img.naturalWidth) apply();
      else img.addEventListener('load', apply, { once: true });
    });
  }

  /* Педагог-основатель: показываем первым и крупнее остальных. */
  function leadTeacherId() {
    const cfg = window.AISTENOK_CONFIG || {};
    return (cfg.leadTeacher && cfg.leadTeacher.id) || '';
  }

  function leadTeacherBadge() {
    const cfg = window.AISTENOK_CONFIG || {};
    return (cfg.leadTeacher && cfg.leadTeacher.badge) || 'Основатель и руководитель центра';
  }

  /* Ставим педагога-основателя в начало списка, остальных не двигаем. */
  function sortTeachers(list) {
    const arr = (list || []).slice();
    const id = leadTeacherId();
    const i = id ? arr.findIndex((t) => t.id === id) : -1;
    if (i > 0) arr.unshift(arr.splice(i, 1)[0]);
    return arr;
  }

  /* Фамилия и имя — обычным шрифтом, отчество — мелким (имя занимает 1–2 строки). */
  function teacherNameHtml(name) {
    const parts = String(name || '').trim().split(/\s+/);
    if (parts.length <= 2) return escapeHtml(name);
    return escapeHtml(parts.slice(0, 2).join(' ')) +
      ' <span class="teacher-name__patr">' + escapeHtml(parts.slice(2).join(' ')) + '</span>';
  }

  /* Цветной тег специализации (по цвету педагога). */
  function roleClass(color) {
    return 'teacher-role role--' + (color || 'purple');
  }

  /* Фото педагога: на телефоне может использоваться отдельный кадр (photoMobile). */
  function teacherPhotoHtml(t) {
    const mob = t.photoMobile
      ? `<source media="(max-width: 720px)" srcset="${escapeHtml(t.photoMobile)}">`
      : '';
    return `<picture>${mob}<img src="${escapeHtml(t.photo)}" alt="${escapeHtml(t.name)}" loading="lazy"></picture>`;
  }

  /* Универсальная карточка педагога (главная и страница записи). */
  function teacherCard(t) {
    const short = firstSentence(t.about);
    const rest = String(t.about || '').slice(short.length);
    const price = formatPrice(t.priceMonth) || 'По запросу';
    const priceNote = t.priceNote || (t.priceMonth ? '/ месяц' : '');
    const lead = t.id === leadTeacherId();
    return `
      <article class="teacher-card${lead ? ' teacher-card--lead' : ''} reveal">
        <div class="teacher-card__photo">
          ${teacherPhotoHtml(t)}
        </div>
        <div class="teacher-card__body">
          ${lead ? `<span class="teacher-card__eyebrow">${escapeHtml(leadTeacherBadge())}</span>` : ''}
          <h3 class="teacher-name">${teacherNameHtml(t.name)}</h3>
          <div class="${roleClass(t.color)}">${escapeHtml(t.role)}</div>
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

    modal.querySelector('.modal__media').innerHTML = teacherPhotoHtml(t);
    field('role').className = roleClass(t.color);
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
    serviceIcon,
    markNewsMedia,
    iconSvg,
    iconName,
    toIconKey,
    ICON_LIST,
    teacherCard,
    leadTeacherId,
    sortTeachers,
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

  /* Карта в подвале: виджет грузится, только когда блок показался на экране.
     Так карта гарантированно отрисовывается (виджет капризен к загрузке вне экрана). */
  function initFooterMaps() {
    const maps = Array.prototype.slice.call(document.querySelectorAll('iframe[data-src]'));
    if (!maps.length) return;

    const load = (frame) => {
      if (frame.dataset.src && !frame.getAttribute('src')) {
        frame.setAttribute('src', frame.dataset.src);
      }
    };

    if (!('IntersectionObserver' in window)) {
      maps.forEach(load);
      return;
    }

    /* Виджет Яндекс.Карт не отрисовывается, если грузится вне экрана,
       поэтому подключаем его, когда карта уже видна (минимум наполовину). */
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          load(entry.target);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: [0.5] });

    maps.forEach((frame) => io.observe(frame));
  }

  document.addEventListener('DOMContentLoaded', () => {
    initHeader();
    initReveal();
    initFooterMaps();
  });

  /* Когда страница перерисует карточки после загрузки данных из базы —
     снова включаем анимацию появления. */
  document.addEventListener('aistenok:rendered', initReveal);
})();
