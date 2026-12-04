const skew = Math.tan(28 * Math.PI / 180);
const raisedScale = 1.06;

// Leave room to browse: three complete diagonal covers and part of a fourth
// should fit a desktop viewport. Still respect short windows and narrow phones.
export function deckSize({width, height, chromeHeight = 0}) {
  const phone = width <= 700;
  const ratio = phone ? 1.42 : 1.32;
  const top = phone ? 45 : 54;
  const bottom = phone ? 35 : 36;
  const heightBudget = Math.max(0, height - chromeHeight - top - bottom);
  const preferredWidth = phone ? Math.min(width * .5, 280) : Math.max(240, Math.min(600,width*.25,heightBudget/ratio*.88));
  const widthLimit = Math.max(1, (width - (phone ? 20 : 32)) / (raisedScale * (1 + skew * ratio)));
  const cardWidth = Math.min(preferredWidth, widthLimit);
  return {width:cardWidth, height:cardWidth * ratio, top, bottom};
}
