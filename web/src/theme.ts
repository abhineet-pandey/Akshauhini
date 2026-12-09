export type Theme='cool'|'original'|'aurora'|'fjord'|'mist'|'light'|'warm'|'retro'|'classical'|'arcade'|'pixel'|'studio'|'cozy'|'midnight'|'rpg';
const KEY='akshauhini-theme';
/** Themes drawn by the flat 2D renderer (FlatOffice); the rest are isometric. */
export type FlatTheme='pixel'|'studio'|'cozy'|'midnight'|'rpg';
export const isFlatTheme=(t:Theme):t is FlatTheme=>['pixel','studio','cozy','midnight','rpg'].includes(t);
const THEMES:Theme[]=['cool','original','aurora','fjord','mist','light','warm','retro','classical','arcade','pixel','studio','cozy','midnight','rpg'];

/** Per-viewer display preference, not shared run state: safe to keep in localStorage. */
export function loadTheme():Theme{
  try{
    const saved=localStorage.getItem(KEY);
    return (THEMES as string[]).includes(saved??'')?saved as Theme:'cool';
  }catch{return 'cool';}
}
export function saveTheme(theme:Theme){
  try{localStorage.setItem(KEY,theme);}catch{/* private browsing or blocked storage: theme just won't persist */}
}
/** Themes with a light background; every other theme is dark. */
const LIGHT_THEMES:Theme[]=['light','mist','pixel','cozy'];
export const isLightTheme=(t:Theme)=>LIGHT_THEMES.includes(t);
/** The light theme each dark theme switches to, keeping its style: isometric themes go to Light (Aurora to the
 *  sea-glass Mist), flat ones to the flat Cozy. */
const LIGHT_PARTNER:Partial<Record<Theme,Theme>>={aurora:'mist',studio:'cozy',midnight:'cozy',rpg:'cozy'};
const DARK_DEFAULT:Partial<Record<Theme,Theme>>={light:'cool',mist:'aurora',cozy:'midnight',pixel:'midnight'};
const lightPartner=(t:Theme):Theme=>LIGHT_PARTNER[t]??'light';
const DARK_KEY='akshauhini-dark-theme';
/** The theme the light/dark switch moves to. Going light remembers the dark theme, so switching back returns to it. */
export function toggledTheme(theme:Theme):Theme{
  if(!isLightTheme(theme)){
    try{localStorage.setItem(DARK_KEY,theme);}catch{/* storage blocked: switching back uses the default pair */}
    return lightPartner(theme);
  }
  let saved:string|null=null;
  try{saved=localStorage.getItem(DARK_KEY);}catch{/* storage blocked */}
  const remembered=(THEMES as string[]).includes(saved??'')?saved as Theme:undefined;
  return remembered&&!isLightTheme(remembered)&&lightPartner(remembered)===theme?remembered:DARK_DEFAULT[theme]??'cool';
}

export function applyTheme(theme:Theme){
  if(theme==='cool')delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme=theme;
}

/** How the characters are drawn: the current smooth figures, or one of the earlier looks kept as an option. */
export type CharacterLook='smooth'|'detailed'|'original';
export const CHARACTER_LOOKS:CharacterLook[]=['smooth','detailed','original'];
const LOOK_KEY='akshauhini-character-look';
export function loadCharacterLook():CharacterLook{
  try{const saved=localStorage.getItem(LOOK_KEY);return (CHARACTER_LOOKS as string[]).includes(saved??'')?saved as CharacterLook:'smooth';}
  catch{return 'smooth';}
}
export function saveCharacterLook(look:CharacterLook){
  try{localStorage.setItem(LOOK_KEY,look);}catch{/* private browsing or blocked storage: choice just won't persist */}
}

const FINISH_KEY='akshauhini-finish-mode';
export type FinishMode='lobby'|'exit';
export function loadFinishMode():FinishMode{
  try{return localStorage.getItem(FINISH_KEY)==='exit'?'exit':'lobby';}catch{return 'lobby';}
}
export function saveFinishMode(mode:FinishMode){
  try{localStorage.setItem(FINISH_KEY,mode);}catch{/* private browsing or blocked storage: choice just won't persist */}
}

const SCALE_KEY='akshauhini-agent-scale';
export const AGENT_SCALES=[1,.85,.7,.55];

export function loadAgentScale():number{
  try{
    const saved=Number(localStorage.getItem(SCALE_KEY));
    return AGENT_SCALES.includes(saved)?saved:1;
  }catch{return 1;}
}
export function saveAgentScale(scale:number){
  try{localStorage.setItem(SCALE_KEY,String(scale));}catch{/* private browsing or blocked storage: size just won't persist */}
}
