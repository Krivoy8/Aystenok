/* Админ-панель «АИСТЁНОК».
   Читает и сохраняет направления и педагогов в общей базе Supabase, поэтому
   изменения сразу видят все посетители сайта. Фото педагогов загружаются в
   хранилище Supabase и обрезаются прямо в браузере.
   Пароль администратора хранится только в localStorage этого браузера. */
(function () {
  'use strict';

  const COLORS = ['pink', 'yellow', 'purple', 'teal', 'blue', 'orange'];
  const COLOR_LABELS = {
    pink: 'Розовый',
    yellow: 'Жёлтый',
    purple: 'Фиолетовый',
    teal: 'Бирюзовый',
    blue: 'Синий',
    orange: 'Оранжевый'
  };
  const cfg = (window.AISTENOK_CONFIG && window.AISTENOK_CONFIG.storage) || {};
  const base = String(cfg.supabaseUrl || '').replace(/\/+$/, '');
  const key = cfg.supabaseKey || '';
  const BUCKET = 'pedagog';
  const SECRET_KEY = 'aistenok_admin_secret';

  const ui = window.AISTENOK_UI || {};
  const toast = ui.toast || function (m) { if (m) window.alert(m); };
  const esc = ui.escapeHtml || function (s) { return String(s == null ? '' : s); };
  const formatPrice = ui.formatPrice || function (v) { return v == null ? '' : String(v); };
  const serviceIcon = ui.serviceIcon || function () { return ''; };
  const iconName = ui.iconName || function (v) { return v; };
  const toIconKey = ui.toIconKey || function (v) { return v; };
  const ICON_LIST = ui.ICON_LIST || [];

  /* Выпадающий список иконок: подписи понятные, значение — короткий ключ. */
  function iconOptions(value) {
    const current = iconName(value);
    return ICON_LIST.map(function (item) {
      return '<option value="' + item[0] + '"' + (item[0] === current ? ' selected' : '') + '>' + esc(item[1]) + '</option>';
    }).join('');
  }

  const state = { data: null, secret: localStorage.getItem(SECRET_KEY) || '' };

  const $ = (sel, root) => (root || document).querySelector(sel);

  function apiHeaders(extra) {
    return Object.assign({ apikey: key, Authorization: 'Bearer ' + key }, extra || {});
  }

  function isComplete(d) {
    return !!d && Array.isArray(d.services) && Array.isArray(d.teachers);
  }

  /* ---------- Загрузка и сохранение ---------- */
  async function loadData() {
    const res = await fetch(base + '/rest/v1/site_data?id=eq.1&select=data', {
      headers: apiHeaders(),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status + ((res.status === 401 || res.status === 403) ? ' — проверьте ключ доступа' : ''));
    const rows = await res.json();
    const remote = rows && rows[0] && rows[0].data;
    if (isComplete(remote) && (remote.services.length || remote.teachers.length)) {
      state.data = remote;
    } else if (window.AISTENOK && isComplete(window.AISTENOK)) {
      // База ещё пустая — берём встроенные данные как основу для первой публикации.
      state.data = JSON.parse(JSON.stringify(window.AISTENOK));
    } else {
      throw new Error('Не удалось получить данные сайта');
    }
    /* Старые эмодзи в базе заменяем на ключи иконок — так они станут линейными значками. */
    if (Array.isArray(state.data.services)) {
      state.data.services.forEach(function (s) { s.icon = toIconKey(s.icon); });
    }
  }

  function syncRelations() {
    const d = state.data;
    d.services.forEach((s) => {
      s.teacherIds = d.teachers
        .filter((t) => Array.isArray(t.services) && t.services.indexOf(s.id) !== -1)
        .map((t) => t.id);
    });
  }

  /* Единый вид цен в базе: «3 000 ₽» вместо «3000». */
  function normalizePrices() {
    ['priceMonth', 'priceSingle'].forEach((field) => {
      state.data.services.forEach((s) => {
        if (s[field] != null && String(s[field]).trim() !== '') s[field] = formatPrice(s[field]);
      });
      state.data.teachers.forEach((t) => {
        if (t[field] != null && String(t[field]).trim() !== '') t[field] = formatPrice(t[field]);
      });
    });
  }

  async function saveData() {
    if (!state.secret) throw new Error('Сначала введите пароль');
    normalizePrices();
    syncRelations();
    const res = await fetch(base + '/rest/v1/rpc/admin_save', {
      method: 'POST',
      headers: apiHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ p_secret: state.secret, p_data: state.data })
    });
    if (!res.ok) {
      let msg = 'Ошибка ' + res.status;
      try { const j = await res.json(); msg = j.message || msg; } catch (e) { /* ignore */ }
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
  }

  async function uploadImage(fileName, blob) {
    if (!state.secret) throw new Error('Сначала введите пароль');
    const res = await fetch(base + '/storage/v1/object/' + BUCKET + '/' + fileName, {
      method: 'POST',
      headers: apiHeaders({
        'x-admin-secret': state.secret,
        'Content-Type': 'image/jpeg',
        'cache-control': '3600'
      }),
      body: blob
    });
    if (!res.ok) {
      let msg = 'Ошибка ' + res.status;
      try { const j = await res.json(); msg = j.message || msg; } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    return base + '/storage/v1/object/public/' + BUCKET + '/' + fileName;
  }

  /* ---------- Вспомогательное ---------- */
  function getService(id) { return state.data.services.find((s) => s.id === id); }
  function getTeacher(id) { return state.data.teachers.find((t) => t.id === id); }
  function teachersOfService(s) {
    return state.data.teachers.filter((t) => Array.isArray(t.services) && t.services.indexOf(s.id) !== -1);
  }

  /* Направление, связанное с педагогом «один-к-одному»: у педагога ровно одно
     направление, и это направление ведёт только он. */
  function soleService(teacher) {
    const ids = Array.isArray(teacher.services) ? teacher.services : [];
    if (ids.length !== 1) return null;
    const service = getService(ids[0]);
    if (!service) return null;
    if (teachersOfService(service).length !== 1) return null;
    return service;
  }

  /* Если направление ведёт ровно один педагог, его цена повторяет цену направления. */
  function syncPriceToSoleTeacher(service, field) {
    const teachers = teachersOfService(service);
    if (teachers.length !== 1) return;
    const teacher = teachers[0];
    teacher[field] = service[field];
    const input = document.querySelector(
      '[data-scope="teacher"][data-id="' + teacher.id + '"][data-field="' + field + '"]'
    );
    if (input) input.value = service[field] || '';
  }

  /* Обратная связь: цена педагога повторяется у его единственного направления. */
  function syncPriceToSoleService(teacher, field) {
    const service = soleService(teacher);
    if (!service) return;
    service[field] = teacher[field];
    const input = document.querySelector(
      '[data-scope="service"][data-id="' + service.id + '"][data-field="' + field + '"]'
    );
    if (input) input.value = teacher[field] || '';
  }
  function makeId(prefix) {
    return prefix + '-' + Math.random().toString(36).slice(2, 7);
  }
  function setStatus(text, kind) {
    const el = $('#status');
    el.textContent = text;
    el.className = 'admin-status' + (kind ? ' is-' + kind : '');
  }

  /* ---------- Отрисовка ---------- */
  function serviceCard(s) {
    const id = esc(s.id);
    const teachers = teachersOfService(s);
    return '' +
      '<article class="admin-card" data-service="' + id + '">' +
        '<div class="admin-card__head">' +
          '<span class="admin-card__icon ic-' + esc(s.color || 'purple') + '">' + serviceIcon(s.icon) + '</span>' +
          '<input class="admin-input admin-input--title" data-scope="service" data-id="' + id + '" data-field="title" value="' + esc(s.title || '') + '" placeholder="Название направления">' +
          '<button class="admin-btn admin-btn--danger admin-btn--sm" type="button" data-action="del-service" data-id="' + id + '" title="Удалить" aria-label="Удалить"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
        '</div>' +
        '<div class="admin-grid">' +
          '<label>Иконка<select class="admin-input" data-scope="service" data-id="' + id + '" data-field="icon">' + iconOptions(s.icon) + '</select></label>' +
          '<label>Возраст<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="ages" value="' + esc(s.ages || '') + '"></label>' +
          '<label>Формат<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="format" value="' + esc(s.format || '') + '"></label>' +
          '<label>Цвет<select class="admin-input" data-scope="service" data-id="' + id + '" data-field="color">' +
            COLORS.map((c) => '<option value="' + c + '"' + (c === s.color ? ' selected' : '') + '>' + esc(COLOR_LABELS[c] || c) + '</option>').join('') +
          '</select></label>' +
          '<label>Цена / месяц<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="priceMonth" value="' + esc(formatPrice(s.priceMonth)) + '" placeholder="например, 3 500 ₽"></label>' +
          '<label>Цена / занятие<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="priceSingle" value="' + esc(formatPrice(s.priceSingle)) + '" placeholder="например, 500 ₽"></label>' +
        '</div>' +
        '<label class="admin-block">Описание<textarea class="admin-input" rows="3" data-scope="service" data-id="' + id + '" data-field="summary">' + esc(s.summary || '') + '</textarea></label>' +
        '<div class="admin-derive">Педагоги: ' + (teachers.length ? teachers.map((t) => esc(t.shortName || t.name)).join(', ') : '— (выбираются в карточках педагогов)') +
          (teachers.length === 1 ? ' · цена направления повторяется у педагога' : '') + '</div>' +
      '</article>';
  }

  function teacherCard(t) {
    const id = esc(t.id);
    const helps = Array.isArray(t.helps) ? t.helps : [];
    const services = Array.isArray(t.services) ? t.services : [];
    const sole = soleService(t);
    return '' +
      '<article class="admin-card" data-teacher="' + id + '">' +
        '<div class="admin-card__head">' +
          '<input class="admin-input admin-input--title" data-scope="teacher" data-id="' + id + '" data-field="name" value="' + esc(t.name || '') + '" placeholder="ФИО педагога">' +
          '<button class="admin-btn admin-btn--danger admin-btn--sm" type="button" data-action="del-teacher" data-id="' + id + '" title="Удалить" aria-label="Удалить"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
        '</div>' +
        '<div class="admin-teacher">' +
          '<div class="admin-teacher__photo">' +
            '<span class="admin-photo-label">Компьютер</span>' +
            '<img src="' + esc(t.photo || 'assets/logo.jpg') + '" alt="Фото для компьютера">' +
            '<div class="admin-photo-actions">' +
              '<label class="admin-btn admin-btn--sm admin-btn--ghost">Загрузить<input type="file" accept="image/*" hidden data-action="pick-photo" data-target="photo" data-id="' + id + '"></label>' +
              '<button class="admin-btn admin-btn--sm admin-btn--ghost" type="button" data-action="crop-photo" data-target="photo" data-id="' + id + '">Обрезать</button>' +
            '</div>' +
          '</div>' +
          '<div class="admin-teacher__photo">' +
            '<span class="admin-photo-label">Телефон</span>' +
            '<img src="' + esc(t.photoMobile || t.photo || 'assets/logo.jpg') + '" alt="Фото для телефона">' +
            '<div class="admin-photo-actions">' +
              '<label class="admin-btn admin-btn--sm admin-btn--ghost">Загрузить<input type="file" accept="image/*" hidden data-action="pick-photo" data-target="photoMobile" data-id="' + id + '"></label>' +
              '<button class="admin-btn admin-btn--sm admin-btn--ghost" type="button" data-action="crop-photo" data-target="photoMobile" data-id="' + id + '">Обрезать</button>' +
              (t.photoMobile ? '<button class="admin-btn admin-btn--sm admin-btn--danger" type="button" data-action="clear-photo-mobile" data-id="' + id + '">Убрать</button>' : '') +
            '</div>' +
          '</div>' +
          '<div class="admin-teacher__fields">' +
            '<div class="admin-grid">' +
              '<label>Короткое имя<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="shortName" value="' + esc(t.shortName || '') + '" placeholder="например, Ирина Николаевна"></label>' +
              '<label>Специальность<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="role" value="' + esc(t.role || '') + '" placeholder="например, Логопед"></label>' +
              '<label>Цена / месяц<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="priceMonth" value="' + esc(formatPrice(t.priceMonth)) + '"></label>' +
              '<label>Цена / занятие<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="priceSingle" value="' + esc(formatPrice(t.priceSingle)) + '"></label>' +
              '<label class="admin-span2">Примечание к цене<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="priceNote" value="' + esc(t.priceNote || '') + '" placeholder="например, в месяц · 2 занятия в неделю"></label>' +
            '</div>' +
            (sole ? '<div class="admin-derive">Одно направление «' + esc(sole.title) + '» — цена повторяется и там.</div>' : '') +
          '</div>' +
        '</div>' +
        '<label class="admin-block">Описание (о педагоге)<textarea class="admin-input" rows="3" data-scope="teacher" data-id="' + id + '" data-field="about">' + esc(t.about || '') + '</textarea></label>' +
        '<div class="admin-block">Преимущества (галочки на карточке)' +
          '<div class="admin-helps">' +
            helps.map((h, i) =>
              '<div class="admin-help"><input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="helps" data-index="' + i + '" value="' + esc(h) + '">' +
              '<button class="admin-btn admin-btn--danger admin-btn--sm" type="button" data-action="del-help" data-id="' + id + '" data-index="' + i + '">−</button></div>'
            ).join('') +
            '<button class="admin-btn admin-btn--ghost admin-btn--sm" type="button" data-action="add-help" data-id="' + id + '">+ преимущество</button>' +
          '</div>' +
        '</div>' +
        '<div class="admin-block">Направления' +
          '<div class="admin-checks">' +
            state.data.services.map((s) =>
              '<label class="admin-check"><input type="checkbox" data-action="toggle-service" data-id="' + id + '" data-service="' + esc(s.id) + '"' + (services.indexOf(s.id) !== -1 ? ' checked' : '') + '> ' + esc(s.title) + '</label>'
            ).join('') +
          '</div>' +
        '</div>' +
      '</article>';
  }

  function renderServices() {
    $('#servicesList').innerHTML = state.data.services.map(serviceCard).join('');
  }
  function renderTeachers() {
    $('#teachersList').innerHTML = state.data.teachers.map(teacherCard).join('');
  }
  function render() {
    renderServices();
    renderTeachers();
    // Блок доступа всегда на виду, чтобы всегда можно было войти или сменить пароль.
    $('#setup').hidden = false;
    $('#panel').hidden = false;
    const hint = $('#setupHint');
    if (hint) {
      hint.textContent = state.secret
        ? 'Пароль сохранён в этом браузере — можно редактировать и сохранять.'
        : 'Без пароля данные можно только просматривать.';
    }
  }

  /* ---------- Редактирование модели ---------- */
  function onInput(event) {
    const el = event.target;
    if (!el.matches || !el.matches('[data-scope][data-field]')) return;
    const item = el.dataset.scope === 'service' ? getService(el.dataset.id) : getTeacher(el.dataset.id);
    if (!item) return;
    const field = el.dataset.field;
    if (field === 'helps') {
      if (!Array.isArray(item.helps)) item.helps = [];
      item.helps[Number(el.dataset.index)] = el.value;
    } else if (field === 'priceMonth' || field === 'priceSingle') {
      item[field] = el.value.trim() === '' ? null : el.value.trim();
      if (el.dataset.scope === 'service') syncPriceToSoleTeacher(item, field);
      else syncPriceToSoleService(item, field);
    } else {
      item[field] = el.value;
    }
    if (field === 'icon') {
      const icon = el.closest('.admin-card').querySelector('.admin-card__icon');
      if (icon) icon.innerHTML = serviceIcon(el.value);
    }
    if (field === 'color') {
      const icon = el.closest('.admin-card').querySelector('.admin-card__icon');
      if (icon) {
        COLORS.forEach(function (c) { icon.classList.remove('ic-' + c); });
        icon.classList.add('ic-' + el.value);
      }
    }
  }

  function onChange(event) {
    const el = event.target;
    if (el.matches && el.matches('[data-field="priceMonth"], [data-field="priceSingle"]')) {
      const item = el.dataset.scope === 'service' ? getService(el.dataset.id) : getTeacher(el.dataset.id);
      if (!item) return;
      const formatted = formatPrice(el.value);
      item[el.dataset.field] = formatted ? formatted : null;
      el.value = formatted;
      if (el.dataset.scope === 'service') syncPriceToSoleTeacher(item, el.dataset.field);
      else syncPriceToSoleService(item, el.dataset.field);
      return;
    }
    if (el.matches && el.matches('[data-action="toggle-service"]')) {
      const t = getTeacher(el.dataset.id);
      if (!t) return;
      if (!Array.isArray(t.services)) t.services = [];
      const idx = t.services.indexOf(el.dataset.service);
      if (el.checked && idx === -1) t.services.push(el.dataset.service);
      if (!el.checked && idx !== -1) t.services.splice(idx, 1);
      renderServices();
      return;
    }
    if (el.matches && el.matches('[data-action="pick-photo"]')) {
      const file = el.files && el.files[0];
      el.value = '';
      if (file) openCropper(URL.createObjectURL(file), getTeacher(el.dataset.id), el.dataset.target || 'photo');
    }
  }

  function onClick(event) {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === 'add-service') {
      state.data.services.push({
        id: makeId('s'), icon: 'sparkles', color: 'purple', title: 'Новое направление',
        ages: '', format: '', priceMonth: null, priceSingle: null, summary: '', teacherIds: []
      });
      renderServices();
      toast('Добавлено направление');
    } else if (action === 'del-service') {
      const s = getService(id);
      if (s && window.confirm('Удалить направление «' + (s.title || id) + '»?')) {
        state.data.services = state.data.services.filter((x) => x.id !== id);
        renderServices();
        renderTeachers();
      }
    } else if (action === 'add-teacher') {
      state.data.teachers.push({
        id: makeId('t'), name: 'Новый педагог', shortName: '', role: '', photo: 'assets/logo.jpg', photoMobile: '',
        color: 'purple', about: '', helps: [], priceMonth: null, priceSingle: null, priceNote: '', services: []
      });
      renderTeachers();
      toast('Добавлен педагог');
    } else if (action === 'del-teacher') {
      const t = getTeacher(id);
      if (t && window.confirm('Удалить педагога «' + (t.name || id) + '»?')) {
        state.data.teachers = state.data.teachers.filter((x) => x.id !== id);
        renderTeachers();
        renderServices();
      }
    } else if (action === 'add-help') {
      const t = getTeacher(id);
      if (t) { if (!Array.isArray(t.helps)) t.helps = []; t.helps.push(''); renderTeachers(); }
    } else if (action === 'del-help') {
      const t = getTeacher(id);
      if (t && Array.isArray(t.helps)) { t.helps.splice(Number(btn.dataset.index), 1); renderTeachers(); }
    } else if (action === 'crop-photo') {
      const t = getTeacher(id);
      const target = btn.dataset.target === 'photoMobile' ? 'photoMobile' : 'photo';
      const src = target === 'photoMobile' ? (t && (t.photoMobile || t.photo)) : (t && t.photo);
      if (t && src) openCropper(src, t, target);
    } else if (action === 'clear-photo-mobile') {
      const t = getTeacher(id);
      if (t && window.confirm('Убрать отдельное фото для телефона? На телефоне будет использоваться фото для компьютера.')) {
        t.photoMobile = '';
        renderTeachers();
        toast('Мобильное фото убрано');
      }
    }
  }

  /* ---------- Обрезка фото (масштаб + рамка по краям) ---------- */
  const crop = {
    open: false, iw: 0, ih: 0, Fw: 0, Fh: 0, k: 1, z: 1, tx: 0, ty: 0,
    /* Рамка обрезки в координатах сцены */
    fx: 0, fy: 0, fw: 0, fh: 0,
    mode: null, handle: '', teacher: null, target: 'photo', tainted: false,
    sx0: 0, sy0: 0, fx0: 0, fy0: 0, fw0: 0, fh0: 0, tx0: 0, ty0: 0
  };

  /* Пропорции кадра для разных версий сайта: компьютер 3:4, телефон 4:5. */
  const CROP_RATIO = { photo: 3 / 4, photoMobile: 4 / 5 };

  function openCropper(src, teacher, target) {
    crop.teacher = teacher;
    crop.target = target === 'photoMobile' ? 'photoMobile' : 'photo';
    crop.tainted = false;
    const img = $('#cropImg');
    img.onload = initCrop;
    img.onerror = function () {
      /* Если хранилище не отдаёт CORS — грузим без crossOrigin (обрезать будет нельзя,
         но кадр виден). */
      if (img.crossOrigin) { img.crossOrigin = null; crop.tainted = true; img.src = src; }
      else { toast('Не удалось открыть фото', 'error'); }
    };
    /* crossOrigin нужен, чтобы canvas смог сохранить обрезанное фото. */
    img.crossOrigin = /^https?:/i.test(src) ? 'anonymous' : null;
    img.src = src;
    const label = $('#cropPreviewLabel');
    if (label) label.textContent = crop.target === 'photoMobile' ? 'Телефон' : 'Компьютер';
    $('#crop').hidden = false;
    document.body.classList.add('no-scroll');
    crop.open = true;
  }

  function initCrop() {
    const stage = $('#cropStage');
    /* Пропорции сцены зависят от выбранной версии сайта. */
    stage.style.aspectRatio = String(CROP_RATIO[crop.target] || 3 / 4);
    const rect = stage.getBoundingClientRect();
    crop.Fw = rect.width;
    crop.Fh = rect.height;
    crop.iw = $('#cropImg').naturalWidth || rect.width;
    crop.ih = $('#cropImg').naturalHeight || rect.height;
    crop.k = Math.max(crop.Fw / crop.iw, crop.Fh / crop.ih);
    crop.z = 1; crop.tx = 0; crop.ty = 0;
    /* По умолчанию рамка занимает всю сцену */
    crop.fx = 0; crop.fy = 0; crop.fw = crop.Fw; crop.fh = crop.Fh;
    const zoom = $('#cropZoom');
    if (zoom) zoom.value = '1';
    updateCrop();
  }

  /* Положение и масштаб фото на сцене. */
  function cropGeometry() {
    const dispW = crop.iw * crop.k * crop.z;
    const dispH = crop.ih * crop.k * crop.z;
    const left = (crop.Fw - dispW) / 2 + crop.tx;
    const top = (crop.Fh - dispH) / 2 + crop.ty;
    const scale = crop.k * crop.z;
    return { dispW: dispW, dispH: dispH, left: left, top: top, scale: scale };
  }

  function updateCrop() {
    const img = $('#cropImg');
    const g = cropGeometry();
    const dispW = g.dispW, dispH = g.dispH;
    /* Фото всегда закрывает сцену целиком (без белых полей). */
    const maxX = Math.max(0, (dispW - crop.Fw) / 2);
    const maxY = Math.max(0, (dispH - crop.Fh) / 2);
    crop.tx = Math.min(maxX, Math.max(-maxX, crop.tx));
    crop.ty = Math.min(maxY, Math.max(-maxY, crop.ty));
    const left = (crop.Fw - dispW) / 2 + crop.tx;
    const top = (crop.Fh - dispH) / 2 + crop.ty;
    img.style.width = dispW + 'px';
    img.style.height = dispH + 'px';
    img.style.left = left + 'px';
    img.style.top = top + 'px';

    /* Рамку держим внутри сцены */
    const min = 40;
    crop.fw = Math.max(min, Math.min(crop.fw, crop.Fw));
    crop.fh = Math.max(min, Math.min(crop.fh, crop.Fh));
    crop.fx = Math.min(Math.max(0, crop.fx), crop.Fw - crop.fw);
    crop.fy = Math.min(Math.max(0, crop.fy), crop.Fh - crop.fh);
    const frame = $('#cropFrame');
    if (frame) {
      frame.style.left = crop.fx + 'px';
      frame.style.top = crop.fy + 'px';
      frame.style.width = crop.fw + 'px';
      frame.style.height = crop.fh + 'px';
    }
    drawPreview();
  }

  /* Предпросмотр: как обрезанное фото будет выглядеть в карточке. */
  function drawPreview() {
    const canvas = $('#cropPreview');
    if (!canvas) return;
    const ratio = CROP_RATIO[crop.target] || 3 / 4;
    const pw = 120;
    const ph = Math.round(pw / ratio);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    const g = cropGeometry();
    const sx = (crop.fx - g.left) / g.scale;
    const sy = (crop.fy - g.top) / g.scale;
    const sw = crop.fw / g.scale;
    const sh = crop.fh / g.scale;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, pw, ph);
    ctx.fillStyle = '#ece7f7';
    ctx.fillRect(0, 0, pw, ph);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    try { ctx.drawImage($('#cropImg'), sx, sy, sw, sh, 0, 0, pw, ph); } catch (e) { /* ignore */ }
  }

  function closeCrop() {
    const box = $('#crop');
    if (box) box.hidden = true;
    document.body.classList.remove('no-scroll');
    crop.open = false;
    crop.mode = null;
    crop.teacher = null;
  }

  /* Сохранение обрезанного фото в выбранный слот (photo / photoMobile). */
  function saveCropped(blob, teacher, target) {
    if (!blob || !teacher) { closeCrop(); return; }
    if (!state.secret) { closeCrop(); toast('Сначала введите пароль, чтобы загрузить фото', 'error'); return; }
    closeCrop();
    setStatus('Загружаю фото…');
    const suffix = target === 'photoMobile' ? '-m' : '';
    const fileName = teacher.id + suffix + '-' + Date.now() + '.jpg';
    uploadImage(fileName, blob)
      .then((url) => {
        teacher[target] = url;
        renderTeachers();
        setStatus('Фото загружено. Не забудьте «Сохранить изменения».', 'ok');
        toast(target === 'photoMobile' ? 'Мобильное фото обновлено' : 'Фото обновлено', 'success');
      })
      .catch((err) => {
        setStatus('Ошибка загрузки фото: ' + err.message, true);
        toast('Ошибка загрузки фото: ' + err.message, 'error');
      });
  }

  function applyCrop() {
    const img = $('#cropImg');
    const g = cropGeometry();

    /* Область источника = текущая рамка */
    let sx = (crop.fx - g.left) / g.scale;
    let sy = (crop.fy - g.top) / g.scale;
    let sw = crop.fw / g.scale;
    let sh = crop.fh / g.scale;
    sx = Math.max(0, Math.min(sx, crop.iw - 1));
    sy = Math.max(0, Math.min(sy, crop.ih - 1));
    sw = Math.min(sw, crop.iw - sx);
    sh = Math.min(sh, crop.ih - sy);
    if (sw < 1 || sh < 1) { toast('Область обрезки слишком мала'); return; }

    let outW = 900;
    let outH = Math.round(outW * sh / sw);
    if (outH > 1400) { outH = 1400; outW = Math.round(outH * sw / sh); }
    const canvas = document.createElement('canvas');
    canvas.width = outW; canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    try {
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
    } catch (e) {
      toast('Не удалось обрезать фото', 'error');
      return;
    }

    const teacher = crop.teacher;
    const target = crop.target;
    /* toBlob бросает SecurityError, если фото с чужого домена без CORS. */
    try {
      canvas.toBlob(function (blob) { saveCropped(blob, teacher, target); }, 'image/jpeg', 0.88);
    } catch (e) {
      toast('Браузер не смог сохранить фото (нет доступа CORS). Попробуйте загрузить файл заново.', 'error');
    }
  }

  /* ---------- Запуск ---------- */
  function bind() {
    const panel = $('#panel');
    panel.addEventListener('input', onInput);
    panel.addEventListener('change', onChange);
    panel.addEventListener('click', onClick);

    document.querySelectorAll('.admin-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.admin-tab').forEach((t) => t.classList.toggle('is-active', t === tab));
        $('#paneServices').hidden = tab.dataset.tab !== 'services';
        $('#paneTeachers').hidden = tab.dataset.tab !== 'teachers';
      });
    });

    $('#saveBtn').addEventListener('click', onSave);
    $('#reloadBtn').addEventListener('click', load);
    $('#saveSecret').addEventListener('click', () => {
      const value = $('#secretInput').value.trim();
      if (!value) { toast('Введите пароль'); return; }
      state.secret = value;
      localStorage.setItem(SECRET_KEY, value);
      $('#secretInput').value = '';
      toast('Пароль сохранён', 'success');
      load();
    });
    $('#clearSecret').addEventListener('click', () => {
      state.secret = '';
      localStorage.removeItem(SECRET_KEY);
      $('#secretInput').value = '';
      toast('Пароль удалён');
      $('#setup').hidden = false;
    });

    const stage = $('#cropStage');
    stage.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest && e.target.closest('[data-h]');
      const grip = e.target.closest && e.target.closest('[data-grip]');
      crop.sx0 = e.clientX; crop.sy0 = e.clientY;
      crop.fx0 = crop.fx; crop.fy0 = crop.fy; crop.fw0 = crop.fw; crop.fh0 = crop.fh;
      crop.tx0 = crop.tx; crop.ty0 = crop.ty;
      if (handle) { crop.mode = 'resize'; crop.handle = handle.getAttribute('data-h') || ''; }
      else if (grip) { crop.mode = 'move'; }
      else { crop.mode = 'pan'; }
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
    });
    stage.addEventListener('pointermove', (e) => {
      if (!crop.mode) return;
      const dx = e.clientX - crop.sx0;
      const dy = e.clientY - crop.sy0;
      if (crop.mode === 'pan') {
        crop.tx = crop.tx0 + dx;
        crop.ty = crop.ty0 + dy;
      } else if (crop.mode === 'move') {
        crop.fx = crop.fx0 + dx;
        crop.fy = crop.fy0 + dy;
      } else if (crop.mode === 'resize') {
        const min = 40;
        let L = crop.fx0, T = crop.fy0, R = crop.fx0 + crop.fw0, B = crop.fy0 + crop.fh0;
        const h = crop.handle;
        if (h.indexOf('w') !== -1) L = Math.max(0, Math.min(crop.fx0 + dx, R - min));
        if (h.indexOf('e') !== -1) R = Math.min(crop.Fw, Math.max(crop.fx0 + crop.fw0 + dx, L + min));
        if (h.indexOf('n') !== -1) T = Math.max(0, Math.min(crop.fy0 + dy, B - min));
        if (h.indexOf('s') !== -1) B = Math.min(crop.Fh, Math.max(crop.fy0 + crop.fh0 + dy, T + min));
        crop.fx = L; crop.fy = T; crop.fw = R - L; crop.fh = B - T;
      }
      updateCrop();
    });
    stage.addEventListener('pointerup', (e) => {
      crop.mode = null;
      try { stage.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    stage.addEventListener('pointercancel', () => { crop.mode = null; });
    $('#cropZoom').addEventListener('input', (e) => { crop.z = Number(e.target.value) || 1; updateCrop(); });
    $('#cropApply').addEventListener('click', applyCrop);
    document.querySelectorAll('[data-crop-close]').forEach((el) => el.addEventListener('click', closeCrop));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && crop.open) closeCrop(); });
  }

  async function load() {
    setStatus('Загрузка данных…');
    try {
      await loadData();
      render();
      setStatus(state.secret
        ? 'Данные загружены'
        : 'Данные загружены (только просмотр — нет пароля)', state.secret ? 'ok' : null);
    } catch (e) {
      setStatus('Ошибка загрузки: ' + e.message, true);
    }
  }

  let saving = false;
  async function onSave() {
    if (saving) return;
    if (!state.secret) {
      toast('Введите пароль, чтобы сохранять', 'error');
      $('#setup').hidden = false;
      window.scrollTo(0, 0);
      return;
    }
    saving = true;
    $('#saveBtn').disabled = true;
    setStatus('Сохраняю…');
    try {
      await saveData();
      setStatus('Сохранено. Изменения уже видны на сайте.', 'ok');
      toast('Изменения сохранены', 'success');
    } catch (e) {
      const msg = (e.status === 401 || e.status === 403)
        ? 'Неверный пароль. Изменения не сохранены.'
        : 'Ошибка сохранения: ' + e.message;
      setStatus(msg, true);
      toast(msg, 'error');
    } finally {
      saving = false;
      $('#saveBtn').disabled = false;
    }
  }

  window.AISTENOK_ADMIN = { state: state, load: load };

  document.addEventListener('DOMContentLoaded', () => {
    bind();
    load();
  });
})();
