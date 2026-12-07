/* Страница записи: подстановка педагогов, валидация и отправка заявки в Telegram. */
(function () {
  'use strict';

  const data = window.AISTENOK;
  const ui = window.AISTENOK_UI;
  if (!data || !ui) return;

  const form = document.getElementById('enrollForm');
  const formWrap = document.getElementById('formWrap');
  const successPanel = document.getElementById('successPanel');
  const successNumber = document.getElementById('successNumber');
  const submitBtn = document.getElementById('submitBtn');
  const directionSelect = document.getElementById('direction');
  const teacherSelect = document.getElementById('teacher');
  const teacherHint = document.getElementById('teacherHint');
  const phoneInput = document.getElementById('phone');
  const params = new URLSearchParams(location.search);

  function serviceById(id) { return data.services.find((s) => s.id === id); }
  function teacherById(id) { return data.teachers.find((t) => t.id === id); }

  function fillDirections() {
    const options = data.services.map((s) => `<option value="${s.id}">${s.title} · ${s.ages}</option>`).join('');
    directionSelect.insertAdjacentHTML('beforeend', options);
  }

  function teachersForDirection(directionId) {
    if (!directionId) return data.teachers.slice();
    const list = data.teachers.filter((t) => t.services.includes(directionId));
    return list.length ? list : data.teachers.slice();
  }

  function fillTeacherOptions(directionId, selectedId) {
    const list = teachersForDirection(directionId);
    teacherSelect.innerHTML = '<option value="">Любой свободный педагог</option>' +
      list.map((t) => `<option value="${t.id}">${t.name} — ${t.role}</option>`).join('');

    if (selectedId && list.some((t) => t.id === selectedId)) {
      teacherSelect.value = selectedId;
    }

    if (teacherHint) {
      if (directionId && serviceById(directionId)) {
        const names = list.map((t) => t.shortName).join(', ');
        teacherHint.textContent = `По этому направлению: ${names}.`;
      } else {
        teacherHint.textContent = 'Если сомневаетесь — оставьте «Любой», мы подскажем.';
      }
    }
  }

  function renderTeacherPick() {
    const wrap = document.getElementById('teacherPick');
    if (!wrap) return;
    wrap.innerHTML = data.teachers.map((t) => `
      <button type="button" class="teacher-pick__item" data-teacher="${t.id}">
        <img src="${t.photo}" alt="${t.name}" loading="lazy">
        <span>
          <strong>${t.shortName}</strong>
          <span>${t.role}</span>
        </span>
      </button>
    `).join('');

    wrap.querySelectorAll('[data-teacher]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const teacher = teacherById(btn.dataset.teacher);
        if (!teacher) return;
        const direction = teacher.services[0] || '';
        if (direction) directionSelect.value = direction;
        fillTeacherOptions(direction, teacher.id);
        teacherSelect.value = teacher.id;
        document.getElementById('formWrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
        ui.toast(`Выбран педагог: ${teacher.shortName}`);
      });
    });
  }

  function teacherCard(t) {
    return `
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
    `;
  }

  function renderEnrollTeachers() {
    const grid = document.getElementById('enrollTeachers');
    if (!grid) return;
    grid.innerHTML = data.teachers.map(teacherCard).join('');
  }

  function setError(field, hasError) {
    if (!field) return;
    field.classList.toggle('has-error', hasError);
  }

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
    fillTeacherOptions(directionSelect.value, '');
    document.getElementById('parentName').focus();
  }

  /* Начальное заполнение */
  fillDirections();
  fillTeacherOptions('', '');
  renderTeacherPick();
  renderEnrollTeachers();

  const paramTeacher = teacherById(params.get('teacher'));
  const paramDirection = serviceById(params.get('direction'));

  if (paramTeacher) {
    const dir = paramTeacher.services[0] || '';
    if (dir) directionSelect.value = dir;
    fillTeacherOptions(dir, paramTeacher.id);
    teacherSelect.value = paramTeacher.id;
  } else if (paramDirection) {
    directionSelect.value = paramDirection.id;
    fillTeacherOptions(paramDirection.id, '');
  }

  /* События */
  directionSelect.addEventListener('change', () => {
    fillTeacherOptions(directionSelect.value, '');
  });

  teacherSelect.addEventListener('change', () => {
    const teacher = teacherById(teacherSelect.value);
    if (!teacher) return;
    const dir = teacher.services[0];
    if (dir && !directionSelect.value) {
      directionSelect.value = dir;
      fillTeacherOptions(dir, teacher.id);
    }
  });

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
    const teacher = teacherById(teacherSelect.value);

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
    setLoading(true);
    try {
      await ui.sendToTelegram(buildTelegramMessage(payload, ref));
      showSuccess(ref);
      form.reset();
      ui.toast('Спасибо! Заявка отправлена.', 'success');
    } catch (error) {
      console.error(error);
      ui.toast(error.message || 'Не удалось отправить заявку. Попробуйте позвонить.', 'error');
    } finally {
      setLoading(false);
    }
  });

  document.getElementById('againBtn').addEventListener('click', resetForm);
})();
