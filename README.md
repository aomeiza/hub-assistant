# hub-assistant

Source for the HandsFree Soccer Academy Training Hub (hub.handsfreesoccer.com) and the tools used to run it.

- `hub/`: the live Hub. Node serverless functions in `api/`, static pages in `public/`. Settings are listed in `hub/.env.example`.
- `tools/deploy.py`: uploads a folder to Vercel as a preview.
- `website/`: fixes for handsfreesoccer.com, saved as a patch and not live yet.
- `messages/`: approved message templates, without recipients.

This repository is public. Never commit keys, `.env` files, or customer names, phone numbers, emails or exports.

## Deploying

    python3 tools/deploy.py hub "what changed"

This makes a preview and writes `body.json` (ignored by git). Going live is the same request with `"target": "production"`, and needs the owner's approval.

Before going live, check that the version now live came from this repository. A version published from an older copy undoes newer work.
