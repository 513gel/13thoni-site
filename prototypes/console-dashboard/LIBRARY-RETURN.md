# Game → library return contract

The user authorized Back to Library on the hosted games' main/title menus on December 3, 2026. Game owners implement their own button; Website owns deck persistence. This does not authorize publishing the dashboard redesign.

- Button: **Back to Library**, with the existing 13th Oni emblem on a readable surface. Same-tab website navigation, not `window.close()` or native quit. No overlay on active gameplay.
- The launcher adds an absolute `library` query parameter to game URLs. Preserve existing game parameters.
- Accept only root pathname `/` on `https://13thoni.com`, `https://www.13thoni.com`, or the exact local preview `http://127.0.0.1:59994`. Reject credentials, other origins/ports/paths, protocol-relative values, `javascript:` and `data:`. Invalid/missing values go to `https://13thoni.com/`. The `#deck`/layout fragment may be retained.
- Never rely solely on `history.back()` or referrer; direct game visits must work.
- Selected title, filters, normalized looping-deck phase, page scroll and preview state stay in the library origin's `sessionStorage`, key `oni-library-return-v1`. No state is sent to the game except the library URL. Snapshot is validated, expires after 24 hours, and is consumed on return. Existing favorites/custom order remain in their established localStorage keys.
- Browser-back cache restoration is handled with `pageshow`; reload/navigation restores from the saved snapshot. Storage errors must not prevent launching a game.

Reference: [library-return.mjs](library-return.mjs), [library-return.test.mjs](library-return.test.mjs). The preview's game URLs remain the public game URLs, with the explicit local library return attached during review.

Requested in the existing owner chats:

- Thumb Drift — Kōwan Drift, `/thumb-drift/`.
- Card Game — NULL HAND, `/null-hand/`.
- Retake — Playable Skate Filming Prototype — `/games/retake/`.

Those implementation requests were delivered; completion of their game exports must be verified separately. Apps' header return controls remain a separate proposed task.
