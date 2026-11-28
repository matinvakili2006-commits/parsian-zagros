/* PARSIAN ZAGROS - English UI / manually entered Jalali dates */
'use strict';

const DB_NAME = 'parsian-zagros-db';
const DB_VERSION = 1;
const STORE_NAMES = ['athletes', 'plans', 'records', 'activities'];
let db;
const $ = (selector) => document.querySelector(selector);

const PAGE_NAMES = {
  dashboard: 'Dashboard', athletes: 'Athletes', training: 'Training Plans',
  calendar: 'Training Calendar', performance: 'Performance Records', attendance: 'Attendance',
  exercises: 'Exercise Library', media: 'Media Library', poster: 'Poster Studio',
  content: 'Content Assistant', reports: 'Reports & Export', settings: 'Settings & Backup'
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
    request.onblocked = () => reject(new Error('The database is open in another tab.'));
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
    tx.onabort = () => reject(tx.error || new Error('Could not save the information.'));
  });
}
function addItem(store, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).add(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Could not add the information.'));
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
  return field('First Name', 'name', 'text', true, 'autocomplete="given-name"') +
    field('Last Name', 'surname', 'text', true, 'autocomplete="family-name"') +
    field('Mobile Number', 'phone', 'tel', false, 'inputmode="tel" placeholder="+989123456789"') +
    field('Date of Birth (Jalali)', 'birthDate', 'text', false, 'inputmode="numeric" placeholder="1405/09/07" pattern="[0-9]{4}/[0-9]{2}/[0-9]{2}"') +
    field('Guardian Mobile (required under age 18)', 'guardianPhone', 'tel', false, 'inputmode="tel" placeholder="+989123456789"') +
    selectField('Sport', 'sport', [['Kayak','Kayak'],['Canoe','Canoe'],['Canoe Polo','Canoe Polo'],['Slalom','Slalom'],['Dragon Boat','Dragon Boat'],['Other','Other']]) +
    selectField('Skill Level', 'level', [['Beginner','Beginner'],['Intermediate','Intermediate'],['Advanced','Advanced'],['Professional','Professional']]) +
    field('Training Group', 'group') +
    field('Membership Start Date (Jalali)', 'startDate', 'text', false, 'inputmode="numeric" placeholder="1405/09/07" pattern="[0-9]{4}/[0-9]{2}/[0-9]{2}"') +
    selectField('Status', 'status', [['Active','Active'],['Inactive','Inactive']]) +
    `<div class="field full"><label for="f-notes">Coach Notes</label><textarea id="f-notes" name="notes" rows="3" placeholder="Training notes and additional information"></textarea></div>`;
}
function jalaliToday() {
  try {
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
      year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const get = type => parts.find(part => part.type === type)?.value || '';
    return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')) };
  } catch {
    return null;
  }
}
function parseJalali(value) {
  const match = String(value || '').trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const maxDay = month >= 1 && month <= 6 ? 31 : month >= 7 && month <= 11 ? 30 : month === 12 ? 30 : 0;
  if (!maxDay || day < 1 || day > maxDay) return null;
  return { year, month, day };
}
function normalizeJalaliDate(value) {
  const raw = String(value || '').trim();
  if (parseJalali(raw)) {
    const p = parseJalali(raw);
    return `${p.year}/${String(p.month).padStart(2,'0')}/${String(p.day).padStart(2,'0')}`;
  }
  // Older saved records may contain a Gregorian date from the previous date picker.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const date = new Date(`${raw}T12:00:00`);
    if (!Number.isNaN(date.getTime())) {
      try {
        const parts = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
          year:'numeric', month:'2-digit', day:'2-digit'
        }).formatToParts(date);
        const get = type => parts.find(part => part.type === type)?.value || '';
        return `${get('year')}/${get('month').padStart(2,'0')}/${get('day').padStart(2,'0')}`;
      } catch { return raw; }
    }
  }
  return raw;
}
function ageFromDate(dateString) {
  const birth = parseJalali(normalizeJalaliDate(dateString));
  const today = jalaliToday();
  if (!birth || !today) return null;
  let age = today.year - birth.year;
  if (today.month < birth.month || (today.month === birth.month && today.day < birth.day)) age--;
  return age;
}
function validPhone(value) {
  if (!value) return true;
  const cleaned = value.replace(/[()\s-]/g, '');
  return /^\+?[0-9]{8,15}$/.test(cleaned);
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
      if (element && value != null) {
        element.value = (key === 'birthDate' || key === 'startDate') ? normalizeJalaliDate(value) : value;
      }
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
    <section class="welcome"><div><p class="eyebrow">PARSIAN ZAGROS</p><h2>Club Management<br><span>Training & Performance</span></h2><p class="muted">Athlete profiles and training management workspace</p></div><div class="welcome-mark">PZ<span>///</span></div></section>
    <div class="stats-grid">
      <article class="stat-card"><small>Total Athletes</small><strong>${athletes.length}</strong><span>Registered profiles</span></article>
      <article class="stat-card"><small>Training Plans</small><strong>${plans.length}</strong><span>Saved plans</span></article>
      <article class="stat-card"><small>Performance Records</small><strong>${records.length}</strong><span>Saved records</span></article>
      <article class="stat-card"><small>System Status</small><strong>Local</strong><span>Stored on this device</span></article>
    </div>
    <section class="panel"><div class="panel-head"><h3>Quick Access</h3></div><div class="quick-grid">
      <button type="button" data-go="athletes"><b>＋</b> Manage Athletes</button>
      <button type="button" data-go="training"><b>▣</b> Training Plans</button>
      <button type="button" data-go="performance"><b>↗</b> Add Performance Record</button>
      <button type="button" data-go="content"><b>✎</b> Content Assistant</button>
    </div></section>`;
}
async function renderAthletes() {
  $('#pageContent').innerHTML = `
    <div class="page-toolbar"><div><p class="eyebrow">MEMBER MANAGEMENT</p><h2 class="section-title">Athletes</h2><p class="muted">Add, search, edit and remove athlete profiles</p></div><button class="btn primary" type="button" id="addAthleteBtn">＋ Add Athlete</button></div>
    <section class="panel athlete-tools"><input id="athleteSearch" type="search" placeholder="Search name, mobile or group..." aria-label="Search athletes"><select id="athleteStatus" aria-label="Filter by status"><option value="all">All Statuses</option><option value="Active">Active</option><option value="Inactive">Inactive</option></select></section>
    <div id="athleteList" class="athlete-list" aria-live="polite"></div>`;
  $('#addAthleteBtn').addEventListener('click', () => openModal('Add Athlete', athleteFields(), 'athlete'));
  $('#athleteSearch').addEventListener('input', drawAthletes);
  $('#athleteStatus').addEventListener('change', drawAthletes);
  await drawAthletes();
}
async function drawAthletes() {
  const list = await getAll('athletes');
  const query = ($('#athleteSearch')?.value || '').trim().toLocaleLowerCase('en');
  const selectedStatus = $('#athleteStatus')?.value || 'all';
  const filtered = list.filter((athlete) => {
    const athleteStatus = athlete.status || 'Active';
    const fullName = `${athlete.name || ''} ${athlete.surname || ''}`.trim();
    const matchesQuery = [fullName, athlete.phone, athlete.group, athlete.sport].some(value => String(value || '').toLocaleLowerCase('en').includes(query));
    return (selectedStatus === 'all' || athleteStatus === selectedStatus) && matchesQuery;
  }).sort((a, b) => `${a.name || ''} ${a.surname || ''}`.localeCompare(`${b.name || ''} ${b.surname || ''}`, 'en'));

  $('#athleteList').innerHTML = filtered.length ? filtered.map(athlete => {
    const fullName = `${athlete.name || ''} ${athlete.surname || ''}`.trim() || 'Unnamed Athlete';
    const status = athlete.status || 'Active';
    return `<article class="athlete-card"><div class="athlete-card-top"><div><h3>${esc(fullName)}</h3><p>${esc(athlete.sport || 'Sport not set')} · ${esc(athlete.level || 'Level not set')}</p></div><span class="status-tag ${status === 'Active' ? 'is-active' : 'is-inactive'}">${esc(status)}</span></div>
      <div class="athlete-meta"><span>Mobile: ${esc(athlete.phone || '—')}</span><span>Group: ${esc(athlete.group || '—')}</span><span>Start: ${esc(normalizeJalaliDate(athlete.startDate) || '—')}</span></div>
      <div class="athlete-card-actions"><button type="button" class="btn secondary edit-athlete" data-id="${Number(athlete.id)}">Edit</button><button type="button" class="btn danger delete-athlete" data-id="${Number(athlete.id)}">Delete</button></div></article>`;
  }).join('') : '<section class="panel empty-state">No athletes found. Select “Add Athlete” to create the first profile.</section>';

  document.querySelectorAll('.edit-athlete').forEach(button => button.addEventListener('click', async () => {
    const athlete = (await getAll('athletes')).find(item => item.id === Number(button.dataset.id));
    if (athlete) openModal('Edit Athlete Profile', athleteFields(), 'athlete', athlete);
  }));
  document.querySelectorAll('.delete-athlete').forEach(button => button.addEventListener('click', async () => {
    const athlete = (await getAll('athletes')).find(item => item.id === Number(button.dataset.id));
    if (!athlete) return;
    const name = `${athlete.name || ''} ${athlete.surname || ''}`.trim();
    if (window.confirm(`Delete athlete "${name}"? This action cannot be undone.`)) {
      await deleteItem('athletes', athlete.id);
      showToast('Athlete profile deleted.');
      await drawAthletes();
    }
  }));
}
function renderPlaceholder(page) {
  const descriptions = {
    training: 'Training plan management will be available in a future development phase.',
    calendar: 'The training calendar will be available in a future development phase.',
    performance: 'Performance tracking and analysis will be available in a future development phase.',
    attendance: 'Attendance tracking will be available in a future development phase.',
    exercises: 'The exercise library will be available in a future development phase.',
    media: 'Media management will be available in a future development phase.',
    poster: 'The poster and story studio will be available in a future development phase.',
    content: 'The Instagram and Telegram content assistant is planned for a future development phase.',
    reports: 'Reports and data export will be available in a future development phase.',
    settings: 'Settings and backup tools will be available in a future development phase.'
  };
  $('#pageContent').innerHTML = `<section class="welcome"><div><p class="eyebrow">PARSIAN ZAGROS</p><h2>${esc(PAGE_NAMES[page])}</h2><p class="muted">${esc(descriptions[page] || 'This section is under development.')}</p></div><div class="welcome-mark">PZ<span>///</span></div></section><section class="panel" style="margin-top:14px"><p class="muted">This section is not ready for operational use yet. Please enter data only in the completed sections.</p><button class="btn primary" type="button" data-go="dashboard">Back to Dashboard</button></section>`;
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
    data.phone = (data.phone || '').replace(/[()\s-]/g, '');
    data.guardianPhone = (data.guardianPhone || '').replace(/[()\s-]/g, '');
    data.birthDate = normalizeJalaliDate(data.birthDate);
    data.startDate = normalizeJalaliDate(data.startDate);
    if (!data.name.trim() || !data.surname.trim()) return showFormError('Please enter both first and last name.');
    if (!validPhone(data.phone)) return showFormError('Enter a valid mobile number, including country code if needed.');
    if (!validPhone(data.guardianPhone)) return showFormError('The guardian mobile number is not valid.');
    if (data.birthDate && !parseJalali(data.birthDate)) return showFormError('Enter the date of birth in Jalali format: YYYY/MM/DD.');
    if (data.startDate && !parseJalali(data.startDate)) return showFormError('Enter the membership start date in Jalali format: YYYY/MM/DD.');
    const age = data.birthDate ? ageFromDate(data.birthDate) : null;
    if (age !== null && age < 0) return showFormError('Date of birth cannot be in the future.');
    if (age !== null && age < 18 && !data.guardianPhone) return showFormError('A guardian mobile number is required for athletes under 18.');
    data.status = data.status || 'Active';
  }
  const editId = form.dataset.editId;
  try {
    if (editId) await saveItem(type === 'athlete' ? 'athletes' : type, {...data, id: Number(editId), updatedAt: new Date().toISOString()});
    else await addItem(type === 'athlete' ? 'athletes' : type, {...data, createdAt: new Date().toISOString()});
    closeModal();
    showToast(editId ? 'Information updated.' : 'Information saved successfully.');
    if (type === 'athlete') await drawAthletes();
    else await showPage('dashboard');
  } catch (error) {
    showFormError('Could not save the information. Please try again.');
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
  $('#connectionText').textContent = navigator.onLine ? 'Local mode' : 'Offline';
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
    alert('The local database could not be opened. Please refresh the page and try again.');
  }
})();
