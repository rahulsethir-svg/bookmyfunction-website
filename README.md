# Book My Function website

Static HTML/CSS/JavaScript website with dedicated customer and staff portals. No build step.

- `index.html`: existing public website and brand experience (preserved).
- `login.html`: dedicated customer phone OTP login.
- `customer-dashboard.html`: customer enquiry dashboard.
- `staff-login.html`: dedicated staff email-password login.
- `admin-login.html`: owner/manager-only admin login.
- `staff-workspace.html`: role-based team workspace.
- `assets/portal.js`: portal authentication and data workflows.
- `assets/site.js`: existing homepage request/vendor workflows.
- `assets/firebase-config.js`: Firebase web configuration (must use a registered Web App config).

## GitHub Pages
Upload the ZIP contents to the repository root, keeping folders intact. Settings > Pages > Deploy from branch > main / root.

## Required before launch
See `WEBSITE-CHANGELOG-v11.txt` and `SECURITY-CHECKLIST.txt`. In particular, use a Firebase Web App config, authorize the website domain, and review/deploy server-side Firestore rules. This package has not been tested against live Firebase.
