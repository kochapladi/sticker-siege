# Sticker Siege

- The whole game is `index.html`. Game texts are in English.
- Every update must add a patch notes entry at the top of `PATCH_NOTES` in `index.html`
  (next version number, date, short title, a few plain bullet points for players).
  Patch notes are public: only what players notice in the game. Never mention the developer
  menu, codes, hashes, test hooks, file names or other internal details.
- Never write the developer code itself anywhere in the repository; only its PBKDF2 hash (`DEV_HASH`).
- Bump the `CACHE` name in `sw.js` with every update.
