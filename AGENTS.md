# 13thoni.com public website

Read and refresh EMERGENCY CHAT TRANSFER.md before substantial work.

- This is the public GitHub source 513gel/13thoni-site for 13thoni.com.
- The old .openai/hosting.json identifier belongs to the separate private Hideout. Never deploy this checkout to that Sites project.
- Public production uses Cloudflare Workers Builds from GitHub main. Preserve existing games, app URLs, score storage, and private review gates.
- Dashboard publication is explicitly authorized (December 3, 2026). Publish through GitHub main / Cloudflare Workers Builds, never the private Sites ID. The chosen category treatment is the BOTTOM EDGE, superseding inner-rim B.
- Keep the original boot sequence, user-provided artwork, and lower-third title treatment. Past art is removed from the mockup's UI for now; preserve its original files.
- Every current and future cover must be full-bleed, never letterboxed. Reframe original media with CSS rather than replacing supplied artwork. Resting cards keep a small logo; on detail reveal it lifts into enlarged branding above the explanation, with no duplicate title inside the box.
- Mottle's RAINGIRL must stay upright, not rotated. Scale to full bleed and frame her right of center, facing left into the other cards. Glyphshift retains its diagonal framing.
- Popup branding uses Mottle's approved visible width as the reference. Normalize transparent logo padding, preserve aspect ratios, and fit text wordmarks to that same width; do not size by raw PNG canvas dimensions or stretch logos.
- Back to Library on GAME MAIN/TITLE MENUS is authorized. Owners implement game menus; Website implements launcher persistence. Follow prototypes/console-dashboard/LIBRARY-RETURN.md. NULL HAND's owner has published its button; Retake 1.4.1 is integrated. Kowan's owner is still working separately. Restore selected title, filters and deck position without changing favorites/order. App headers and additional pause controls remain proposed.
- Gameplay-card capture is being done in the existing Thumb Drift and Card Game chats at the user's explicit request. Their exported assets land in prototypes/console-dashboard/incoming.
- Dashboard title/media/copy now lives in prototypes/console-dashboard/catalog.mjs. Deck size is calculated by deck-layout.mjs from the available viewport, including the whole raised diagonal; keep narrow-phone fit, overlap, original artwork and saved order intact.
- Bottom 5px category edges are approved: rust games, violet apps, teal projects. Keep comparison controls out of production. Resting logos use equal alpha-cropped widths, centered in the exposed 75%; raised logos center in the complete card. Desktop covers are capped at 25vw / 600px to show roughly three full diagonals and part of a fourth; phones retain their sizing.
- scripts/prepare-library.mjs builds the public library from an explicit source/media allowlist. The Worker serves it at /. Content-hashed asset directories keep code/media versions together. Never stage all incoming captures, old generated release directories, screenshots or public/dashboard.
- Mobile: single tap selects; double-tap or swipe up on the selected card opens it. Guard against scrolling, long holds, cancelled/multi-touch gestures and ghost clicks. Ignore bubbling lostpointercapture when transferring implicit card capture to the rail; cancel only if the rail really loses capture. Keep desktop single-click and keyboard launch working.
- Never publish review captures or private projects merely because they exist in the workspace.
- The standalone woodworking shop questionnaire is unlisted/noindex and has no server submission. Keep its drafts and exports on the respondent's device; never add answers to assets, URLs, navigation or the sitemap. It must clearly tell the respondent to download JSON and send it back. A private owner inbox requires a separately configured store and owner authentication, not the shared review PIN.
