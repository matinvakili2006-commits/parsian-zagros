# PARSIAN ZAGROS — Phase 1

## Included
- Responsive mobile-first dashboard
- Black / orange / white / cyan visual system
- Offline-first local database using IndexedDB
- PWA manifest and service worker
- Initial forms: create training plan, add athlete, add performance record
- Dashboard counts, upcoming sessions and recent activity
- Navigation structure for all planned modules

## Run locally
A PWA service worker requires localhost or HTTPS. On a computer with Python installed:
1. Extract the ZIP.
2. Open a terminal in this folder.
3. Run: `python -m http.server 8000`
4. Open `http://localhost:8000` in Chrome or Edge.

For iPhone installation, publish the folder to an HTTPS host, open the URL in Safari, tap Share, then Add to Home Screen.

## Important
Data is stored in this browser on this device. Clearing browser/site data can erase it. Backup and restore UI is scheduled for a later phase; until then, do not use this as the only copy of important club records. The Google Fonts import is optional; the system fonts remain available offline.
