/* Страница записи: лента педагогов, валидация и отправка заявки в Telegram. */
(function () {
  'use strict';

  let data = window.AISTENOK;
  const ui = window.AISTENOK_UI;
  if (!ui) return;

  const form = document.getElementById('enrollForm');
  const formWrap = document.getElementById('formWrap');
  const successPanel = document.getElementById('successPanel');
  const successNumber = document.getElementById('successNumber');
  const submitBtn = document.getElementById('submitBtn');
  const directionSelect = document.getElementById('direction');
  const teacherInput = document.getElementById('teacher');
  const teacherPick = document.getElementById('teacherPick');
  const teacherHint = document.getElementById('teacherHint');
  const phoneInput = document.getElementById('phone');
  const params = new URLSearchParams(location.search);

  const HINT_DEFAULT = 'Лентой можно листать вбок. Если сомневаетесь — оставьте «Любой».';

  function serviceById(id) { return data.services.find((s) => s.id === id); }
  function teacherById(id) { return id ? data.teachers.find((t) => t.id === id) : undefined; }

  function fillDirections() {
    const options = data.services.map((s) => `<option value="${s.id}">${s.title} · ${s.ages}</option>`).join('');
    directionSelect.insertAdjacentHTML('beforeend', options);
  }

  /* Лента карточек для выбора педагога */
  function renderTeacherSlider(selectedId) {
    const anyActive = !teacherById(selectedId);
    const any = `
      <button type="button" class="teacher-slide${anyActive ? ' is-active' : ''}" data-teacher="" role="option" aria-selected="${anyActive}">
        <span class="teacher-slide__any" aria-hidden="true">🤝</span>
        <strong>Любой</strong>
        <span>свободный педагог</span>
      </button>`;
    const cards = data.teachers.map((t) => `
      <button type="button" class="teacher-slide${t.id === selectedId ? ' is-active' : ''}" data-teacher="${t.id}" role="option" aria-selected="${t.id === selectedId}">
        <img src="${t.photo}" alt="${t.name}" loading="lazy">
        <strong>${t.shortName}</strong>
        <span>${t.role}</span>
      </button>`).join('');
    teacherPick.innerHTML = any + cards;
    teacherInput.value = anyActive ? '' : selectedId;
  }

  function markActive(id) {
    teacherPick.querySelectorAll('.teacher-slide').forEach((el) => {
      const on = (el.dataset.teacher || '') === (id || '');
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function selectTeacher(id, silent) {
    const teacher = teacherById(id);
    const value = teacher ? teacher.id : '';
    teacherInput.value = value;
    markActive(value);
    if (teacher) {
      const dir = teacher.services && teacher.services[0];
      if (dir && !directionSelect.value) directionSelect.value = dir;
      teacherHint.textContent = `Выбран педагог: ${teacher.shortName}.`;
      if (!silent) ui.toast(`Выбран педагог: ${teacher.shortName}`);
    } else {
      teacherHint.textContent = HINT_DEFAULT;
    }
  }

  teacherPick.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-teacher]');
    if (!btn) return;
    selectTeacher(btn.dataset.teacher || '');
  });

  /* Большие карточки педагогов под формой */
  function renderEnrollTeachers() {
    const grid = document.getElementById('enrollTeachers');
    if (!grid) return;
    grid.innerHTML = data.teachers.map((t) => ui.teacherCard(t)).join('');
  }

  function setError(field, hasError) { if (field) field.classList.toggle('has-error', hasError); }
  function fieldOf(input) { return input.closest('.field'); }

  function validate() {
    let firstInvalid = null;
    const checks = [
      [document.getElementById('parentName'), (v) => v.trim().length >= 2],
      [phoneInput, (v) => v.replace(/\D/g, '').length >= 10],
      [document.getElementById('childName'), (v) => v.trim().length >= 2],
      [document.getElementById('childAge'), (v) => v.trim().length >= 1],
      [directionSelect, (v) => Boolean(v)]
    ];

    checks.forEach(([input, test]) => {
      const ok = test(input.value);
      setError(fieldOf(input), !ok);
      if (!ok && !firstInvalid) firstInvalid = input;
    });

    const consent = document.getElementById('consentCheck');
    const consentOk = consent.checked;
    setError(consent.closest('.field'), !consentOk);
    if (!consentOk && !firstInvalid) firstInvalid = consent;

    if (firstInvalid) {
      firstInvalid.focus({ preventScroll: true });
      firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return !firstInvalid;
  }

  function normalizePhone(value) {
    const digits = value.replace(/\D/g, '');
    if (digits.length === 11) return `+${digits}`;
    if (digits.length === 10) return `+7${digits}`;
    return value.trim();
  }

  function setLoading(loading) {
    submitBtn.disabled = loading;
    submitBtn.style.opacity = loading ? '.7' : '';
    submitBtn.style.pointerEvents = loading ? 'none' : '';
    submitBtn.innerHTML = loading
      ? 'Отправляем…'
      : `Отправить заявку <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
  }

  /* Красивое HTML-сообщение для Telegram. */
  function buildTelegramMessage(payload, ref) {
    const e = ui.escapeHtml;
    const lines = [];

    lines.push('<b>🪺 Новая заявка с сайта «АИСТЁНОК»</b>');
    lines.push('');
    lines.push(`👤 <b>Родитель:</b> ${e(payload.parentName)}`);
    lines.push(`📞 <b>Телефон:</b> <a href="tel:${e(payload.phone)}">${e(ui.formatPhone(payload.phone) || payload.phone)}</a>`);
    lines.push('');
    lines.push(`🧒 <b>Ребёнок:</b> ${e(payload.childName)}, ${e(payload.childAge)}`);
    lines.push(`📚 <b>Направление:</b> ${e(payload.directionTitle || 'не выбрано')}`);
    lines.push(`🎓 <b>Педагог:</b> ${e(payload.teacherName || 'любой свободный')}`);
    if (payload.preferredTime) lines.push(`🕒 <b>Удобное время:</b> ${e(payload.preferredTime)}`);
    if (payload.comment) lines.push(`💬 <b>Комментарий:</b> ${e(payload.comment)}`);
    lines.push('');
    lines.push(`🔖 <b>Номер заявки:</b> <code>${e(ref)}</code>`);
    lines.push(`🕓 ${e(ui.formatDateTime(new Date().toISOString()))}`);

    return lines.join('\n');
  }

  /* Обычный текст для письма на почту. */
  function buildPlainMessage(payload, ref) {
    const lines = [];
    lines.push('Новая заявка с сайта «АИСТЁНОК»');
    lines.push('');
    lines.push('Родитель: ' + payload.parentName);
    lines.push('Телефон: ' + (ui.formatPhone(payload.phone) || payload.phone));
    lines.push('Ребёнок: ' + payload.childName + ', ' + payload.childAge);
    lines.push('Направление: ' + (payload.directionTitle || 'не выбрано'));
    lines.push('Педагог: ' + (payload.teacherName || 'любой свободный'));
    if (payload.preferredTime) lines.push('Удобное время: ' + payload.preferredTime);
    if (payload.comment) lines.push('Комментарий: ' + payload.comment);
    lines.push('');
    lines.push('Номер заявки: ' + ref);
    lines.push('Отправлено: ' + ui.formatDateTime(new Date().toISOString()));
    return lines.join('\n');
  }

  function showSuccess(ref) {
    formWrap.style.display = 'none';
    successPanel.classList.add('is-visible');
    successNumber.textContent = `№ ${ref}`;
    successPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function resetForm() {
    form.reset();
    form.querySelectorAll('.has-error').forEach((el) => el.classList.remove('has-error'));
    formWrap.style.display = '';
    successPanel.classList.remove('is-visible');
    renderTeacherSlider('');
    teacherHint.textContent = HINT_DEFAULT;
    document.getElementById('parentName').focus();
  }

  /* Первичное заполнение — после загрузки данных из общей базы. */
  function boot() {
    data = window.AISTENOK;
    if (!data) return;

    fillDirections();
    renderTeacherSlider('');
    renderEnrollTeachers();

    const paramTeacher = teacherById(params.get('teacher'));
    const paramDirection = serviceById(params.get('direction'));

    if (paramTeacher) {
      selectTeacher(paramTeacher.id, true);
    } else if (paramDirection) {
      directionSelect.value = paramDirection.id;
    }

    document.dispatchEvent(new CustomEvent('aistenok:rendered'));
  }

  /* События */
  phoneInput.addEventListener('blur', () => {
    if (!phoneInput.value.trim()) return;
    phoneInput.value = ui.formatPhone(normalizePhone(phoneInput.value));
  });

  form.querySelectorAll('input, select, textarea').forEach((input) => {
    input.addEventListener('input', () => setError(fieldOf(input), false));
    input.addEventListener('change', () => setError(fieldOf(input), false));
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!validate()) {
      ui.toast('Проверьте выделенные поля', 'error');
      return;
    }

    const direction = serviceById(directionSelect.value);
    const teacher = teacherById(teacherInput.value);

    const payload = {
      parentName: document.getElementById('parentName').value.trim(),
      phone: normalizePhone(phoneInput.value),
      childName: document.getElementById('childName').value.trim(),
      childAge: document.getElementById('childAge').value.trim(),
      directionTitle: direction ? direction.title : '',
      teacherName: teacher ? teacher.name : '',
      preferredTime: document.getElementById('preferredTime').value.trim(),
      comment: document.getElementById('comment').value.trim()
    };

    const ref = ui.makeReference();
    const fields = {
      'Номер заявки': ref,
      'Родитель': payload.parentName,
      'Телефон': ui.formatPhone(payload.phone) || payload.phone,
      'Ребёнок': payload.childName,
      'Возраст': payload.childAge,
      'Направление': payload.directionTitle || 'не выбрано',
      'Педагог': payload.teacherName || 'любой свободный',
      'Удобное время': payload.preferredTime || '—',
      'Комментарий': payload.comment || '—'
    };

    setLoading(true);
    try {
      await ui.sendRequest({
        subject: `Заявка «АИСТЁНОК» — ${payload.childName} (${payload.parentName})`,
        text: buildPlainMessage(payload, ref),
        html: buildTelegramMessage(payload, ref),
        fields
      });
      showSuccess(ref);
      form.reset();
      renderTeacherSlider('');
      ui.toast('Спасибо! Заявка отправлена.', 'success');
    } catch (error) {
      console.error(error);
      ui.toast(error.message || 'Не удалось отправить заявку. Попробуйте позвонить.', 'error');
    } finally {
      setLoading(false);
    }
  });

  document.getElementById('againBtn').addEventListener('click', resetForm);

  if (window.AISTENOK_READY && typeof window.AISTENOK_READY.then === 'function') {
    window.AISTENOK_READY.then(boot);
  } else {
    boot();
  }
})();
