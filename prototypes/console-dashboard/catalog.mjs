const base = 'https://13thoni.com';

// Descriptions explain the current app/game, not the artwork on its cover.
export const catalog = [
  {
    id:'kowan-drift', title:'Kōwan Drift', kind:'game', genre:'Arcade drifting',
    description:'An endless drift game with a chase camera and a garage of tuner cars. Slide through industrial roads, keep clear of the barriers, and try to beat your best run. Pick and customize your car before heading back out.',
    href:base+'/thumb-drift/',
    art:'incoming/kowan-drift/trailer-mile15-deep-drift/kowan-drift-mile15-nightjar-shift.png',
    video:'incoming/kowan-drift/trailer-mile15-deep-drift/kowan-drift-mile15-nightjar-shift.webm',
    videoFallback:'incoming/kowan-drift/trailer-mile15-deep-drift/kowan-drift-mile15-nightjar-shift.mp4',
    note:'Mile 15 · Deep Drift'
  },
  {
    id:'null-hand', title:'Null Hand', kind:'game', genre:'Turn-based card battler',
    description:'Overheat the other cyberdeck before it burns yours out. Play attacks, cool your own deck, and link card effects into combos. Follow Patch into the Jack Pit, choose your route, and build a hand that works together.',
    href:base+'/null-hand/', art:'incoming/null-hand/story-loop/null-hand-showcase-v3.png', video:'incoming/null-hand/story-loop/null-hand-showcase-v3.webm', poster:'incoming/null-hand/story-loop/null-hand-showcase-v3.png', mediaPinned:true, note:'Character showcase · Actual NULL HAND gameplay'
  },
  {
    id:'retake', title:'Retake', kind:'game', genre:'Skate filming',
    description:'You ride the board behind the camera while Jules skates. Scout three spots, pick a trick, then steer and aim to film the run-up and landing. Watch your takes back, keep the good ones, and build a tape from the clips you save.',
    href:base+'/games/retake/', art:'original/games/retake/card/retake-portrait.png', video:'original/games/retake/card/retake-portrait.webm', videoFallback:'original/games/retake/card/retake-portrait.mp4', logo:'original/games/retake/card/retake-logo.png', note:'Retake 1.3 trailer · Actual gameplay'
  },
  {
    id:'mottle', title:'Mottle', kind:'app', genre:'Dithering & image effects',
    description:'Make dithered edits from photos, GIFs and video. Choose a limited color palette, change the dither pattern, and layer in grain or distortion. Preview the result as you work, then export a still image or an animated edit.',
    href:base+'/MOTTLE/', art:'assets/mottle-raingirl.gif', note:'RAINGIRL · Made with Mottle'
  },
  {
    id:'pixel-forge', title:'Pixel Forge', kind:'app', genre:'Pixel art & animation',
    description:'Draw sprites and animate them one frame at a time. Work with a pixel grid, palette and onion-skin preview, or import an image to work from. Export individual PNGs or a sprite sheet with JSON frame data, and save the project to edit later.',
    href:base+'/PIXEL-FORGE/', art:'assets/pixel-forge.gif', note:'Original editable demo · Draft artwork'
  },
  {
    id:'glyphshift', title:'Glyphshift', kind:'app', genre:'ASCII art & motion',
    description:'Rebuild images and video out of letters and symbols. Use a character set or supply your own text, then adjust the glyph size, colors and layout. Add motion and glitch effects, and export a PNG frame or a WebM animation.',
    href:base+'/GLYPHSHIFT/', art:'assets/glyphshift-aw-skull.png', note:'AW Skull 1 · Made with Glyphshift'
  },
  {
    id:'waterway', title:'Waterway Workbook', kind:'project', genre:'Fishing journal & private map',
    description:'Record fishing trips, catch photos, bait and notes in one journal—even on days you catch nothing. Revisit session times and saved weather, find your own locations on a private map, and browse the regional species guide. Community sharing keeps exact fishing locations private.',
    href:'https://waterwayworkbook.com/', art:'assets/waterway-river.png', note:'Original Waterway Workbook home artwork'
  }
];
