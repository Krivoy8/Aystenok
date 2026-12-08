/* Общее хранилище данных сайта (Supabase).
   Читает направления и педагогов из общей базы, чтобы изменения из админки
   сразу видели все посетители. Если база недоступна — остаются данные из
   js/data.js. Подключается сразу после js/data.js. */
(function () {
  'use strict';

  const cfg = (window.AISTENOK_CONFIG && window.AISTENOK_CONFIG.storage) || {};
  const base = String(cfg.supabaseUrl || '').replace(/\/+$/, '');
  const key = cfg.supabaseKey || '';

  function headers() {
    return { apikey: key, Authorization: 'Bearer ' + key };
  }

  function isComplete(d) {
    return !!d && Array.isArray(d.services) && Array.isArray(d.teachers);
  }

  /* Читает данные сайта. Возвращает объект данных или null, если пусто. */
  async function load() {
    if (!base || !key) return null;
    const res = await fetch(base + '/rest/v1/site_data?id=eq.1&select=data', {
      headers: headers(),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    const data = rows && rows[0] && rows[0].data;
    if (isComplete(data) && (data.services.length || data.teachers.length)) return data;
    return null;
  }

  window.AISTENOK_STORE = {
    base: base,
    key: key,
    headers: headers,
    load: load
  };

  /* Промис готовности данных. Страницы ждут его, затем рисуют интерфейс. */
  window.AISTENOK_READY = (async function () {
    try {
      const data = await load();
      if (data) window.AISTENOK = data;
    } catch (error) {
      console.warn('[АИСТЁНОК] Не удалось прочитать данные из базы, показываем встроенные:',
        error && error.message);
    }
    try { document.dispatchEvent(new CustomEvent('aistenok:data')); } catch (error) { /* ignore */ }
    return window.AISTENOK;
  })();
})();
