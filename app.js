/* PARSIAN ZAGROS Club Manager
 * English application UI, manually entered Jalali dates, offline-first local storage.
 * Database v2 is additive: existing stores and records are retained.
 */
'use strict';

const DB_NAME = 'parsian-zagros-db';
const DB_VERSION = 2;
const STORE_NAMES = ['athletes', 'plans', 'records', 'activities', 'attendance', 'exercises', 'media', 'contentDrafts'];
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
let db;
let activePage = 'dashboard';
let lastFocusedElement = null;
let toastTimer = null;
const pageTitles = {
  dashboard: 'Dashboard', athletes: 'Athletes', training: 'Training Plans', calendar: 'Training Calendar',
  performance: 'Performance Records', attendance: 'Attendance', exercises: 'Exercise Library',
  media: 'Media Library', poster: 'Poster Studio', content: 'Content Assistant',
  reports: 'Reports & Export', settings: 'Settings & Backup'
};

/* ---------- IndexedDB ---------- */
function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('This browser does not support local database storage.'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const storeName of STORE_NAMES) {
        if (!database.objectStoreNames.contains(storeName)) {
          database.createObjectStore(storeName, { keyPath: 'id', autoIncrement: true });
        }
      }
      // No existing object store is deleted or recreated during this upgrade.
    };
    request.onsuccess = () => {
      db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('Could not open the local database.'));
    request.onblocked = () => reject(new Error('Close other PARSIAN ZAGROS tabs, then refresh this page to finish the database update.'));
  });
}
function getAll(storeName) {
  return new Promise((resolve, reject) => {
    if (!db || !db.objectStoreNames.contains(storeName)) return reject(new Error(`Storage section not found: ${storeName}`));
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error || new Error('Could not read saved information.'));
  });
}
function putItem(storeName, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not save information.'));
    tx.onabort = () => reject(tx.error || new Error('The save operation was cancelled.'));
  });
}
function addItem(storeName, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).add(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not add information.'));
    tx.onabort = () => reject(tx.error || new Error('The add operation was cancelled.'));
  });
}
function deleteItem(storeName, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(Number(id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not delete the record.'));
    tx.onabort = () => reject(tx.error || new Error('The delete operation was cancelled.'));
  });
}

/* ---------- General helpers ---------- */
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function showToast(message, isError = false) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.toggle('is-error', isError);
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}
function safeText(value, fallback = '—') {
  const str = String(value ?? '').trim();
  return str ? esc(str) : fallback;
}
function normalizeStatus(value, fallback = 'Not set') {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  const canonical = { active: 'Active', inactive: 'Inactive', planned: 'Planned', completed: 'Completed', cancelled: 'Cancelled', present: 'Present', absent: 'Absent', late: 'Late', excused: 'Excused', scheduled: 'Scheduled' };
  return canonical[raw.toLowerCase()] || raw;
}
function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}
function safeAttachmentDataUrl(value, fileType) {
  const type = String(fileType || '').toLowerCase();
  if (!(type.startsWith('image/') || type.startsWith('video/') || type === 'application/pdf')) return '';
  if (!/^(image\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|application\/pdf)$/.test(type)) return '';
  const data = String(value || '');
  const prefix = `data:${type};base64,`;
  if (!data.toLowerCase().startsWith(prefix.toLowerCase()) || data.length > 8 * 1024 * 1024) return '';
  return /^[a-z0-9+/=]+$/i.test(data.slice(prefix.length)) ? data : '';
}
function latinDigits(value) {
  return String(value ?? '').replace(/[\u06F0-\u06F9\u0660-\u0669]/g, char => {
    const code = char.charCodeAt(0);
    return String(code >= 0x06F0 && code <= 0x06F9 ? code - 0x06F0 : code - 0x0660);
  });
}
function todayJalali() {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
    year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'Asia/Tehran'
  }).formatToParts(new Date());
  const get = type => Number(parts.find(part => part.type === type)?.value || 0);
  return { year: get('year'), month: get('month'), day: get('day') };
}
const persianDateFormatter = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
  year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC'
});
const jalaliYearStarts = new Map();
function persianYearAtDay(dayNumber) {
  const date = new Date(dayNumber * 86400000 + 12 * 3600000);
  const parts = persianDateFormatter.formatToParts(date);
  return Number(parts.find(part => part.type === 'year')?.value || 0);
}
function jalaliYearStartDay(year) {
  if (jalaliYearStarts.has(year)) return jalaliYearStarts.get(year);
  // Farvardin 1 always falls between March 19 and March 22 in Gregorian years.
  let low = Math.floor(Date.UTC(year + 621, 2, 1) / 86400000);
  let high = Math.floor(Date.UTC(year + 621, 3, 15) / 86400000);
  if (persianYearAtDay(low) >= year || persianYearAtDay(high) < year) {
    throw new Error('This Jalali year is outside the supported date range.');
  }
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (persianYearAtDay(mid) >= year) high = mid;
    else low = mid;
  }
  jalaliYearStarts.set(year, high);
  return high;
}
function jalaliMonthLength(year, month) {
  if (month >= 1 && month <= 6) return 31;
  if (month >= 7 && month <= 11) return 30;
  if (month !== 12) return 0;
  const yearLength = jalaliYearStartDay(year + 1) - jalaliYearStartDay(year);
  return yearLength === 366 ? 30 : 29;
}
function parseJalali(value) {
  const match = latinDigits(value).trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1200 || year > 1600 || month < 1 || month > 12) return null;
  try {
    const maxDay = jalaliMonthLength(year, month);
    if (day < 1 || day > maxDay) return null;
    return { year, month, day, normalized: `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}` };
  } catch { return null; }
}
function normalizeJalaliDate(value) {
  const raw = latinDigits(value).trim();
  const parsed = parseJalali(raw);
  if (parsed) return parsed.normalized;
  // Convert dates saved by the former Gregorian date picker without changing the original record.
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
    const date = new Date(Date.UTC(y, m - 1, d, 12));
    if (date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d) {
      const parts = persianDateFormatter.formatToParts(date);
      const get = type => parts.find(part => part.type === type)?.value || '';
      return `${get('year')}/${String(get('month')).padStart(2, '0')}/${String(get('day')).padStart(2, '0')}`;
    }
  }
  return raw;
}
function ageFromJalaliDate(value) {
  const birth = parseJalali(normalizeJalaliDate(value));
  if (!birth) return null;
  const now = todayJalali();
  let age = now.year - birth.year;
  if (now.month < birth.month || (now.month === birth.month && now.day < birth.day)) age--;
  return age;
}
function validPhone(value) {
  if (!value) return true;
  return /^\+?[0-9]{8,15}$/.test(String(value).replace(/[()\s-]/g, ''));
}
function normalizePhone(value) { return latinDigits(value).replace(/[()\s-]/g, ''); }
function dateSortValue(value) { return normalizeJalaliDate(value).replaceAll('/', ''); }
function sortByDate(a, b, key = 'date') { return dateSortValue(a[key]).localeCompare(dateSortValue(b[key])); }
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function csvCell(value) {
  let str = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  // Prevent spreadsheet formula execution when CSV files are opened in Excel or similar tools.
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}
function toCSV(rows) {
  if (!rows.length) return '\uFEFFNo records';
  const keys = [...new Set(rows.flatMap(row => Object.keys(row)))];
  return '\uFEFF' + [keys.map(csvCell).join(','), ...rows.map(row => keys.map(key => csvCell(key === 'dataUrl' && row[key] ? '[Local attachment: see JSON backup]' : row[key])).join(','))].join('\r\n');
}
function jalaliInput(label, name, required = false) {
  return `<div class="field"><label for="f-${name}">${esc(label)}${required ? ' *' : ''}</label><input id="f-${name}" name="${name}" type="text" inputmode="numeric" autocomplete="off" placeholder="YYYY/MM/DD" pattern="[0-9]{4}/[0-9]{1,2}/[0-9]{1,2}" ${required ? 'required' : ''}><small class="field-hint">Enter manually in Jalali format (example: 1405/09/07).</small></div>`;
}
function textInput(label, name, options = {}) {
  const type = options.type || 'text';
  const required = options.required ? 'required' : '';
  const attrs = [options.placeholder ? `placeholder="${esc(options.placeholder)}"` : '', options.min != null ? `min="${options.min}"` : '', options.max != null ? `max="${options.max}"` : '', options.step != null ? `step="${options.step}"` : '', options.inputmode ? `inputmode="${options.inputmode}"` : '', options.accept ? `accept="${esc(options.accept)}"` : ''].filter(Boolean).join(' ');
  return `<div class="field ${options.full ? 'full' : ''}"><label for="f-${name}">${esc(label)}${options.required ? ' *' : ''}</label><input id="f-${name}" name="${name}" type="${type}" ${required} ${attrs}></div>`;
}
function textArea(label, name, placeholder = '', full = true) {
  return `<div class="field ${full ? 'full' : ''}"><label for="f-${name}">${esc(label)}</label><textarea id="f-${name}" name="${name}" rows="3" ${placeholder ? `placeholder="${esc(placeholder)}"` : ''}></textarea></div>`;
}
function selectInput(label, name, options, required = false) {
  return `<div class="field"><label for="f-${name}">${esc(label)}${required ? ' *' : ''}</label><select id="f-${name}" name="${name}" ${required ? 'required' : ''}>${options.map(([value, title]) => `<option value="${esc(value)}">${esc(title)}</option>`).join('')}</select></div>`;
}
function statusPill(status) {
  const lower = normalizeStatus(status, '').toLowerCase();
  const cls = ['active', 'present', 'completed', 'planned'].includes(lower) ? 'is-active' : ['inactive', 'absent', 'cancelled'].includes(lower) ? 'is-inactive' : '';
  return `<span class="status-tag ${cls}">${safeText(status, 'Not set')}</span>`;
}
function listShell(eyebrow, title, description, addText = 'Add New') {
  return `<div class="page-toolbar"><div><p class="eyebrow">${esc(eyebrow)}</p><h2 class="section-title">${esc(title)}</h2><p class="muted">${esc(description)}</p></div><button class="btn primary" type="button" data-action="add">＋ ${esc(addText)}</button></div><section class="panel list-tools"><input id="listSearch" class="filter-control" type="search" placeholder="Search records..." aria-label="Search records"></section><div id="recordList" class="list-stack" aria-live="polite"></div>`;
}
function dataCard(store, record, title, subtitle, details = [], tag = '') {
  const meta = details.map(line => `<span>${line}</span>`).join('');
  return `<article class="data-card"><div class="data-card-head"><div class="data-card-main"><h3>${title}</h3><p>${subtitle}</p></div>${tag}</div>${meta ? `<div class="card-meta">${meta}</div>` : ''}<div class="card-actions"><button class="btn secondary" type="button" data-action="edit" data-store="${store}" data-id="${Number(record.id)}">Edit</button><button class="btn danger" type="button" data-action="delete" data-store="${store}" data-id="${Number(record.id)}">Delete</button></div></article>`;
}
function legacyAthleteName(athlete) {
  const first = String(athlete.name || '').trim();
  const last = String(athlete.surname || '').trim();
  if (last || !first) return { first, last };
  const parts = first.split(/\s+/);
  if (parts.length < 2) return { first, last: '' };
  return { first: parts.shift(), last: parts.join(' ') };
}
function athleteFullName(athlete) {
  const { first, last } = legacyAthleteName(athlete);
  return `${first} ${last}`.trim() || 'Unnamed Athlete';
}
function athleteOptions(athletes, selected = '') {
  return [['', 'Select an athlete'], ...athletes.map(a => [String(a.id), athleteFullName(a)])];
}
function buildAthleteFields() {
  return textInput('First Name', 'name', { required: true, placeholder: 'First name' }) +
    textInput('Last Name', 'surname', { required: true, placeholder: 'Last name' }) +
    textInput('Mobile Number', 'phone', { type: 'tel', inputmode: 'tel', placeholder: '+989123456789' }) +
    jalaliInput('Date of Birth', 'birthDate') +
    textInput('Guardian Mobile (required under age 18)', 'guardianPhone', { type: 'tel', inputmode: 'tel', placeholder: '+989123456789' }) +
    selectInput('Sport', 'sport', [['Kayak','Kayak'],['Canoe','Canoe'],['Canoe Polo','Canoe Polo'],['Slalom','Slalom'],['Dragon Boat','Dragon Boat'],['Other','Other']]) +
    selectInput('Skill Level', 'level', [['Beginner','Beginner'],['Intermediate','Intermediate'],['Advanced','Advanced'],['Professional','Professional']]) +
    textInput('Training Group', 'group', { placeholder: 'e.g. Senior Team' }) +
    jalaliInput('Membership Start Date', 'startDate') +
    selectInput('Status', 'status', [['Active','Active'],['Inactive','Inactive']]) +
    textArea('Coach Notes', 'notes', 'Training notes and additional information');
}
function buildPlanFields() {
  return textInput('Plan Title', 'title', { required: true, placeholder: 'e.g. Endurance Session' }) +
    jalaliInput('Training Date', 'date', true) +
    textInput('Training Group', 'group', { placeholder: 'Group name' }) +
    selectInput('Sport', 'sport', [['Kayak','Kayak'],['Canoe','Canoe'],['Canoe Polo','Canoe Polo'],['Slalom','Slalom'],['Dragon Boat','Dragon Boat'],['General','General']]) +
    textInput('Training Focus', 'focus', { placeholder: 'Technique, endurance, strength...' }) +
    textInput('Duration (minutes)', 'duration', { type: 'number', min: 1, max: 1440, inputmode: 'numeric' }) +
    textInput('Location', 'location', { placeholder: 'Training location' }) +
    selectInput('Status', 'status', [['Planned','Planned'],['Completed','Completed'],['Cancelled','Cancelled']]) +
    textArea('Session Details', 'notes', 'Warm-up, main set, cool-down and coach notes');
}
function buildActivityFields() {
  return textInput('Event Title', 'title', { required: true }) + jalaliInput('Event Date', 'date', true) +
    textInput('Start Time', 'startTime', { placeholder: '08:00' }) + textInput('End Time', 'endTime', { placeholder: '09:30' }) +
    selectInput('Event Type', 'type', [['Training','Training'],['Competition','Competition'],['Meeting','Meeting'],['Other','Other']]) +
    textInput('Location', 'location') + textArea('Notes', 'notes');
}
async function buildPerformanceFields() {
  const athletes = await getAll('athletes');
  return selectInput('Athlete', 'athleteId', athleteOptions(athletes), true) + jalaliInput('Record Date', 'date', true) +
    selectInput('Sport', 'sport', [['Kayak','Kayak'],['Canoe','Canoe'],['Canoe Polo','Canoe Polo'],['Slalom','Slalom'],['Dragon Boat','Dragon Boat'],['Other','Other']]) +
    textInput('Test / Event', 'testName', { required: true, placeholder: 'e.g. 200 m sprint' }) +
    textInput('Result', 'value', { required: true, placeholder: 'e.g. 42.8' }) + textInput('Unit', 'unit', { placeholder: 'seconds, meters, points...' }) +
    textArea('Notes', 'notes');
}
async function buildAttendanceFields() {
  const athletes = await getAll('athletes');
  return jalaliInput('Session Date', 'date', true) + selectInput('Athlete', 'athleteId', athleteOptions(athletes), true) +
    textInput('Session / Group', 'session', { placeholder: 'Session name or group' }) +
    selectInput('Attendance Status', 'status', [['Present','Present'],['Absent','Absent'],['Late','Late'],['Excused','Excused']]) + textArea('Notes', 'notes');
}
function buildExerciseFields() {
  return textInput('Exercise Name', 'name', { required: true }) +
    selectInput('Sport', 'sport', [['Kayak','Kayak'],['Canoe','Canoe'],['Canoe Polo','Canoe Polo'],['Slalom','Slalom'],['Dragon Boat','Dragon Boat'],['General','General']]) +
    selectInput('Category', 'category', [['Warm-up','Warm-up'],['Technique','Technique'],['Endurance','Endurance'],['Strength','Strength'],['Speed','Speed'],['Recovery','Recovery']]) +
    selectInput('Skill Level', 'level', [['Beginner','Beginner'],['Intermediate','Intermediate'],['Advanced','Advanced'],['Professional','Professional']]) +
    textInput('Equipment', 'equipment', { placeholder: 'Paddle, ergometer, resistance band...' }) +
    textInput('Sets', 'sets', { type: 'number', min: 1, max: 100 }) + textInput('Repetitions', 'reps', { placeholder: 'e.g. 8 x 100 m' }) +
    textInput('Duration (minutes)', 'duration', { type: 'number', min: 1, max: 1440 }) + textArea('Instructions', 'instructions');
}
function buildMediaFields() {
  return textInput('Title', 'title', { required: true }) +
    selectInput('Media Type', 'type', [['Image','Image'],['Video','Video'],['Document','Document'],['Link','Link']]) +
    textInput('Web Link (optional)', 'url', { type: 'url', placeholder: 'https://...' }) +
    textInput('Attach a File (optional, max 5 MB)', 'assetFile', { type: 'file', accept: 'image/*,video/*,application/pdf' }) +
    textInput('Tags', 'tags', { placeholder: 'training, competition, club...' }) + textArea('Description', 'description');
}
function buildCalendarList() {
  return `<div class="page-toolbar"><div><p class="eyebrow">SCHEDULE</p><h2 class="section-title">Training Calendar</h2><p class="muted">View training plans and manually added club events.</p></div><div class="toolbar-actions"><button class="btn secondary" type="button" data-action="add-plan">＋ Add Training Plan</button><button class="btn primary" type="button" data-action="add-activity">＋ Add Event</button></div></div><section class="panel list-tools"><input id="calendarSearch" class="filter-control" type="search" placeholder="Search date, title, group or location..." aria-label="Search calendar"></section><div id="calendarList" class="list-stack" aria-live="polite"></div>`;
}

/* ---------- Dialog and form handling ---------- */
async function openEditor(store, type, title, record = null) {
  const builders = {
    athlete: buildAthleteFields, plan: buildPlanFields, activity: buildActivityFields,
    performance: buildPerformanceFields, attendance: buildAttendanceFields,
    exercise: buildExerciseFields, media: buildMediaFields
  };
  const builder = builders[type];
  if (!builder) return;
  lastFocusedElement = document.activeElement;
  const form = $('#quickForm');
  form.reset();
  $('#modalTitle').textContent = title;
  $('#formFields').innerHTML = await builder();
  form.dataset.type = type;
  form.dataset.store = store;
  form.dataset.editId = record?.id != null ? String(record.id) : '';
  $('#formMessage').hidden = true;
  if (record) {
    const values = { ...record };
    if (type === 'athlete') {
      const parts = legacyAthleteName(record);
      values.name = parts.first;
      values.surname = parts.last;
      values.birthDate = normalizeJalaliDate(record.birthDate);
      values.startDate = normalizeJalaliDate(record.startDate);
    }
    if (['plan', 'activity', 'performance', 'attendance'].includes(type)) values.date = normalizeJalaliDate(record.date);
    if (values.status) {
      const knownStatuses = ['active', 'inactive', 'planned', 'completed', 'cancelled', 'present', 'absent', 'late', 'excused'];
      const lowerStatus = String(values.status).toLowerCase();
      if (knownStatuses.includes(lowerStatus)) values.status = lowerStatus[0].toUpperCase() + lowerStatus.slice(1);
    }
    if (type === 'performance' && !values.athleteId && values.athlete) {
      const athletes = await getAll('athletes');
      const match = athletes.find(a => athleteFullName(a) === String(values.athlete).trim());
      if (match) values.athleteId = match.id;
    }
    for (const [key, value] of Object.entries(values)) {
      const control = form.elements.namedItem(key);
      if (control && value != null && control.type !== 'file') control.value = String(value);
    }
  } else if (type === 'athlete') {
    form.elements.namedItem('status').value = 'Active';
  } else if (type === 'plan') {
    form.elements.namedItem('status').value = 'Planned';
  }
  $('#modalLayer').hidden = false;
  document.body.classList.add('modal-open');
  const first = $('#formFields input:not([type=file]), #formFields select, #formFields textarea');
  first?.focus();
}
function closeModal() {
  const form = $('#quickForm');
  $('#modalLayer').hidden = true;
  document.body.classList.remove('modal-open');
  form.reset();
  form.dataset.editId = '';
  form.dataset.store = '';
  form.dataset.type = '';
  $('#formMessage').hidden = true;
  lastFocusedElement?.focus?.();
}
function showFormError(message) {
  const box = $('#formMessage');
  box.textContent = message;
  box.hidden = false;
}
async function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}
function validateFormData(type, data) {
  const requiredByType = {
    athlete: ['name', 'surname'], plan: ['title', 'date'], activity: ['title', 'date'],
    performance: ['athleteId', 'date', 'testName', 'value'], attendance: ['date', 'athleteId'],
    exercise: ['name'], media: ['title']
  };
  for (const key of requiredByType[type] || []) {
    if (!String(data[key] ?? '').trim()) return 'Please complete all required fields.';
  }
  if (type === 'athlete') {
    data.phone = normalizePhone(data.phone);
    data.guardianPhone = normalizePhone(data.guardianPhone);
    if (!String(data.name || '').trim() || !String(data.surname || '').trim()) return 'Please enter both first and last name.';
    if (!validPhone(data.phone)) return 'Enter a valid mobile number (8 to 15 digits, optional + country code).';
    if (!validPhone(data.guardianPhone)) return 'The guardian mobile number is not valid.';
    for (const key of ['birthDate', 'startDate']) {
      if (data[key]) {
        const parsed = parseJalali(data[key]);
        if (!parsed) return `${key === 'birthDate' ? 'Date of birth' : 'Membership start date'} must be a valid Jalali date in YYYY/MM/DD format.`;
        data[key] = parsed.normalized;
      }
    }
    const age = data.birthDate ? ageFromJalaliDate(data.birthDate) : null;
    if (age !== null && age < 0) return 'Date of birth cannot be in the future.';
    if (age !== null && age < 18 && !data.guardianPhone) return 'A guardian mobile number is required for athletes under 18.';
  }
  const dateFields = { plan: ['date'], activity: ['date'], performance: ['date'], attendance: ['date'] }[type] || [];
  for (const key of dateFields) {
    const parsed = parseJalali(data[key]);
    if (!parsed) return 'Enter a valid Jalali date in YYYY/MM/DD format (example: 1405/09/07).';
    data[key] = parsed.normalized;
  }
  if (type === 'performance') {
    data.athleteId = Number(data.athleteId);
    if (!data.athleteId) return 'Select an athlete for this performance record.';
  }
  if (type === 'attendance') {
    data.athleteId = Number(data.athleteId);
    if (!data.athleteId) return 'Select an athlete for this attendance record.';
  }
  if (type === 'media' && data.url && !/^https?:\/\//i.test(data.url)) return 'Enter a valid web link beginning with http:// or https://.';
  return '';
}
async function submitEditor(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const invalidControl = form.querySelector(':invalid');
  if (invalidControl) {
    showFormError(invalidControl.validationMessage || 'Please check required fields and formats.');
    invalidControl.focus();
    return;
  }
  const type = form.dataset.type;
  const store = form.dataset.store;
  const editId = form.dataset.editId;
  const data = Object.fromEntries(new FormData(form).entries());
  const error = validateFormData(type, data);
  if (error) return showFormError(error);
  try {
    if (type === 'media') {
      const file = form.elements.namedItem('assetFile')?.files?.[0];
      if (file) {
        if (file.size > 5 * 1024 * 1024) return showFormError('The selected file is larger than 5 MB.');
        data.fileName = file.name;
        data.fileType = file.type;
        data.dataUrl = await fileToDataURL(file);
      } else if (editId) {
        const previous = (await getAll(store)).find(item => item.id === Number(editId));
        if (previous?.dataUrl) {
          data.dataUrl = previous.dataUrl;
          data.fileName = previous.fileName;
          data.fileType = previous.fileType;
        }
      }
    }
    const previous = editId ? (await getAll(store)).find(item => item.id === Number(editId)) : null;
    const item = {
      ...(previous || {}),
      ...data,
      ...(editId ? { id: Number(editId), updatedAt: new Date().toISOString() } : { createdAt: new Date().toISOString() })
    };
    delete item.assetFile;
    if (!editId && type !== 'athlete' && type !== 'plan' && type !== 'activity' && type !== 'performance' && type !== 'attendance' && type !== 'exercise' && type !== 'media') {
      throw new Error('Unsupported record type.');
    }
    if (editId) await putItem(store, item); else await addItem(store, item);
    closeModal();
    showToast(editId ? 'Record updated successfully.' : 'Record saved successfully.');
    await showPage(activePage);
  } catch (err) {
    console.error(err);
    showFormError(err?.message || 'Could not save the information. Please try again.');
  }
}

/* ---------- Rendering: dashboard and records ---------- */
async function renderDashboard() {
  const [athletes, plans, records, attendance] = await Promise.all([
    getAll('athletes'), getAll('plans'), getAll('records'), getAll('attendance')
  ]);
  const today = todayJalali();
  const todayKey = `${today.year}${String(today.month).padStart(2, '0')}${String(today.day).padStart(2, '0')}`;
  const upcoming = plans.filter(p => normalizeStatus(p.status, 'Planned') !== 'Cancelled' && dateSortValue(p.date) >= todayKey).sort(sortByDate).slice(0, 5);
  const activeAthletes = athletes.filter(a => normalizeStatus(a.status, 'Active') === 'Active').length;
  const recentRecords = records.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 4);
  $('#pageContent').innerHTML = `
    <section class="welcome"><div><p class="eyebrow">PARSIAN ZAGROS</p><h2>Club Management<br><span>Training & Performance</span></h2><p class="muted">A practical workspace for athletes, training sessions and club operations.</p></div><div class="welcome-mark" aria-hidden="true">PZ<span>///</span></div></section>
    <div class="stats-grid">
      <article class="stat-card"><small>Active Athletes</small><strong>${activeAthletes}</strong><span>${athletes.length} total profiles</span></article>
      <article class="stat-card"><small>Training Plans</small><strong>${plans.length}</strong><span>${plans.filter(p => normalizeStatus(p.status, 'Planned') === 'Planned').length} planned</span></article>
      <article class="stat-card"><small>Performance Records</small><strong>${records.length}</strong><span>Saved test results</span></article>
      <article class="stat-card"><small>Attendance Entries</small><strong>${attendance.length}</strong><span>Saved attendance records</span></article>
    </div>
    <div class="dashboard-grid">
      <section class="panel"><div class="panel-head"><h3>Quick Access</h3></div><div class="quick-grid">
        <button type="button" data-go="athletes"><b>＋</b> Manage Athletes</button>
        <button type="button" data-go="training"><b>▣</b> Training Plans</button>
        <button type="button" data-go="attendance"><b>✓</b> Record Attendance</button>
        <button type="button" data-go="content"><b>✎</b> Create Social Content</button>
      </div></section>
      <section class="panel"><div class="panel-head"><h3>Upcoming Training</h3><button class="text-btn" type="button" data-go="calendar">Open Calendar →</button></div>
        ${upcoming.length ? upcoming.map(p => `<div class="session-row"><span><b>${safeText(p.title)}</b><br><small>${safeText(p.group, 'No group')}</small></span><small>${safeText(normalizeJalaliDate(p.date))}</small></div>`).join('') : '<p class="empty-state">No upcoming training plans. Add your first session from Training Plans.</p>'}
      </section>
      <section class="panel"><div class="panel-head"><h3>Recent Performance</h3><button class="text-btn" type="button" data-go="performance">View Records →</button></div>
        ${recentRecords.length ? recentRecords.map(r => `<div class="session-row"><span>${safeText(r.testName)}<br><small>${safeText(r.value)} ${safeText(r.unit, '')}</small></span><small>${safeText(normalizeJalaliDate(r.date))}</small></div>`).join('') : '<p class="empty-state">No performance records have been saved yet.</p>'}
      </section>
      <section class="panel"><div class="panel-head"><h3>Local Data</h3></div><p class="muted">Your information is stored in this browser on this device. Use Settings & Backup regularly to download a backup and move data between devices.</p><button class="btn secondary" type="button" data-go="settings">Open Backup Settings</button></section>
    </div>`;
}
async function renderAthletes() {
  $('#pageContent').innerHTML = listShell('MEMBER MANAGEMENT', 'Athletes', 'Create and maintain athlete profiles.', 'Add Athlete') + `<section class="panel filter-row"><select id="statusFilter" class="filter-control" aria-label="Filter athletes by status"><option value="all">All Statuses</option><option value="Active">Active</option><option value="Inactive">Inactive</option></select></section>`;
  $('#listSearch').addEventListener('input', drawAthletes);
  $('#statusFilter').addEventListener('change', drawAthletes);
  await drawAthletes();
}
async function drawAthletes() {
  const list = await getAll('athletes');
  const query = ($('#listSearch')?.value || '').trim().toLocaleLowerCase('en');
  const statusFilter = $('#statusFilter')?.value || 'all';
  const filtered = list.filter(a => {
    const status = normalizeStatus(a.status, 'Active');
    const searchable = [athleteFullName(a), a.phone, a.guardianPhone, a.group, a.sport, a.level].join(' ').toLocaleLowerCase('en');
    return searchable.includes(query) && (statusFilter === 'all' || status === statusFilter);
  }).sort((a, b) => athleteFullName(a).localeCompare(athleteFullName(b), 'en'));
  $('#recordList').innerHTML = filtered.length ? filtered.map(a => dataCard('athletes', a, safeText(athleteFullName(a)), `${safeText(a.sport, 'Sport not set')} · ${safeText(a.level, 'Level not set')}`,
    [`Mobile: ${safeText(a.phone)}`, `Group: ${safeText(a.group)}`, `Birth: ${safeText(normalizeJalaliDate(a.birthDate))}`, `Start: ${safeText(normalizeJalaliDate(a.startDate))}`], statusPill(a.status || 'Active'))).join('') : '<section class="panel empty-state">No athletes found. Use “Add Athlete” to create a profile.</section>';
}
async function renderTraining() {
  $('#pageContent').innerHTML = listShell('TRAINING MANAGEMENT', 'Training Plans', 'Create sessions, set training focus and track completion.', 'Add Training Plan');
  $('#listSearch').addEventListener('input', drawTraining);
  await drawTraining();
}
async function drawTraining() {
  const query = ($('#listSearch')?.value || '').toLocaleLowerCase('en').trim();
  const rows = (await getAll('plans')).sort(sortByDate).filter(p => [p.title,p.group,p.sport,p.focus,p.location,p.status].join(' ').toLocaleLowerCase('en').includes(query));
  $('#recordList').innerHTML = rows.length ? rows.map(p => dataCard('plans', p, safeText(p.title), `${safeText(p.sport, 'General')} · ${safeText(p.focus, 'No focus set')}`,
    [`Date: ${safeText(normalizeJalaliDate(p.date))}`, `Group: ${safeText(p.group)}`, `Duration: ${safeText(p.duration, '—')} min`, `Location: ${safeText(p.location)}`], statusPill(p.status || 'Planned'))).join('') : '<section class="panel empty-state">No training plans found. Add a plan to get started.</section>';
}
async function renderCalendar() {
  $('#pageContent').innerHTML = buildCalendarList();
  $('#calendarSearch').addEventListener('input', drawCalendar);
  await drawCalendar();
}
async function drawCalendar() {
  const [plans, events] = await Promise.all([getAll('plans'), getAll('activities')]);
  const query = ($('#calendarSearch')?.value || '').toLocaleLowerCase('en').trim();
  const rows = [
    ...plans.map(p => ({ ...p, _store: 'plans', _kind: 'Training Plan', _title: p.title })),
    ...events.map(e => ({ ...e, _store: 'activities', _kind: e.type || 'Event', _title: e.title }))
  ].filter(row => [row._title,row._kind,row.date,row.group,row.location].join(' ').toLocaleLowerCase('en').includes(query)).sort(sortByDate);
  $('#calendarList').innerHTML = rows.length ? rows.map(row => dataCard(row._store, row, safeText(row._title), `${safeText(row._kind)} · ${safeText(normalizeJalaliDate(row.date))}`,
    [`Time: ${safeText(row.startTime, 'Not set')}${row.endTime ? `–${esc(row.endTime)}` : ''}`, `Location: ${safeText(row.location)}`, `Group: ${safeText(row.group)}`], statusPill(row.status || row.type || 'Scheduled'))).join('') : '<section class="panel empty-state">No calendar items found. Add a training plan or event.</section>';
}
async function renderPerformance() {
  $('#pageContent').innerHTML = listShell('ATHLETE DEVELOPMENT', 'Performance Records', 'Track test results and athlete progress over time.', 'Add Record');
  $('#listSearch').addEventListener('input', drawPerformance);
  await drawPerformance();
}
async function drawPerformance() {
  const [rows, athletes] = await Promise.all([getAll('records'), getAll('athletes')]);
  const names = new Map(athletes.map(a => [Number(a.id), athleteFullName(a)]));
  const query = ($('#listSearch')?.value || '').toLocaleLowerCase('en').trim();
  const filtered = rows.slice().sort(sortByDate).filter(r => [names.get(Number(r.athleteId)),r.athlete,r.testName,r.sport,r.value,r.unit].join(' ').toLocaleLowerCase('en').includes(query));
  $('#recordList').innerHTML = filtered.length ? filtered.map(r => dataCard('records', r, safeText(r.testName), safeText(names.get(Number(r.athleteId)) || r.athlete || 'Athlete not found'),
    [`Date: ${safeText(normalizeJalaliDate(r.date))}`, `Sport: ${safeText(r.sport)}`, `Result: ${safeText(r.value)} ${safeText(r.unit, '')}`], '')).join('') : '<section class="panel empty-state">No performance records found.</section>';
}
async function renderAttendance() {
  $('#pageContent').innerHTML = listShell('SESSION TRACKING', 'Attendance', 'Record attendance for each athlete and training session.', 'Add Attendance');
  $('#listSearch').addEventListener('input', drawAttendance);
  await drawAttendance();
}
async function drawAttendance() {
  const [rows, athletes] = await Promise.all([getAll('attendance'), getAll('athletes')]);
  const names = new Map(athletes.map(a => [Number(a.id), athleteFullName(a)]));
  const query = ($('#listSearch')?.value || '').toLocaleLowerCase('en').trim();
  const filtered = rows.slice().sort(sortByDate).filter(r => [names.get(Number(r.athleteId)),r.session,r.status,r.notes,r.date].join(' ').toLocaleLowerCase('en').includes(query));
  $('#recordList').innerHTML = filtered.length ? filtered.map(r => dataCard('attendance', r, safeText(names.get(Number(r.athleteId)) || 'Athlete not found'), safeText(r.session, 'Training session'),
    [`Date: ${safeText(normalizeJalaliDate(r.date))}`, `Notes: ${safeText(r.notes)}`], statusPill(r.status))).join('') : '<section class="panel empty-state">No attendance records found.</section>';
}
async function renderExercises() {
  $('#pageContent').innerHTML = listShell('TRAINING RESOURCES', 'Exercise Library', 'Build a reusable library of paddling and conditioning exercises.', 'Add Exercise');
  $('#listSearch').addEventListener('input', drawExercises);
  await drawExercises();
}
async function drawExercises() {
  const query = ($('#listSearch')?.value || '').toLocaleLowerCase('en').trim();
  const rows = (await getAll('exercises')).filter(r => [r.name,r.sport,r.category,r.level,r.equipment,r.instructions].join(' ').toLocaleLowerCase('en').includes(query));
  $('#recordList').innerHTML = rows.length ? rows.map(r => dataCard('exercises', r, safeText(r.name), `${safeText(r.sport)} · ${safeText(r.category)}`,
    [`Level: ${safeText(r.level)}`, `Equipment: ${safeText(r.equipment)}`, `Sets: ${safeText(r.sets)} · Reps: ${safeText(r.reps)} · Duration: ${safeText(r.duration)} min`, safeText(r.instructions, '')], '')).join('') : '<section class="panel empty-state">Your exercise library is empty. Add your first exercise.</section>';
}
async function renderMedia() {
  $('#pageContent').innerHTML = listShell('CLUB ASSETS', 'Media Library', 'Save links and small files used for club communication.', 'Add Media') + '<p class="field-hint">Local file attachments are limited to 5 MB each and remain on this device.</p>';
  $('#listSearch').addEventListener('input', drawMedia);
  await drawMedia();
}
async function drawMedia() {
  const query = ($('#listSearch')?.value || '').toLocaleLowerCase('en').trim();
  const rows = (await getAll('media')).filter(r => [r.title,r.type,r.url,r.tags,r.description,r.fileName].join(' ').toLocaleLowerCase('en').includes(query));
  $('#recordList').innerHTML = rows.length ? rows.map(r => {
    const attachment = safeAttachmentDataUrl(r.dataUrl, r.fileType);
    const externalUrl = safeHttpUrl(r.url);
    let preview = '';
    if (attachment && String(r.fileType || '').startsWith('image/')) preview = `<img class="media-thumb" src="${esc(attachment)}" alt="${safeText(r.title)}">`;
    else if (attachment && String(r.fileType || '').startsWith('video/')) preview = '<span class="media-file-mark">VIDEO</span>';
    else if (r.fileName) preview = `<span class="media-file-mark">${safeText(r.fileType?.split('/').pop()?.toUpperCase() || 'FILE')}</span>`;
    const link = externalUrl ? `<a href="${esc(externalUrl)}" target="_blank" rel="noopener noreferrer">Open link</a>` : attachment ? `<a href="${esc(attachment)}" target="_blank" rel="noopener noreferrer" download="${esc(r.fileName || 'club-media')}">Open attached file</a>` : safeText(r.fileName || r.url, 'No file attached');
    return `<article class="data-card media-card">${preview}<div class="data-card-head"><div class="data-card-main"><h3>${safeText(r.title)}</h3><p>${safeText(r.type)}</p></div></div><div class="card-meta"><span>${link}</span><span>${safeText(r.tags)}</span></div><div class="card-actions"><button class="btn secondary" type="button" data-action="edit" data-store="media" data-id="${Number(r.id)}">Edit</button><button class="btn danger" type="button" data-action="delete" data-store="media" data-id="${Number(r.id)}">Delete</button></div></article>`;
  }).join('') : '<section class="panel empty-state">No media items found. Add a link or upload a small file.</section>';
}

/* ---------- Content Assistant ---------- */
function renderContentAssistant() {
  $('#pageContent').innerHTML = `
    <div class="page-toolbar"><div><p class="eyebrow">SOCIAL MEDIA WORKSPACE</p><h2 class="section-title">Content Assistant</h2><p class="muted">Create editable Instagram and Telegram drafts from local templates.</p></div></div>
    <section class="panel content-generator">
      <div class="form-fields">
        ${selectInput('Platform', 'platform', [['Instagram','Instagram'],['Telegram','Telegram'],['Both','Both']])}
        ${selectInput('Post Category', 'category', [['Education','Education'],['Training','Training'],['Competition','Competition'],['Coach Introduction','Coach Introduction'],['Club Introduction','Club Introduction'],['Recruitment','Recruitment']])}
        ${selectInput('Output Language', 'outputLanguage', [['Persian','Persian'],['English','English'],['Bilingual','Bilingual']])}
        ${selectInput('Tone', 'tone', [['Professional','Professional'],['Energetic','Energetic'],['Friendly','Friendly'],['Motivational','Motivational']])}
        ${textInput('Main Topic', 'topic', { required: true, placeholder: 'What should this post be about?' })}
        ${textInput('Target Audience', 'audience', { placeholder: 'e.g. beginner paddlers, athletes, parents' })}
        ${textInput('Call to Action', 'cta', { placeholder: 'e.g. Send us a message to learn more' })}
      </div>
      <div class="toolbar-actions"><button class="btn primary" type="button" data-action="generate-content">Generate Draft</button><button class="btn secondary" type="button" data-action="clear-content">Clear</button></div>
    </section>
    <section id="generatedContentPanel" class="panel generated-panel" hidden><div class="panel-head"><h3>Generated Draft</h3><div class="toolbar-actions"><button class="btn secondary" type="button" data-action="copy-content">Copy</button><button class="btn primary" type="button" data-action="save-content">Save Draft</button></div></div><textarea id="generatedContent" rows="16" dir="auto" aria-label="Generated content draft"></textarea><p class="field-hint">This is an offline template-based draft, not an AI connection. Review facts, dates and contact details before publishing. This app does not auto-publish.</p></section>
    <section class="panel saved-drafts"><div class="panel-head"><h3>Saved Drafts</h3></div><div id="draftList" class="list-stack"></div></section>`;
  drawDrafts();
}
function contentDraftText({ platform, category, outputLanguage, tone, topic, audience, cta }) {
  const topicText = String(topic || '').trim();
  const isPersian = outputLanguage === 'Persian';
  const isBilingual = outputLanguage === 'Bilingual';
  const aud = String(audience || '').trim() || (isPersian ? 'جامعه قایقرانی' : isBilingual ? 'جامعه قایقرانی / our paddling community' : 'our paddling community');
  const persianAction = String(cta || '').trim() || 'برای دریافت اطلاعات بیشتر با پارسیان زاگرس در ارتباط باشید.';
  const englishAction = String(cta || '').trim() || 'Contact PARSIAN ZAGROS for more information.';
  const persian = `ایده محتوا | پارسیان زاگرس\nموضوع: ${topicText}\nدسته‌بندی: ${category}\nمخاطب: ${aud}\nلحن: ${tone}\n\nقلاب شروع:\n«آیا تا به حال به ${topicText} فکر کرده‌اید؟»\n\nمتن پیشنهادی کپشن:\nدر این محتوا درباره ${topicText} صحبت می‌کنیم و نکته‌هایی کاربردی برای جامعه قایقرانی به اشتراک می‌گذاریم. محتوا را با مثال واقعی، تصویر مرتبط و توضیح روشن کامل کنید.\n\nسناریوی ریلز / ویدئو:\n۱. شروع: یک تصویر جذاب از موضوع یا اجرای حرکت\n۲. توضیح: نمایش نکته اصلی با توضیح کوتاه مربی\n۳. جمع‌بندی: نمایش نتیجه یا نکته آموزشی\n۴. پایان: نمایش نام پارسیان زاگرس\n\nمتن روی تصویر:\n${topicText}\n\nدعوت به اقدام:\n${persianAction}\n\nهشتگ‌های پیشنهادی:\n#پارسیان_زاگرس #قایقرانی #کایاک #کانو #ورزش\n\nایده استوری:\nیک سؤال ساده درباره ${topicText} مطرح کنید و از مخاطبان بخواهید پاسخ دهند.\n\nمتن پیشنهادی کاور:\n${topicText}`;
  const english = `CONTENT PLAN | PARSIAN ZAGROS\nTopic: ${topicText}\nCategory: ${category}\nAudience: ${aud}\nTone: ${tone}\n\nOpening Hook:\n“Have you ever thought about ${topicText}?”\n\nSuggested Instagram Caption:\nIn this post, we explore ${topicText} and share practical points for the paddling community. Add a real example, a relevant visual and a clear explanation before publishing.\n\nReel / Video Structure:\n1. Hook: Start with an engaging shot related to the topic or skill.\n2. Explain: Show the key point with a short coach explanation.\n3. Demonstrate: Include a clear example or demonstration.\n4. Close: Finish with the PARSIAN ZAGROS club name.\n\nOn-screen Text:\n${topicText}\n\nCall to Action:\n${englishAction}\n\nSuggested Hashtags:\n#ParsianZagros #Paddling #Kayak #Canoe #Sport\n\nStory Idea:\nAsk a simple question about ${topicText} and invite followers to reply.\n\nCover Text:\n${topicText}`;
  const persianTelegram = `پیام کانال تلگرام | پارسیان زاگرس\n🏆 ${topicText}\n\nدر این پیام، نکته‌های مهم درباره ${topicText} را با جامعه قایقرانی به اشتراک می‌گذاریم. پیش از انتشار، جزئیات و اطلاعات واقعی را اضافه کنید.\n\n${persianAction}`;
  const englishTelegram = `TELEGRAM MESSAGE | PARSIAN ZAGROS\n🏆 ${topicText}\n\nThis message shares practical information about ${topicText} with the paddling community. Add verified details before publishing.\n\n${englishAction}`;
  const instagramBody = isPersian ? persian : isBilingual ? `${persian}\n\n------------------------------\n\n${english}` : english;
  const telegramBody = isPersian ? persianTelegram : isBilingual ? `${persianTelegram}\n\n------------------------------\n\n${englishTelegram}` : englishTelegram;
  const instagram = `INSTAGRAM ${platform === 'Both' ? 'REEL / POST' : platform.toUpperCase()}\n${instagramBody}`;
  return platform === 'Instagram' ? instagram : platform === 'Telegram' ? telegramBody : `${instagram}\n\n================================\n\n${telegramBody}`;
}
async function drawDrafts() {
  const rows = (await getAll('contentDrafts')).sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  $('#draftList').innerHTML = rows.length ? rows.map(r => `<article class="data-card"><div class="data-card-head"><div class="data-card-main"><h3>${safeText(r.topic, 'Untitled Draft')}</h3><p>${safeText(r.platform)} · ${safeText(r.category)} · ${safeText(r.outputLanguage)}</p></div></div><div class="card-actions"><button class="btn secondary" type="button" data-action="load-draft" data-id="${Number(r.id)}">Open</button><button class="btn danger" type="button" data-action="delete" data-store="contentDrafts" data-id="${Number(r.id)}">Delete</button></div></article>`).join('') : '<p class="empty-state">No saved drafts yet.</p>';
}

/* ---------- Poster Studio ---------- */
function renderPosterStudio() {
  $('#pageContent').innerHTML = `
    <div class="page-toolbar"><div><p class="eyebrow">VISUAL CONTENT</p><h2 class="section-title">Poster Studio</h2><p class="muted">Create a simple club poster and export it as a PNG image.</p></div></div>
    <div class="poster-layout"><section class="panel"><div class="form-fields">
      ${textInput('Main Headline', 'posterTitle', { placeholder: 'Your main message', full: true })}
      ${textInput('Subtitle', 'posterSubtitle', { placeholder: 'Supporting message', full: true })}
      ${textArea('Details', 'posterDetails', 'Date, location, contact information...', true)}
      ${textInput('Call to Action', 'posterCta', { placeholder: 'Contact us today' })}
      ${textInput('Footer', 'posterFooter', { placeholder: 'PARSIAN ZAGROS · @parsianzagrosclub' })}
    </div><button class="btn primary" type="button" data-action="download-poster">Download PNG</button></section>
    <section class="poster-preview-wrap"><div id="posterPreview" class="poster-preview"><div class="poster-brand">PARSIAN <b>ZAGROS</b></div><div class="poster-rule"></div><h3 id="posterPreviewTitle">YOUR HEADLINE</h3><p id="posterPreviewSubtitle">Your subtitle goes here</p><p id="posterPreviewDetails">Add event details, date and location.</p><strong id="posterPreviewCta">CONTACT US</strong><small id="posterPreviewFooter">PARSIAN ZAGROS</small></div></section></div>`;
  ['posterTitle','posterSubtitle','posterDetails','posterCta','posterFooter'].forEach(id => $(`#${id}`).addEventListener('input', updatePosterPreview));
}
function updatePosterPreview() {
  const values = {
    posterTitle: $('#posterTitle').value || 'YOUR HEADLINE', posterSubtitle: $('#posterSubtitle').value || 'Your subtitle goes here',
    posterDetails: $('#posterDetails').value || 'Add event details, date and location.', posterCta: $('#posterCta').value || 'CONTACT US',
    posterFooter: $('#posterFooter').value || 'PARSIAN ZAGROS'
  };
  $('#posterPreviewTitle').textContent = values.posterTitle;
  $('#posterPreviewSubtitle').textContent = values.posterSubtitle;
  $('#posterPreviewDetails').textContent = values.posterDetails;
  $('#posterPreviewCta').textContent = values.posterCta;
  $('#posterPreviewFooter').textContent = values.posterFooter;
}
function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 5) {
  const rtl = /[\u0600-\u06FF]/.test(String(text || ''));
  const anchorX = rtl ? 1080 - x : x;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  const words = String(text || '').split(/\s+/);
  let line = '';
  let lines = [];
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
    else line = test;
  }
  if (line) lines.push(line);
  lines = lines.slice(0, maxLines);
  lines.forEach((entry, index) => ctx.fillText(entry, anchorX, y + index * lineHeight, maxWidth));
  return y + lines.length * lineHeight;
}
function downloadPoster() {
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return showToast('Poster export is not supported by this browser.', true);
  ctx.fillStyle = '#09090b'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ff5a00'; ctx.fillRect(0, 0, 24, canvas.height);
  ctx.save(); ctx.translate(830, 60); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#17171b'; ctx.fillRect(0, 0, 320, 1400); ctx.restore();
  ctx.textAlign = 'left'; ctx.direction = 'ltr'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 48px Arial'; ctx.fillText('PARSIAN', 90, 120);
  ctx.fillStyle = '#ff5a00'; ctx.fillText('ZAGROS', 285, 120);
  ctx.fillStyle = '#ff5a00'; ctx.fillRect(90, 175, 180, 8);
  const title = $('#posterTitle').value.trim() || 'YOUR HEADLINE';
  const subtitle = $('#posterSubtitle').value.trim();
  const details = $('#posterDetails').value.trim();
  const cta = $('#posterCta').value.trim() || 'CONTACT US';
  const footer = $('#posterFooter').value.trim() || 'PARSIAN ZAGROS';
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 82px Arial';
  let y = wrapCanvasText(ctx, title, 90, 360, 900, 105, 4) + 35;
  if (subtitle) { ctx.fillStyle = '#ff5a00'; ctx.font = 'bold 44px Arial'; y = wrapCanvasText(ctx, subtitle, 90, y, 900, 62, 3) + 45; }
  if (details) { ctx.fillStyle = '#d4d4d8'; ctx.font = '34px Arial'; y = wrapCanvasText(ctx, details, 90, y, 900, 52, 7) + 60; }
  ctx.fillStyle = '#ff5a00'; ctx.fillRect(90, Math.min(y, 1080), 900, 3);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 36px Arial'; wrapCanvasText(ctx, cta, 90, Math.min(y + 85, 1170), 900, 48, 2);
  ctx.fillStyle = '#999999'; ctx.font = '24px Arial'; wrapCanvasText(ctx, footer, 90, 1280, 900, 30, 1);
  canvas.toBlob(blob => { if (blob) downloadBlob(blob, 'parsian-zagros-poster.png'); else showToast('Could not export the poster.', true); }, 'image/png');
}

/* ---------- Reports and backups ---------- */
function renderReports() {
  $('#pageContent').innerHTML = `
    <div class="page-toolbar"><div><p class="eyebrow">DATA MANAGEMENT</p><h2 class="section-title">Reports & Export</h2><p class="muted">Download readable CSV reports or a complete JSON backup.</p></div></div>
    <section class="panel"><h3>Export a Report</h3><div class="inline-form"><select id="exportStore" class="filter-control"><option value="athletes">Athletes</option><option value="plans">Training Plans</option><option value="records">Performance Records</option><option value="attendance">Attendance</option><option value="exercises">Exercise Library</option><option value="media">Media Library</option><option value="activities">Calendar Events</option><option value="contentDrafts">Content Drafts</option></select><button class="btn primary" type="button" data-action="export-csv">Download CSV</button></div></section>
    <section class="panel"><h3>Complete Backup</h3><p class="muted">The JSON backup contains all supported records, including local media attachments (which can make the file large).</p><div class="toolbar-actions"><button class="btn primary" type="button" data-action="backup-json">Download Full Backup</button><label class="btn secondary file-button" for="restoreFile">Choose Backup to Restore</label><input id="restoreFile" type="file" accept="application/json,.json" hidden></div><p class="field-hint">Restoring merges records by ID. If an imported record has the same ID as an existing record, it replaces that record.</p></section>`;
}
async function makeBackup() {
  const data = {};
  for (const store of STORE_NAMES) data[store] = await getAll(store);
  return { app: 'PARSIAN ZAGROS Club Manager', backupVersion: 1, database: DB_NAME, exportedAt: new Date().toISOString(), stores: data };
}
async function restoreBackup(file) {
  const raw = await file.text();
  const backup = JSON.parse(raw);
  if (!backup || backup.database !== DB_NAME || !backup.stores || typeof backup.stores !== 'object') throw new Error('This file is not a valid PARSIAN ZAGROS backup.');
  // Validate every section before opening a write transaction, so malformed files cannot partially restore.
  for (const storeName of STORE_NAMES) {
    const rows = backup.stores[storeName];
    if (rows == null) continue;
    if (!Array.isArray(rows)) throw new Error(`Invalid data in backup section: ${storeName}`);
    if (rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw new Error(`Invalid record in backup section: ${storeName}`);
  }
  const tx = db.transaction(STORE_NAMES, 'readwrite');
  for (const storeName of STORE_NAMES) {
    for (const row of backup.stores[storeName] || []) {
      const copy = { ...row };
      if (copy.id != null) tx.objectStore(storeName).put(copy);
      else tx.objectStore(storeName).add(copy);
    }
  }
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('Backup restore failed.'));
    tx.onabort = () => reject(tx.error || new Error('Backup restore was cancelled.'));
  });
}
async function renderSettings() {
  const counts = {};
  for (const store of STORE_NAMES) counts[store] = (await getAll(store)).length;
  $('#pageContent').innerHTML = `
    <div class="page-toolbar"><div><p class="eyebrow">APPLICATION SETTINGS</p><h2 class="section-title">Settings & Backup</h2><p class="muted">Check local storage and protect your club records.</p></div></div>
    <section class="panel"><h3>Storage Overview</h3><div class="storage-grid">${[
      ['Athletes',counts.athletes],['Training Plans',counts.plans],['Performance Records',counts.records],['Calendar Events',counts.activities],['Attendance',counts.attendance],['Exercises',counts.exercises],['Media Items',counts.media],['Content Drafts',counts.contentDrafts]
    ].map(([label,count]) => `<div class="storage-item"><span>${label}</span><b>${count}</b></div>`).join('')}</div></section>
    <section class="panel"><h3>Application Information</h3><div class="settings-lines"><p><b>Database:</b> ${DB_NAME} (version ${DB_VERSION})</p><p><b>Storage:</b> IndexedDB in this browser</p><p><b>Date system:</b> Manually entered Jalali dates (YYYY/MM/DD)</p><p><b>Network:</b> The application works locally; records do not automatically sync to another device.</p></div><button class="btn secondary" type="button" data-go="reports">Open Reports & Backup</button></section>
    <section class="panel"><h3>Important</h3><p class="muted">Do not clear browser data or site storage unless you have downloaded a backup. A backup file is the safest way to transfer records to another browser or device.</p></section>`;
}

/* ---------- Page router ---------- */
async function showPage(page) {
  if (!pageTitles[page]) page = 'dashboard';
  activePage = page;
  $$('.nav-item').forEach(button => {
    const selected = button.dataset.page === page;
    button.classList.toggle('active', selected);
    if (selected) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  $('#pageTitle').textContent = pageTitles[page];
  closeSidebar();
  try {
    if (page === 'dashboard') await renderDashboard();
    else if (page === 'athletes') await renderAthletes();
    else if (page === 'training') await renderTraining();
    else if (page === 'calendar') await renderCalendar();
    else if (page === 'performance') await renderPerformance();
    else if (page === 'attendance') await renderAttendance();
    else if (page === 'exercises') await renderExercises();
    else if (page === 'media') await renderMedia();
    else if (page === 'poster') renderPosterStudio();
    else if (page === 'content') renderContentAssistant();
    else if (page === 'reports') renderReports();
    else if (page === 'settings') await renderSettings();
  } catch (error) {
    console.error(error);
    $('#pageContent').innerHTML = `<section class="panel error-panel"><h2>Could not load this section</h2><p>${safeText(error.message, 'An unexpected error occurred.')}</p><button class="btn secondary" type="button" data-go="dashboard">Back to Dashboard</button></section>`;
  }
}
function closeSidebar() {
  $('.sidebar').classList.remove('open');
  $('#sidebarBackdrop').hidden = true;
  $('#menuToggle').setAttribute('aria-expanded', 'false');
}
function openSidebar() {
  $('.sidebar').classList.add('open');
  $('#sidebarBackdrop').hidden = false;
  $('#menuToggle').setAttribute('aria-expanded', 'true');
}
async function handleDelete(store, id) {
  const record = (await getAll(store)).find(item => Number(item.id) === Number(id));
  if (!record) return;
  const label = store === 'athletes' ? athleteFullName(record) : (record.title || record.name || record.testName || `record #${id}`);
  let warning = `Delete “${label}”? This action cannot be undone.`;
  if (store === 'athletes') warning += ' Related attendance and performance records will remain in the database.';
  if (!window.confirm(warning)) return;
  await deleteItem(store, id);
  showToast('Record deleted.');
  await showPage(activePage);
}
async function handleAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  if (action === 'add') {
    const config = {
      athletes: ['athletes','athlete','Add Athlete'], training: ['plans','plan','Add Training Plan'],
      performance: ['records','performance','Add Performance Record'], attendance: ['attendance','attendance','Add Attendance'],
      exercises: ['exercises','exercise','Add Exercise'], media: ['media','media','Add Media']
    }[activePage];
    if (config) await openEditor(...config);
  } else if (action === 'add-plan') await openEditor('plans','plan','Add Training Plan');
  else if (action === 'add-activity') await openEditor('activities','activity','Add Calendar Event');
  else if (action === 'edit') {
    const store = button.dataset.store;
    const record = (await getAll(store)).find(item => Number(item.id) === Number(id));
    if (!record) return showToast('Record not found.', true);
    const config = {
      athletes: ['athlete','Edit Athlete Profile'], plans: ['plan','Edit Training Plan'], activities: ['activity','Edit Calendar Event'],
      records: ['performance','Edit Performance Record'], attendance: ['attendance','Edit Attendance'], exercises: ['exercise','Edit Exercise'], media: ['media','Edit Media']
    }[store];
    if (config) await openEditor(store, config[0], config[1], record);
  } else if (action === 'delete') await handleDelete(button.dataset.store, id);
  else if (action === 'generate-content') {
    const panel = $('#generatedContentPanel');
    const topic = $('#f-topic')?.value?.trim() || '';
    if (!topic) return showToast('Enter a main topic before generating a draft.', true);
    const values = Object.fromEntries(['platform','category','outputLanguage','tone','topic','audience','cta'].map(name => [name, $(`#f-${name}`).value]));
    $('#generatedContent').value = contentDraftText(values);
    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (action === 'clear-content') {
    ['platform','category','outputLanguage','tone','topic','audience','cta'].forEach(name => { const control = $(`#f-${name}`); if (control) { if (control.tagName === 'SELECT') control.selectedIndex = 0; else control.value = ''; } });
    $('#generatedContentPanel').hidden = true;
  } else if (action === 'copy-content') {
    try { await navigator.clipboard.writeText($('#generatedContent').value); showToast('Draft copied to clipboard.'); }
    catch { $('#generatedContent').select(); showToast('Select the text and copy it manually.', true); }
  } else if (action === 'save-content') {
    const text = $('#generatedContent').value.trim();
    if (!text) return;
    const values = Object.fromEntries(['platform','category','outputLanguage','tone','topic','audience','cta'].map(name => [name, $(`#f-${name}`).value]));
    await addItem('contentDrafts', { ...values, content: text, createdAt: new Date().toISOString() });
    showToast('Content draft saved.');
    await drawDrafts();
  } else if (action === 'load-draft') {
    const record = (await getAll('contentDrafts')).find(item => Number(item.id) === Number(id));
    if (!record) return;
    $('#generatedContent').value = record.content || '';
    $('#generatedContentPanel').hidden = false;
    for (const key of ['platform','category','outputLanguage','tone','topic','audience','cta']) if ($(`#f-${key}`) && record[key]) $(`#f-${key}`).value = record[key];
    $('#generatedContentPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (action === 'download-poster') downloadPoster();
  else if (action === 'export-csv') {
    const store = $('#exportStore').value;
    const rows = await getAll(store);
    downloadBlob(new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }), `parsian-zagros-${store}.csv`);
    showToast('CSV report downloaded.');
  } else if (action === 'backup-json') {
    const backup = await makeBackup();
    downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }), 'parsian-zagros-backup.json');
    showToast('Full backup downloaded.');
  } else if (action === 'reload-app') {
    location.reload();
  }
}

/* ---------- Global events and startup ---------- */
document.addEventListener('click', async event => {
  const actionButton = event.target.closest('[data-action]');
  const goButton = event.target.closest('[data-go]');
  const navButton = event.target.closest('.nav-item');
  try {
    if (actionButton) await handleAction(actionButton);
    else if (goButton) await showPage(goButton.dataset.go);
    else if (navButton) await showPage(navButton.dataset.page);
  } catch (error) {
    console.error(error);
    showToast(error.message || 'The requested action could not be completed.', true);
  }
});
$('#quickForm').addEventListener('submit', submitEditor);
$('#quickForm').addEventListener('input', event => {
  if (['birthDate', 'startDate', 'date', 'phone', 'guardianPhone'].includes(event.target.name)) {
    const normalized = latinDigits(event.target.value);
    if (normalized !== event.target.value) event.target.value = normalized;
  }
});
$('#modalClose').addEventListener('click', closeModal);
$('#cancelBtn').addEventListener('click', closeModal);
$('#modalLayer').addEventListener('click', event => { if (event.target === $('#modalLayer')) closeModal(); });
$('#menuToggle').addEventListener('click', () => $('.sidebar').classList.contains('open') ? closeSidebar() : openSidebar());
$('#sidebarBackdrop').addEventListener('click', closeSidebar);
document.addEventListener('change', async event => {
  if (event.target?.id !== 'restoreFile') return;
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  if (!window.confirm('Restore this backup? Records with matching IDs will be replaced. Download a current backup first.')) { input.value = ''; return; }
  try {
    await restoreBackup(file);
    showToast('Backup restored successfully.');
    await showPage(activePage);
  } catch (error) {
    console.error(error);
    showToast(error.message || 'Could not restore the backup.', true);
  } finally { input.value = ''; }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (!$('#modalLayer').hidden) closeModal();
    else closeSidebar();
  }
  if (event.key === 'Tab' && !$('#modalLayer').hidden) {
    const focusable = $$('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]', $('#modalLayer'));
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
function updateConnectionStatus() {
  $('#connectionText').textContent = navigator.onLine ? 'Local storage' : 'Offline';
  $('.offline-pill').classList.toggle('is-offline', !navigator.onLine);
}
window.addEventListener('online', updateConnectionStatus);
window.addEventListener('offline', updateConnectionStatus);
(async function startApp() {
  try {
    await openDB();
    updateConnectionStatus();
    await showPage('dashboard');
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Service worker registration failed:', error));
    }
  } catch (error) {
    console.error(error);
    $('#pageTitle').textContent = 'Startup Error';
    $('#pageContent').innerHTML = `<section class="panel error-panel"><h2>PARSIAN ZAGROS could not start</h2><p>${safeText(error.message)}</p><p>Close other tabs using this app, then refresh. Do not clear site data if you have records that are not backed up.</p><button class="btn primary" type="button" data-action="reload-app">Refresh Application</button></section>`;
  }
})();
