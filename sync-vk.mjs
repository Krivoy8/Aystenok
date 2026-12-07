/*
 * Синхронизация новостей из сообщества ВКонтакте.
 *
 * Запуск:
 *   Windows PowerShell:  $env:VK_ACCESS_TOKEN="ваш_токен"; node sync-vk.mjs
 *   Windows CMD:         set VK_ACCESS_TOKEN=ваш_токен && node sync-vk.mjs
 *
 * Токен: сервисный токен приложения VK (dev.vk.com) или пользовательский токен
 * с доступом к стене. Для публичного сообщества обычно достаточно сервисного.
 */
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NEWS_FILE = path.join(__dirname, 'js', 'news-data.js');
const OWNER_ID = -231002199;
const API_VERSION = '5.199';
const TOKEN = process.env.VK_ACCESS_TOKEN || process.argv[2];

if (!TOKEN) {
  console.error('\nНе задан VK_ACCESS_TOKEN.');
  console.error('Пример для PowerShell:');
  console.error('  $env:VK_ACCESS_TOKEN="ваш_токен"; node sync-vk.mjs\n');
  process.exit(1);
}

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

function isoDate(unix) {
  const d = new Date(unix * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

function normalizeText(text) {
  return String(text || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

function makeTitle(text, date) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return `Новость от ${shortDate(date)}`;
  const sentence = clean.split(/(?<=[.!?])\s+/)[0] || clean;
  if (sentence.length <= 80) return sentence.replace(/[.!?]+$/, '');
  const cut = sentence.slice(0, 80);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 40 ? lastSpace : 80).trim()}…`;
}

function makeExcerpt(text, date) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return `Новость центра от ${shortDate(date)}.`;
  if (clean.length <= 170) return clean;
  const cut = clean.slice(0, 170);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 100 ? lastSpace : 170).trim()}…`;
}

function detectTag(text) {
  const t = text.toLowerCase();
  if (/мастер[- ]?класс|свеч|шопер|щелкунчик|изостуди|роспис/.test(t)) return 'Мастер-классы';
  if (/розыгрыш|итоги|абонемент|билетик/.test(t)) return 'Розыгрыши';
  if (/набор|свободные места|занять|групп/.test(t)) return 'Набор';
  if (/праздник|утренник|вечеринк|новогодн/.test(t)) return 'Праздники';
  if (/логопед|психолог|лфк|массаж|школ|арифметик|скорочтени|английск|нейро|занят|репетитор/.test(t)) return 'Занятия';
  return 'Жизнь центра';
}

function photoUrl(attachments) {
  const photos = (attachments || []).filter((a) => a.type === 'photo' && a.photo && a.photo.sizes);
  if (!photos.length) return null;
  const sizes = photos[0].photo.sizes.slice().sort((a, b) => (b.width || 0) - (a.width || 0));
  return sizes[0] ? sizes[0].url : null;
}

function loadExisting() {
  try {
    const code = requireCode();
    const sandbox = { window: {} };
    vm.runInNewContext(code, sandbox, { timeout: 2000 });
    return Array.isArray(sandbox.window.AISTENOK_NEWS) ? sandbox.window.AISTENOK_NEWS : [];
  } catch (e) {
    console.warn('Не удалось прочитать текущий news-data.js:', e.message);
    return [];
  }
}

function requireCode() {
  return readFileSync(NEWS_FILE, 'utf8');
}

async function main() {
  const url = new URL('https://api.vk.com/method/wall.get');
  url.searchParams.set('owner_id', String(OWNER_ID));
  url.searchParams.set('count', '100');
  url.searchParams.set('filter', 'all');
  url.searchParams.set('v', API_VERSION);
  url.searchParams.set('access_token', TOKEN);

  console.log('Запрашиваем новости ВКонтакте…');
  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    console.error(`Ошибка VK API ${data.error.error_code}: ${data.error.error_msg}`);
    if (data.error.error_code === 5 || data.error.error_code === 15) {
      console.error('Похоже, токен не подходит для этого сообщества. Попробуйте пользовательский токен с доступом к стене.');
    }
    process.exit(1);
  }

  const posts = (data.response && data.response.items) || [];
  const existing = loadExisting();
  const byId = new Map(existing.map((item) => [String(item.id), item]));

  const items = posts
    .filter((post) => post && post.id)
    .map((post) => {
      const id = String(post.id);
      const date = isoDate(post.date);
      const text = normalizeText(post.text);
      const old = byId.get(id);
      const image = photoUrl(post.attachments);
      return {
        id,
        date,
        tag: (old && old.tag) || detectTag(text),
        title: (old && old.title) || makeTitle(text, date),
        excerpt: (old && old.excerpt) || makeExcerpt(text, date),
        text: text || (old && old.text) || '',
        image: (old && old.image) || image,
        link: `https://vk.com/wall${OWNER_ID}_${id}`
      };
    })
    .filter((item) => item.text || item.image);

  items.sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const content = `/* Новости центра. Файл обновлён ${new Date().toLocaleString('ru-RU')} командой sync-vk.mjs. */\nwindow.AISTENOK_NEWS = ${JSON.stringify(items, null, 2)};\n`;
  await fs.writeFile(NEWS_FILE, content, 'utf8');

  console.log(`Готово: ${items.length} новостей сохранено в js/news-data.js.`);
  console.log('Откройте news.html или обновите страницу в браузере.');
}

main().catch((e) => {
  console.error('Ошибка синхронизации:', e.message);
  process.exit(1);
});
