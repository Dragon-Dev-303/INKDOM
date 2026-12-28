/**
 * The loading screen and the film cover the page while <html data-intro> is set:
 * "on" from the first paint, "live" once the page runs, "out" while the ink wipes it away.
 */
const EVENT = 'inkdom:intro';

/** Runs before the first paint, so the lobby never flashes up. Only when somebody opens the game itself, once per visit. */
export const INTRO_SCRIPT = `(function(){try{
var l=location,d=document.documentElement;
if(l.pathname!=='/'&&l.pathname!=='/play'||/[?&](lesson|play)=/.test(l.search)||sessionStorage.getItem('inkdom.intro'))return;
sessionStorage.setItem('inkdom.intro','1');d.dataset.intro='on';
setTimeout(function(){if(d.dataset.intro==='on')delete d.dataset.intro},15000)
}catch(e){}})()`;

export const introOn = (): boolean => !!document.documentElement.dataset.intro;
/** The page under it can rest: nobody sees it. */
export const introCovers = (): boolean => introOn() && document.documentElement.dataset.intro !== 'out';

export function setIntro(state: 'live' | 'out' | null): void {
  if (state) document.documentElement.dataset.intro = state;
  else delete document.documentElement.dataset.intro;
  window.dispatchEvent(new Event(EVENT));
}

export const watchIntro = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
