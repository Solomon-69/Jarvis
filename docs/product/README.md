# Jarvis self-help documents

`jarvis-guide.md` and `jarvis-settings.md` are what Jarvis reads when someone asks about Jarvis itself
(the `product_docs` tool, `src/agent/product-docs.js`). `app/build.sh` packs this folder into the app.

- Keep each `##` section short, true and checked against the source.
- Start each section with `<!-- keywords: ... -->` (English and Chinese search words).
- Keep each file under 300 lines. No private paths, credentials or personal data.
