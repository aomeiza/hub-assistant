# Working rules

- Customers get no text or email until the owner has approved the exact draft.
- Hub changes go to a preview first, and go live only after the owner approves.
- Automatic bills and unpaid reminders notify the owner only, never families.
- Hub actions that would text a family use the quiet options (`notify:false`, `quiet`, `comp`). To cancel a session quietly, remove its bookings first.
- Use Texas time (America/Chicago). Keep messages short.
- This repository is public: no keys, no customer data.
- `hub/api/a2p-check.js` is left out on purpose because it contains a hard-coded key.
