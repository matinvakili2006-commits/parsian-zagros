/* PARSIAN ZAGROS - Phase 2 stable app.js
   Keeps the existing IndexedDB database name, version and object stores. */
'use strict';

const DB_NAME = 'parsian-zagros-db';
const DB_VERSION = 1;
const STORE_NAMES = ['athletes', 'plans', 'records', 'activities'];
let db;
const $ = (selector) => document.querySelector(selector);

const PAGE_NAMES = {
  dashboard: 'داشبورد', athletes: 'ورزشکاران', training: 'برنامه‌های تمرینی',
  calendar: 'تقویم تمرین', performance: 'رکوردها و عملکرد', attendance: 'حضور و غیاب',
  exercises: 'کتابخانه تمرین', media: 'رسانه‌ها', poster: 'طراحی پوستر',
  content: 'دستیار تولید محتوا', reports: 'گزارش‌ها و خروجی', settings: 'تنظیمات و پشتیبان‌گیری'
};

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const store of STORE_NAMES) {
        if (!database.objectStoreNames.contains(store)) {
          database.createObjectStore(store, { keyPath: 'id', autoIncrement: true });
        }
      }
    };
    request.onsuccess = () => { db = request.result; resolve(db); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('پایگاه داده در برگه دیگری باز است.'));
  });
}

function getAll(store) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}
function saveItem(store, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('ذخیره انجام نشد.'));
  });
}
function addItem(store, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).add(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('ثبت انجام نشد.'));
  });
}
function deleteItem(store, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(Number(id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}
function showToast(message) {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => { toast.hidden = true; }, 2800);
}
function field(label, name, type = 'text', required = false, extra = '') {
  return `<div class="field"><label for="f-${name}">${label}${required ? ' *' : ''}</label><input id="f-${name}" name="${name}" type="${type}" ${required ? 'required' : ''} ${extra}></div>`;
}
function selectField(label, name, options, selected = '') {
  return `<div class="field"><label for="f-${name}">${label}</label><select id="f-${name}" name="${name}">${options.map(([value, title]) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(title)}</option>`).join('')}</select></div>`;
}
function athleteFields() {
  return field('نام', 'name', 'text', true, 'autocomplete="given-name"') +
    field('نام خانوادگی', 'surname', 'text', true, 'autocomplete="family-name"') +
    field('شماره موبایل', 'phone', 'tel', false, 'inputmode="tel" placeholder="09xxxxxxxxx"') +
    field('تاریخ تولد', 'birthDate', 'date') +
    field('شماره موبایل سرپرست (برای زیر ۱۸ سال الزامی)', 'guardianPhone', 'tel', false, 'inputmode="tel" placeholder="09xxxxxxxxx"') +
    selectField('رشته ورزشی', 'sport', [['Kayak','کایاک'],['Canoe','کانو'],['Canoe Polo','کانوپولو'],['Slalom','اسلالوم'],['Dragon Boat','دراگون‌بوت'],['Other','سایر']]) +
    selectField('سطح ورزشی', 'level', [['Beginner','مبتدی'],['Intermediate','متوسط'],['Advanced','پیشرفته'],['Professional','حرفه‌ای']]) +
    field('گروه تمرینی', 'group') +
    field('تاریخ شروع همکاری', 'startDate', 'date') +
    selectField('وضعیت', 'status', [['Active','فعال'],['Inactive','غیرفعال']]) +
    `<div class="field full"><label for="f-notes">یادداشت مربی</label><textarea id="f-notes" name="notes" rows="3" placeholder="توضیحات و نکات تمرینی"></textarea></div>`;
}
function ageFromDate(dateString) {
  if (!dateString) return null;
  const birth = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday = today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age--;
  return age;
}
function validIranMobile(value) {
  return !value || /^09\d{9}$/.test(value.replace(/[\s-]/g, ''));
}

function openModal(title, fieldsHTML, type, existing = null) {
  $('#modalTitle').textContent = title;
  $('#formFields').innerHTML = fieldsHTML;
  $('#quickForm').dataset.type = type;
  $('#quickForm').dataset.editId = existing?.id ?? '';
  $('#formMessage').hidden = true;
  if (existing) {
    for (const [key, value] of Object.entries(existing)) {
      const element = $('#quickForm').elements.namedItem(key);
      if (element && value != null) element.value = value;
    }
  }
  $('#modalLayer').hidden = false;
  const first = $('#formFields input, #formFields select, #formFields textarea');
  if (first) first.focus();
}
function closeModal() {
  $('#modalLayer').hidden = true;
  $('#quickForm').reset();
  $('#quickForm').dataset.editId = '';
  $('#formMessage').hidden = true;
}
function showFormError(message) {
  const box = $('#formMessage');
  box.textContent = message;
  box.hidden = false;
}

async function renderDashboard() {
  const [athletes, plans, records] = await Promise.all([getAll('athletes'), getAll('plans'), getAll('records')]);
  $('#pageContent').innerHTML = `
    <section class="welcome"><div><p class="eyebrow">PARSIAN ZAGROS</p><h2>مدیریت باشگاه<br><span>پارسیان زاگرس</span></h2><p class="muted">سامانه مدیریت ورزشکاران و برنامه‌های تمرینی</p></div><div class="welcome-mark">PZ<span>///</span></div></section>
    <div class="stats-grid">
      <article class="stat-card"><small>تعداد ورزشکاران</small><strong>${athletes.length}</strong><span>پروفایل ثبت‌شده</span></article>
      <article class="stat-card"><small>برنامه‌های تمرینی</small><strong>${plans.length}</strong><span>برنامه ثبت‌شده</span></article>
      <article class="stat-card"><small>رکوردهای ورزشی</small><strong>${records.length}</strong><span>عملکرد ثبت‌شده</span></article>
      <article class="stat-card"><small>وضعیت سامانه</small><strong>آفلاین</strong><span>ذخیره روی همین دستگاه</span></article>
    </div>
    <section class="panel"><div class="panel-head"><h3>دسترسی سریع</h3></div><div class="quick-grid">
      <button type="button" data-go="athletes"><b>＋</b> مدیریت ورزشکاران</button>
      <button type="button" data-go="training"><b>▣</b> برنامه تمرینی</button>
      <button type="button" data-go="performance"><b>↗</b> ثبت رکورد</button>
      <button type="button" data-go="content"><b>✎</b> دستیار تولید محتوا</button>
    </div></section>`;
}

async function renderAthletes() {
  $('#pageContent').innerHTML = `
    <div class="page-toolbar"><div><p class="eyebrow">مدیریت اطلاعات اعضا</p><h2 class="section-title">ورزشکاران</h2><p class="muted">ثبت، جست‌وجو، ویرایش و حذف پروفایل ورزشکاران</p></div><button class="btn primary" type="button" id="addAthleteBtn">＋ افزودن ورزشکار</button></div>
    <section class="panel athlete-tools"><input id="athleteSearch" type="search" placeholder="جست‌وجوی نام، موبایل یا گروه..." aria-label="جست‌وجوی ورزشکاران"><select id="athleteStatus" aria-label="فیلتر وضعیت"><option value="all">همه وضعیت‌ها</option><option value="Active">فعال</option><option value="Inactive">غیرفعال</option></select></section>
    <div id="athleteList" class="athlete-list" aria-live="polite"></div>`;
  $('#addAthleteBtn').addEventListener('click', () => openModal('افزودن ورزشکار', athleteFields(), 'athlete'));
  $('#athleteSearch').addEventListener('input', drawAthletes);
  $('#athleteStatus').addEventListener('change', drawAthletes);
  await drawAthletes();
}
async function drawAthletes() {
  const list = await getAll('athletes');
  const query = ($('#athleteSearch')?.value || '').trim().toLocaleLowerCase('fa');
  const status = $('#athleteStatus')?.value || 'all';
  const filtered = list.filter((athlete) => {
    const athleteStatus = athlete.status || 'Active';
    const fullName = `${athlete.name || ''} ${athlete.surname || ''}`;
    const matchesQuery = [fullName, athlete.phone, athlete.group, athlete.sport].some(value => String(value || '').toLocaleLowerCase('fa').includes(query));
    return (status === 'all' || athleteStatus === status) && matchesQuery;
  }).sort((a, b) => `${a.name || ''} ${a.surname || ''}`.localeCompare(`${b.name || ''} ${b.surname || ''}`, 'fa'));

  $('#athleteList').innerHTML = filtered.length ? filtered.map(athlete => {
    const fullName = `${athlete.name || ''} ${athlete.surname || ''}`.trim() || 'بدون نام';
    const status = athlete.status || 'Active';
    const sportNames = {Kayak:'کایاک', Canoe:'کانو', 'Canoe Polo':'کانوپولو', Slalom:'اسلالوم', 'Dragon Boat':'دراگون‌بوت', Other:'سایر'};
    const levelNames = {Beginner:'مبتدی', Intermediate:'متوسط', Advanced:'پیشرفته', Professional:'حرفه‌ای'};
    return `<article class="athlete-card"><div class="athlete-card-top"><div><h3>${esc(fullName)}</h3><p>${esc(sportNames[athlete.sport] || athlete.sport || 'رشته ثبت نشده')} · ${esc(levelNames[athlete.level] || athlete.level || 'سطح ثبت نشده')}</p></div><span class="status-tag ${status === 'Active' ? 'is-active' : 'is-inactive'}">${status === 'Active' ? 'فعال' : 'غیرفعال'}</span></div>
      <div class="athlete-meta"><span>موبایل: ${esc(athlete.phone || '—')}</span><span>گروه: ${esc(athlete.group || '—')}</span><span>شروع: ${esc(athlete.startDate || '—')}</span></div>
      <div class="athlete-card-actions"><button type="button" class="btn secondary edit-athlete" data-id="${Number(athlete.id)}">ویرایش</button><button type="button" class="btn danger delete-athlete" data-id="${Number(athlete.id)}">حذف</button></div></article>`;
  }).join('') : '<section class="panel empty-state">ورزشکاری پیدا نشد. برای شروع، روی «افزودن ورزشکار» بزنید.</section>';

  document.querySelectorAll('.edit-athlete').forEach(button => button.addEventListener('click', async () => {
    const athlete = (await getAll('athletes')).find(item => item.id === Number(button.dataset.id));
    if (athlete) openModal('ویرایش پروفایل ورزشکار', athleteFields(), 'athlete', athlete);
  }));
  document.querySelectorAll('.delete-athlete').forEach(button => button.addEventListener('click', async () => {
    const athlete = (await getAll('athletes')).find(item => item.id === Number(button.dataset.id));
    if (!athlete) return;
    const name = `${athlete.name || ''} ${athlete.surname || ''}`.trim();
    if (window.confirm(`ورزشکار «${name}» حذف شود؟ این کار قابل بازگشت نیست.`)) {
      await deleteItem('athletes', athlete.id);
      showToast('پروفایل ورزشکار حذف شد.');
      await drawAthletes();
      await renderDashboardCountsOnly();
    }
  }));
}
async function renderDashboardCountsOnly() {
  // The dashboard is refreshed when the user returns to it; no hidden assumptions about its DOM.
}

function renderPlaceholder(page) {
  const descriptions = {
    training: 'بخش ثبت برنامه تمرینی در مرحله بعد تکمیل می‌شود.',
    calendar: 'تقویم تمرین در مرحله بعد تکمیل می‌شود.',
    performance: 'ثبت و تحلیل رکوردها در مرحله بعد تکمیل می‌شود.',
    attendance: 'حضور و غیاب در مرحله بعد تکمیل می‌شود.',
    exercises: 'کتابخانه تمرین در مرحله بعد تکمیل می‌شود.',
    media: 'مدیریت رسانه‌ها در مرحله بعد تکمیل می‌شود.',
    poster: 'استودیو طراحی پوستر در مرحله بعد تکمیل می‌شود.',
    content: 'دستیار تولید محتوا برای اینستاگرام و تلگرام در مرحله توسعه قرار دارد.',
    reports: 'گزارش‌گیری و خروجی گرفتن در مرحله بعد تکمیل می‌شود.',
    settings: 'پشتیبان‌گیری و تنظیمات در مرحله بعد تکمیل می‌شود.'
  };
  $('#pageContent').innerHTML = `<section class="welcome"><div><p class="eyebrow">PARSIAN ZAGROS</p><h2>${esc(PAGE_NAMES[page])}</h2><p class="muted">${esc(descriptions[page] || 'این بخش در حال توسعه است.')}</p></div><div class="welcome-mark">PZ<span>///</span></div></section><section class="panel" style="margin-top:14px"><p class="muted">این بخش هنوز آماده استفاده عملیاتی نیست. اطلاعات خود را فقط در بخش‌های تکمیل‌شده وارد کنید.</p><button class="btn primary" type="button" data-go="dashboard">بازگشت به داشبورد</button></section>`;
}
async function showPage(page) {
  document.querySelectorAll('.nav-item').forEach(button => {
    const active = button.dataset.page === page;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  $('#pageTitle').textContent = PAGE_NAMES[page] || PAGE_NAMES.dashboard;
  $('.sidebar')?.classList.remove('open');
  if (page === 'dashboard') await renderDashboard();
  else if (page === 'athletes') await renderAthletes();
  else renderPlaceholder(page);
}

$('#quickForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const type = form.dataset.type;
  const data = Object.fromEntries(new FormData(form).entries());
  if (type === 'athlete') {
    data.phone = (data.phone || '').replace(/[\s-]/g, '');
    data.guardianPhone = (data.guardianPhone || '').replace(/[\s-]/g, '');
    if (!data.name.trim() || !data.surname.trim()) return showFormError('نام و نام خانوادگی را وارد کنید.');
    if (!validIranMobile(data.phone)) return showFormError('شماره موبایل باید با 09 شروع شود و ۱۱ رقم باشد.');
    if (!validIranMobile(data.guardianPhone)) return showFormError('شماره موبایل سرپرست معتبر نیست.');
    const age = ageFromDate(data.birthDate);
    if (age !== null && age < 0) return showFormError('تاریخ تولد نمی‌تواند در آینده باشد.');
    if (age !== null && age < 18 && !data.guardianPhone) return showFormError('برای ورزشکار زیر ۱۸ سال، شماره موبایل سرپرست الزامی است.');
    if (age !== null && age >= 18) data.guardianPhone = data.guardianPhone || '';
    data.status = data.status || 'Active';
  }
  const editId = form.dataset.editId;
  try {
    if (editId) await saveItem(type === 'athlete' ? 'athletes' : type, {...data, id: Number(editId), updatedAt: new Date().toISOString()});
    else await addItem(type === 'athlete' ? 'athletes' : type, {...data, createdAt: new Date().toISOString()});
    closeModal();
    showToast(editId ? 'اطلاعات ویرایش شد.' : 'اطلاعات با موفقیت ثبت شد.');
    if (type === 'athlete') await drawAthletes();
    else await showPage('dashboard');
  } catch (error) {
    showFormError('ذخیره اطلاعات انجام نشد. لطفاً دوباره تلاش کنید.');
  }
});

$('#modalClose').addEventListener('click', closeModal);
$('#cancelBtn').addEventListener('click', closeModal);
$('#modalLayer').addEventListener('click', event => { if (event.target === $('#modalLayer')) closeModal(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('#modalLayer').hidden) closeModal(); });
document.addEventListener('click', event => {
  const nav = event.target.closest('[data-go]');
  if (nav) showPage(nav.dataset.go);
});
document.querySelectorAll('.nav-item').forEach(button => button.addEventListener('click', () => showPage(button.dataset.page)));
$('#menuToggle').addEventListener('click', () => {
  const sidebar = $('.sidebar');
  sidebar.classList.toggle('open');
  $('#menuToggle').setAttribute('aria-expanded', String(sidebar.classList.contains('open')));
});
function updateConnectionStatus() {
  $('#connectionText').textContent = navigator.onLine ? 'حالت محلی' : 'بدون اینترنت';
}
window.addEventListener('online', updateConnectionStatus);
window.addEventListener('offline', updateConnectionStatus);

(async function startApp() {
  try {
    await openDB();
    updateConnectionStatus();
    await renderDashboard();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  } catch (error) {
    console.error(error);
    alert('پایگاه داده محلی باز نشد. لطفاً صفحه را در Safari به‌روز و دوباره باز کنید.');
  }
})();
