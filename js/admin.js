/* Админ-панель «АИСТЁНОК».
   Читает и сохраняет данные сайта напрямую в репозиторий GitHub через API.
   Фото педагогов загружаются в assets/pedagog и обрезаются в браузере.
   Токен GitHub хранится в localStorage этого браузера. */
(function () {
  'use strict';

  const CFG = {
    owner: 'Krivoy8',
    repo: 'Aystenok',
    branch: 'main',
    dataPath: 'js/data.js',
    imageDir: 'assets/pedagog',
    tokenKey: 'aistenok_admin_token'
  };
  const API = 'https://api.github.com';
  const COLORS = ['pink', 'yellow', 'purple', 'teal', 'blue', 'orange'];

  const ui = window.AISTENOK_UI || {};
  const toast = ui.toast || function (m) { if (m) window.alert(m); };
  const esc = ui.escapeHtml || function (s) { return String(s == null ? '' : s); };

  const state = { data: null, sha: null, token: localStorage.getItem(CFG.tokenKey) || '' };

  const $ = (sel, root) => (root || document).querySelector(sel);

  /* ---------- base64 (UTF-8) ---------- */
  function b64ToUtf8(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  function utf8ToB64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  /* ---------- GitHub API ---------- */
  async function gh(path, options) {
    const opts = options || {};
    const headers = Object.assign({
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }, opts.headers || {});
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

    const res = await fetch(API + path, Object.assign({}, opts, { headers }));
    if (!res.ok) {
      let msg = '';
      try { const j = await res.json(); msg = j.message || ''; } catch (e) { /* ignore */ }
      const err = new Error((msg || 'Ошибка') + ' (' + res.status + ')');
      err.status = res.status;
      throw err;
    }
    if (res.status === 204) return null;
    return res.json();
  }

  async function loadData() {
    const res = await gh('/repos/' + CFG.owner + '/' + CFG.repo + '/contents/' + CFG.dataPath + '?ref=' + CFG.branch);
    state.sha = res.sha;
    const text = b64ToUtf8(res.content);
    const scope = {};
    // data.js выполняет: window.AISTENOK = { ... }
    new Function('window', text)(scope);
    state.data = scope.AISTENOK;
    if (!state.data || !Array.isArray(state.data.services) || !Array.isArray(state.data.teachers)) {
      throw new Error('Не удалось разобрать данные сайта');
    }
  }

  function serialize() {
    return '/* Общие данные сайта: контакты, направления, педагоги.\n' +
      '   Меняйте тексты и цены здесь — они подставятся на всех страницах.\n' +
      '   Файл обновлён админкой ' + new Date().toISOString().slice(0, 10) + '. */\n' +
      'window.AISTENOK = ' + JSON.stringify(state.data, null, 2) + ';\n';
  }

  function syncRelations() {
    const d = state.data;
    d.services.forEach((s) => {
      s.teacherIds = d.teachers
        .filter((t) => Array.isArray(t.services) && t.services.indexOf(s.id) !== -1)
        .map((t) => t.id);
    });
  }

  async function saveData() {
    if (!state.token) throw new Error('Сначала укажите токен GitHub');
    syncRelations();
    const content = utf8ToB64(serialize());
    const res = await gh('/repos/' + CFG.owner + '/' + CFG.repo + '/contents/' + CFG.dataPath, {
      method: 'PUT',
      body: JSON.stringify({
        message: 'Обновление данных сайта через админку',
        content: content,
        sha: state.sha,
        branch: CFG.branch
      })
    });
    state.sha = res.content.sha;
  }

  async function uploadImage(fileName, base64, message) {
    if (!state.token) throw new Error('Сначала укажите токен GitHub');
    const res = await gh('/repos/' + CFG.owner + '/' + CFG.repo + '/contents/' + CFG.imageDir + '/' + fileName, {
      method: 'PUT',
      body: JSON.stringify({ message: message || 'Фото педагога', content: base64, branch: CFG.branch })
    });
    return res.content.path;
  }

  /* ---------- helpers ---------- */
  function getService(id) { return state.data.services.find((s) => s.id === id); }
  function getTeacher(id) { return state.data.teachers.find((t) => t.id === id); }
  function teachersOfService(s) {
    return state.data.teachers.filter((t) => Array.isArray(t.services) && t.services.indexOf(s.id) !== -1);
  }
  function makeId(prefix) {
    return prefix + '-' + Math.random().toString(36).slice(2, 7);
  }
  function setStatus(text, kind) {
    const el = $('#status');
    el.textContent = text;
    el.className = 'admin-status' + (kind ? ' is-' + kind : '');
  }

  /* ---------- отрисовка ---------- */
  function serviceCard(s) {
    const id = esc(s.id);
    const teachers = teachersOfService(s);
    return '' +
      '<article class="admin-card" data-service="' + id + '">' +
        '<div class="admin-card__head">' +
          '<span class="admin-card__icon">' + esc(s.icon || '•') + '</span>' +
          '<input class="admin-input admin-input--title" data-scope="service" data-id="' + id + '" data-field="title" value="' + esc(s.title || '') + '" placeholder="Название направления">' +
          '<button class="admin-btn admin-btn--danger admin-btn--sm" type="button" data-action="del-service" data-id="' + id + '" title="Удалить">✕</button>' +
        '</div>' +
        '<div class="admin-grid">' +
          '<label>Иконка (эмодзи)<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="icon" value="' + esc(s.icon || '') + '"></label>' +
          '<label>Возраст<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="ages" value="' + esc(s.ages || '') + '"></label>' +
          '<label>Формат<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="format" value="' + esc(s.format || '') + '"></label>' +
          '<label>Цвет<select class="admin-input" data-scope="service" data-id="' + id + '" data-field="color">' +
            COLORS.map((c) => '<option value="' + c + '"' + (c === s.color ? ' selected' : '') + '>' + c + '</option>').join('') +
          '</select></label>' +
          '<label>Цена / месяц<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="priceMonth" value="' + esc(s.priceMonth || '') + '" placeholder="например, 3 500 ₽"></label>' +
          '<label>Цена / занятие<input class="admin-input" data-scope="service" data-id="' + id + '" data-field="priceSingle" value="' + esc(s.priceSingle || '') + '" placeholder="например, 500 ₽"></label>' +
        '</div>' +
        '<label class="admin-block">Описание<textarea class="admin-input" rows="3" data-scope="service" data-id="' + id + '" data-field="summary">' + esc(s.summary || '') + '</textarea></label>' +
        '<div class="admin-derive">Педагоги: ' + (teachers.length ? teachers.map((t) => esc(t.shortName || t.name)).join(', ') : '— (выбираются в карточках педагогов)') + '</div>' +
      '</article>';
  }

  function teacherCard(t) {
    const id = esc(t.id);
    const helps = Array.isArray(t.helps) ? t.helps : [];
    const services = Array.isArray(t.services) ? t.services : [];
    return '' +
      '<article class="admin-card" data-teacher="' + id + '">' +
        '<div class="admin-card__head">' +
          '<input class="admin-input admin-input--title" data-scope="teacher" data-id="' + id + '" data-field="name" value="' + esc(t.name || '') + '" placeholder="ФИО педагога">' +
          '<button class="admin-btn admin-btn--danger admin-btn--sm" type="button" data-action="del-teacher" data-id="' + id + '" title="Удалить">✕</button>' +
        '</div>' +
        '<div class="admin-teacher">' +
          '<div class="admin-teacher__photo">' +
            '<img src="' + esc(t.photo || 'assets/logo.jpg') + '" alt="Фото">' +
            '<div class="admin-photo-actions">' +
              '<label class="admin-btn admin-btn--sm admin-btn--ghost">Загрузить фото<input type="file" accept="image/*" hidden data-action="pick-photo" data-id="' + id + '"></label>' +
              '<button class="admin-btn admin-btn--sm admin-btn--ghost" type="button" data-action="crop-photo" data-id="' + id + '">Обрезать</button>' +
            '</div>' +
          '</div>' +
          '<div class="admin-teacher__fields">' +
            '<div class="admin-grid">' +
              '<label>Короткое имя<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="shortName" value="' + esc(t.shortName || '') + '" placeholder="например, Ирина Николаевна"></label>' +
              '<label>Специальность<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="role" value="' + esc(t.role || '') + '" placeholder="например, Логопед"></label>' +
              '<label>Цена / месяц<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="priceMonth" value="' + esc(t.priceMonth || '') + '"></label>' +
              '<label>Цена / занятие<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="priceSingle" value="' + esc(t.priceSingle || '') + '"></label>' +
              '<label class="admin-span2">Примечание к цене<input class="admin-input" data-scope="teacher" data-id="' + id + '" data-field="priceNote" value="' + esc(t.priceNote || '') + '" placeholder="например, в месяц · 2 занятия в неделю"></label>' +
            '</div>' +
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
    $('#setup').hidden = !!state.token;
    $('#panel').hidden = false;
  }

  /* ---------- редактирование модели ---------- */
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
    } else {
      item[field] = el.value;
    }
    if (field === 'icon') {
      const icon = el.closest('.admin-card').querySelector('.admin-card__icon');
      if (icon) icon.textContent = el.value || '•';
    }
  }

  function onChange(event) {
    const el = event.target;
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
      if (file) openCropper(URL.createObjectURL(file), getTeacher(el.dataset.id));
    }
  }

  function onClick(event) {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === 'add-service') {
      state.data.services.push({
        id: makeId('s'), icon: '✨', color: 'purple', title: 'Новое направление',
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
        id: makeId('t'), name: 'Новый педагог', shortName: '', role: '', photo: 'assets/logo.jpg',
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
      if (t && t.photo) openCropper(t.photo, t);
    }
  }

  /* ---------- кроппер ---------- */
  const crop = { open: false, iw: 0, ih: 0, Fw: 0, Fh: 0, k: 1, z: 1, tx: 0, ty: 0, dragging: false, lastX: 0, lastY: 0, teacher: null };

  function openCropper(src, teacher) {
    crop.teacher = teacher;
    const img = $('#cropImg');
    const stage = $('#cropStage');
    img.onload = initCrop;
    img.src = src;
    $('#crop').hidden = false;
    document.body.classList.add('no-scroll');
    crop.open = true;
  }

  function initCrop() {
    const stage = $('#cropStage');
    const rect = stage.getBoundingClientRect();
    crop.Fw = rect.width;
    crop.Fh = rect.height;
    crop.iw = $('#cropImg').naturalWidth || rect.width;
    crop.ih = $('#cropImg').naturalHeight || rect.height;
    crop.k = Math.max(crop.Fw / crop.iw, crop.Fh / crop.ih);
    crop.z = 1; crop.tx = 0; crop.ty = 0;
    $('#cropZoom').value = '1';
    updateCrop();
  }

  function updateCrop() {
    const img = $('#cropImg');
    const dispW = crop.iw * crop.k * crop.z;
    const dispH = crop.ih * crop.k * crop.z;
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
  }

  function closeCrop() {
    $('#crop').hidden = true;
    document.body.classList.remove('no-scroll');
    crop.open = false;
    crop.teacher = null;
  }

  async function applyCrop() {
    const img = $('#cropImg');
    const dispW = crop.iw * crop.k * crop.z;
    const dispH = crop.ih * crop.k * crop.z;
    const left = (crop.Fw - dispW) / 2 + crop.tx;
    const top = (crop.Fh - dispH) / 2 + crop.ty;
    const scale = crop.k * crop.z;
    const sx = (0 - left) / scale;
    const sy = (0 - top) / scale;
    const sw = crop.Fw / scale;
    const sh = crop.Fh / scale;

    const outW = 800;
    const outH = Math.round(outW * crop.Fh / crop.Fw);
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
    canvas.toBlob(async (blob) => {
      if (!blob || !teacher) { closeCrop(); return; }
      if (!state.token) { closeCrop(); toast('Укажите токен GitHub, чтобы загрузить фото', 'error'); return; }
      closeCrop();
      setStatus('Загружаю фото…');
      try {
        const base64 = await blobToBase64(blob);
        const fileName = teacher.id + '-' + Date.now() + '.jpg';
        const path = await uploadImage(fileName, base64, 'Фото педагога: ' + (teacher.name || teacher.id));
        teacher.photo = path;
        renderTeachers();
        setStatus('Фото загружено. Не забудьте «Сохранить изменения».', 'ok');
        toast('Фото обновлено', 'success');
      } catch (e) {
        setStatus('Ошибка загрузки фото: ' + e.message, true);
        toast('Ошибка загрузки фото: ' + e.message, 'error');
      }
    }, 'image/jpeg', 0.88);
  }

  /* ---------- запуск ---------- */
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
    $('#saveToken').addEventListener('click', () => {
      const value = $('#tokenInput').value.trim();
      if (!value || value.indexOf('•') === 0) { toast('Введите токен'); return; }
      state.token = value;
      localStorage.setItem(CFG.tokenKey, value);
      $('#tokenInput').value = '';
      toast('Токен сохранён', 'success');
      load();
    });
    $('#clearToken').addEventListener('click', () => {
      state.token = '';
      localStorage.removeItem(CFG.tokenKey);
      $('#tokenInput').value = '';
      toast('Токен удалён');
      $('#setup').hidden = false;
    });

    const stage = $('#cropStage');
    stage.addEventListener('pointerdown', (e) => {
      crop.dragging = true; crop.lastX = e.clientX; crop.lastY = e.clientY;
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    stage.addEventListener('pointermove', (e) => {
      if (!crop.dragging) return;
      crop.tx += e.clientX - crop.lastX;
      crop.ty += e.clientY - crop.lastY;
      crop.lastX = e.clientX; crop.lastY = e.clientY;
      updateCrop();
    });
    stage.addEventListener('pointerup', (e) => {
      crop.dragging = false;
      try { stage.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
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
      setStatus(state.token ? 'Данные загружены' : 'Данные загружены (только просмотр — нет токена)', state.token ? 'ok' : null);
    } catch (e) {
      if (e.status === 401 && state.token) {
        setStatus('Токен недействителен. Сбросьте и введите заново.', true);
      } else {
        setStatus('Ошибка загрузки: ' + e.message, true);
      }
    }
  }

  let saving = false;
  async function onSave() {
    if (saving) return;
    if (!state.token) { toast('Укажите токен GitHub, чтобы сохранять', 'error'); $('#setup').hidden = false; window.scrollTo(0, 0); return; }
    saving = true;
    $('#saveBtn').disabled = true;
    setStatus('Сохраняю…');
    try {
      await saveData();
      setStatus('Сохранено в GitHub. Обновится на сайте через 1–2 минуты.', 'ok');
      toast('Изменения сохранены', 'success');
    } catch (e) {
      setStatus('Ошибка сохранения: ' + e.message, true);
      toast('Ошибка сохранения: ' + e.message, 'error');
      if (e.status === 409) toast('Данные изменились на GitHub — нажмите «Обновить» и повторите', 'error');
    } finally {
      saving = false;
      $('#saveBtn').disabled = false;
    }
  }

  /* Небольшой хук для отладки — на работу не влияет. */
  window.AISTENOK_ADMIN = { state: state, serialize: serialize, load: load };

  document.addEventListener('DOMContentLoaded', () => {
    bind();
    load();
  });
})();
