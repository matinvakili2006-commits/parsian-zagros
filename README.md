# PARSIAN ZAGROS Club Manager

A mobile-first, offline-first club management application. The complete application interface is in English (left-to-right). Dates are entered manually in the Jalali calendar using `YYYY/MM/DD`; Persian and Arabic numerals are accepted and normalized.

## Included sections

- **Dashboard:** athlete, training, performance and attendance summaries, plus upcoming sessions
- **Athletes:** profiles, search, active/inactive filters, edit and delete
- **Training Plans:** session date, group, sport, training focus, duration, location and status
- **Training Calendar:** combined view of training plans and club events
- **Performance Records:** athlete-linked test results and progress history
- **Attendance:** athlete-linked attendance for each session
- **Exercise Library:** reusable technique, endurance, strength, speed and recovery entries
- **Media Library:** external links and local image, video or PDF attachments (up to 5 MB each)
- **Content Assistant:** editable template-based drafts for Instagram and Telegram, with Persian, English or bilingual output
- **Poster Studio:** editable text layout and PNG export
- **Reports & Export:** CSV export for each data section and full JSON backup / restore
- **Settings & Backup:** local record counts and storage information

## Dates

Enter dates manually in Jalali format, for example `1405/09/07`. The app validates month lengths and leap-year Esfand dates. It accepts Persian and Arabic digits as well as Latin digits. Dates stored by the earlier version as ISO Gregorian dates (`YYYY-MM-DD`) are converted to Jalali for display and editing when possible.

## Data storage and compatibility

The application stores data in IndexedDB in the current browser on the current device. It does not include user accounts, cloud synchronization or automatic transfer between devices.

The database name remains `parsian-zagros-db`. Database version 2 adds the `attendance`, `exercises`, `media` and `contentDrafts` stores. The existing `athletes`, `plans`, `records` and `activities` stores are retained; the upgrade does not delete or recreate existing stores.

Download a full JSON backup regularly. Restoring a backup merges records by ID; a matching ID is replaced, while records not present in the backup remain in the database. Download a current backup before restoring. A JSON backup is required to move local media attachments to another device.

CSV reports contain record fields and metadata; the binary data of local media attachments is intentionally not embedded in CSV files. Use the full JSON backup to preserve attachments. Formula-like text is neutralized in CSV exports to reduce spreadsheet formula-injection risk.

## Content Assistant limitations

The Content Assistant uses built-in offline templates. It is not connected to an AI service and does not publish to Instagram or Telegram. Review every generated draft and add only verified dates, prices, contact details and club information before publishing.

## Offline use and privacy

The service worker caches this application and its same-origin assets. Athlete details, contact numbers, attendance, records, drafts and media remain in the browser on this device. There is no login or cloud backup. Do not use a shared or public device for private club records, and do not clear browser site data unless a backup exists.

## Deployment

Publish the repository root with GitHub Pages. Replace the project files in the repository root (not in an additional nested folder), commit the changes, then reload the site. The service worker uses a new cache version to replace the previous application files after it activates.
