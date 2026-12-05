export const BLOCKED_SCORE_TAG_MESSAGE = "Choose a different tag for the public leaderboard.";

const blockedScoreTags = new Set([
  "NIGGA", "NIGGR", "NIGG", "NIGAS", "NIGA", "NIGGER",
  "CHINK", "COON", "KOON", "GOOK", "KIKE", "KIKES", "PIKEY", "SPIC", "SPIK", "SPICK",
  "FAG", "FAGS", "FAGG", "FAGGT", "FAGOT", "FAGT", "FAGET", "FAGGOT",
  "DYKE", "DYKES", "HOMO", "HOMOS", "TRANY", "TRNNY", "TRANNY",
  "NAZI", "NAZIS", "KKK", "HITLR",
  "PENIS", "DICK", "DICKS", "COCK", "COCKS", "CUNT", "CUNTS", "CLIT",
  "FUCK", "FUCKS", "FUK", "FUCC", "SHIT", "SHITS", "BITCH",
  "SLUT", "SLUTS", "WHORE", "PUSSY", "CUM", "JIZZ", "RAPE", "RAPES", "RAPED",
]);

const maskedScoreTags = new Set([
  "NGGA", "NGGR", "FGG", "FGGT", "FGOT", "KKE",
  "PNIS", "DCK", "FCK", "SHT", "CNT", "BTCH",
]);

const scoreTagGlyphs = {
  "0": "O", "2": "Z", "3": "E", "4": "A", "5": "S", "6": "G",
  "7": "T", "8": "B", "9": "G", "!": "I", "@": "A", "+": "T", "#": "H",
};

/** @param {unknown} tag */
export function isBlockedScoreTag(tag) {
  if (typeof tag !== "string") return false;
  const text = tag.toUpperCase();
  const hasMask = /[ .*+?_-]/.test(text);
  const blocked = value => blockedScoreTags.has(value) || (hasMask && maskedScoreTags.has(value));
  for (const candidate of [text, text.replace(/^[^A-Z]+|[^A-Z]+$/g, "")]) {
    const plain = candidate.replace(/[^A-Z]/g, "");
    if (blocked(plain)) return true;
    // Match the whole tag after folding common score-keypad substitutions.
    for (const one of ["I", "L"]) {
      const folded = candidate.replace(/[0-9!@+#]/g, glyph => glyph === "1" ? one : scoreTagGlyphs[glyph])
        .replace(/[^A-Z]/g, "");
      if (blocked(folded)) return true;
    }
  }
  return /^F\*G[ST]?$/.test(text.trim());
}

/** @param {string} tag */
export function publicScoreTag(tag) {
  return isBlockedScoreTag(tag) ? "ANON" : tag;
}
