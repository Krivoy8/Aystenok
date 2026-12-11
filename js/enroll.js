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
  const parentNameInput = document.getElementById('parentName');
  const childNameInput = document.getElementById('childName');
  const params = new URLSearchParams(location.search);

  /* Имя: только буквы, пробел и тире. */
  const NAME_FORBIDDEN = /[^\p{L}\s-]/gu;

  function sanitizeName(value) {
    return String(value || '')
      .replace(NAME_FORBIDDEN, '')
      .replace(/\s+/g, ' ')
      .replace(/-{2,}/g, '-');
  }

  function tidyName(input) {
    input.value = sanitizeName(input.value).replace(/^[\s-]+|[\s-]+$/g, '');
  }

  function bindNameInput(input) {
    if (!input) return;
    input.addEventListener('input', () => {
      const before = input.value.slice(0, input.selectionStart || 0);
      const clean = sanitizeName(input.value);
      if (clean === input.value) return;
      const caret = sanitizeName(before).length;
      input.value = clean;
      try { input.setSelectionRange(caret, caret); } catch (e) { /* ignore */ }
    });
    input.addEventListener('blur', () => tidyName(input));
  }

  bindNameInput(parentNameInput);
  bindNameInput(childNameInput);

  /* Телефон: принимать только цифры и сразу подставлять маску. */
  function phoneNationalDigits(value) {
    let text = String(value || '');
    const hasPrefix = /^\s*\+7/.test(text);
    if (hasPrefix) text = text.replace(/^\s*\+7/, '');
    let digits = text.replace(/\D/g, '');
    if (!hasPrefix) {
      /* 8 или 7 в самом начале — это код страны, а не первая цифра номера. */
      if (digits === '8' || digits === '7') return '';
      if ((digits.charAt(0) === '8' || digits.charAt(0) === '7') && digits.length > 10) digits = digits.slice(1);
    } else if (digits.length > 10 && (digits.charAt(0) === '8' || digits.charAt(0) === '7')) {
      digits = digits.slice(1);
    }
    return digits.slice(0, 10);
  }

  function formatPhoneMask(digits) {
    if (!digits) return '';
    let out = '+7 (' + digits.slice(0, 3);
    if (digits.length >= 3) out += ')';
    if (digits.length > 3) out += ' ' + digits.slice(3, 6);
    if (digits.length > 6) out += '-' + digits.slice(6, 8);
    if (digits.length > 8) out += '-' + digits.slice(8, 10);
    return out;
  }

  /* Сколько цифр номера (без кода +7) стоит до курсора. */
  function countPhoneDigitsBefore(value, caret) {
    let text = String(value || '').slice(0, caret);
    text = text.replace(/^\s*\+7/, '');
    return text.replace(/\D/g, '').length;
  }

  /* Куда поставить курсор после переформатирования. */
  function phoneCaretPosition(formatted, count) {
    const start = formatted.indexOf('+7') === 0 ? 2 : 0;
    let seen = 0;
    for (let i = start; i < formatted.length; i += 1) {
      if (/\d/.test(formatted.charAt(i))) {
        if (seen === count) return i;
        seen += 1;
      }
    }
    return formatted.length;
  }

  phoneInput.addEventListener('input', () => {
    const caret = phoneInput.selectionStart || 0;
    const digitsBefore = countPhoneDigitsBefore(phoneInput.value, caret);
    const formatted = formatPhoneMask(phoneNationalDigits(phoneInput.value));
    phoneInput.value = formatted;
    const position = phoneCaretPosition(formatted, digitsBefore);
    try { phoneInput.setSelectionRange(position, position); } catch (e) { /* ignore */ }
  });

  /* Backspace/Delete удаляют ближайшую цифру, а не символ маски — иначе «+7 (951)» застревает. */
  phoneInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Backspace' && event.key !== 'Delete') return;
    const value = phoneInput.value;
    const start = phoneInput.selectionStart || 0;
    const end = phoneInput.selectionEnd || 0;
    if (start !== end) return;

    const prefixLength = /^\s*\+7/.test(value) ? 2 : 0;
    let index = -1;
    if (event.key === 'Backspace') {
      for (let i = start - 1; i >= prefixLength; i -= 1) {
        if (/\d/.test(value.charAt(i))) { index = i; break; }
      }
    } else {
      for (let i = Math.max(start, prefixLength); i < value.length; i += 1) {
        if (/\d/.test(value.charAt(i))) { index = i; break; }
      }
    }
    if (index === -1) return;

    event.preventDefault();
    const digits = phoneNationalDigits(value);
    const digitsBefore = countPhoneDigitsBefore(value, index);
    const next = digits.slice(0, digitsBefore) + digits.slice(digitsBefore + 1);
    const formatted = formatPhoneMask(next);
    phoneInput.value = formatted;
    const position = digitsBefore >= next.length ? formatted.length : phoneCaretPosition(formatted, digitsBefore);
    try { phoneInput.setSelectionRange(position, position); } catch (e) { /* ignore */ }
  });

  const HINT_DIRECTION = 'Сначала выберите направление — покажем подходящих педагогов.';
  const HINT_CHOOSE = 'Можно выбрать педагога или оставить поле пустым — подберём при звонке.';
  const HINT_EMPTY = 'Для этого направления педагог уточняется. Оставьте заявку — администратор подберёт специалиста.';

  function serviceById(id) { return data.services.find((s) => s.id === id); }
  function teacherById(id) { return id ? data.teachers.find((t) => t.id === id) : undefined; }

  function teachersForDirection(dirId) {
    if (!dirId) return [];
    return data.teachers.filter((t) => Array.isArray(t.services) && t.services.indexOf(dirId) !== -1);
  }

  function fillDirections() {
    const options = data.services.map((s) => `<option value="${s.id}">${s.title} · ${s.ages}</option>`).join('');
    directionSelect.insertAdjacentHTML('beforeend', options);
  }

  /* Лента карточек для выбора педагога: только специалисты выбранного направления. */
  function renderTeacherSlider(selectedId) {
    const dirId = directionSelect.value;
    const list = teachersForDirection(dirId);
    const validId = list.some((t) => t.id === selectedId) ? selectedId : '';

    if (!dirId) {
      teacherPick.innerHTML = '<div class="teacher-pick-empty">Сначала выберите направление — покажем подходящих педагогов.</div>';
    } else if (!list.length) {
      teacherPick.innerHTML = '<div class="teacher-pick-empty">Для этого направления педагог уточняется. Оставьте заявку — администратор подберёт специалиста.</div>';
    } else {
      teacherPick.innerHTML = list.map((t) => `
        <button type="button" class="teacher-slide${t.id === validId ? ' is-active' : ''}" data-teacher="${t.id}" role="option" aria-selected="${t.id === validId}">
          <img src="${t.photo}" alt="${t.name}" loading="lazy">
          <strong>${t.shortName}</strong>
          <span>${t.role}</span>
        </button>`).join('');
    }

    teacherInput.value = validId;
    if (!dirId) {
      teacherHint.textContent = HINT_DIRECTION;
    } else if (!list.length) {
      teacherHint.textContent = HINT_EMPTY;
    } else {
      const chosen = teacherById(validId);
      teacherHint.textContent = chosen ? `Выбран педагог: ${chosen.shortName}.` : HINT_CHOOSE;
    }
  }

  function selectTeacher(id, silent) {
    const teacher = teacherById(id);
    if (!teacher) {
      renderTeacherSlider('');
      return;
    }
    const services = teacher.services || [];
    if (services.length && teachersForDirection(directionSelect.value).indexOf(teacher) === -1) {
      directionSelect.value = services[0];
    }
    renderTeacherSlider(teacher.id);
    teacherHint.textContent = `Выбран педагог: ${teacher.shortName}.`;
    if (!silent) ui.toast(`Выбран педагог: ${teacher.shortName}`);
  }

  teacherPick.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-teacher]');
    if (!btn) return;
    selectTeacher(btn.dataset.teacher || '');
  });

  directionSelect.addEventListener('change', () => {
    const current = teacherById(teacherInput.value);
    const keep = current && teachersForDirection(directionSelect.value).indexOf(current) !== -1
      ? current.id
      : '';
    renderTeacherSlider(keep);
    setError(fieldOf(directionSelect), false);
  });

  /* Большие карточки педагогов под формой */
  function renderEnrollTeachers() {
    const grid = document.getElementById('enrollTeachers');
    if (!grid) return;
    grid.innerHTML = ui.sortTeachers(data.teachers).map((t) => ui.teacherCard(t)).join('');
  }

  function setError(field, hasError) { if (field) field.classList.toggle('has-error', hasError); }
  function fieldOf(input) { return input.closest('.field'); }

  function validName(value) {
    const v = String(value || '').trim();
    return v.length >= 2 && /^\p{L}+(?:[\s-]+\p{L}+)*$/u.test(v);
  }

  function validate() {
    let firstInvalid = null;
    const checks = [
      [parentNameInput, validName],
      [phoneInput, (v) => phoneNationalDigits(v).length === 10],
      [childNameInput, validName],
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
    lines.push(`🎓 <b>Педагог:</b> ${e(payload.teacherName || 'не выбран')}`);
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
    lines.push('Педагог: ' + (payload.teacherName || 'не выбран'));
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
    parentNameInput.focus();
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
      renderTeacherSlider('');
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
    tidyName(parentNameInput);
    tidyName(childNameInput);
    if (!validate()) {
      ui.toast('Проверьте выделенные поля', 'error');
      return;
    }

    const direction = serviceById(directionSelect.value);
    const teacher = teacherById(teacherInput.value);

    const payload = {
      parentName: parentNameInput.value.trim(),
      phone: normalizePhone(phoneInput.value),
      childName: childNameInput.value.trim(),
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
      'Педагог': payload.teacherName || 'не выбран',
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
