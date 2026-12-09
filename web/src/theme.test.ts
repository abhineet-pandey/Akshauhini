import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {isLightTheme,toggledTheme,Theme} from './theme';

// The unit tests run in Node, which has no localStorage: provide a small in-memory one.
const store=new Map<string,string>();
beforeEach(()=>{
  store.clear();
  (globalThis as any).localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);}};
});
afterEach(()=>{delete (globalThis as any).localStorage;});

describe('light/dark switch',()=>{
  it('pairs each dark theme with a light one in the same style',()=>{
    expect(toggledTheme('cool')).toBe('light');
    expect(toggledTheme('fjord')).toBe('light');
    expect(toggledTheme('aurora')).toBe('mist');
    expect(toggledTheme('midnight')).toBe('cozy');
    expect(toggledTheme('studio')).toBe('cozy');
  });

  it('every dark theme switches to a light one and every light theme to a dark one',()=>{
    const all:Theme[]=['cool','original','aurora','fjord','mist','light','warm','retro','classical','arcade','pixel','studio','cozy','midnight','rpg'];
    for(const t of all){store.clear();expect(isLightTheme(toggledTheme(t))).toBe(!isLightTheme(t));}
  });

  it('switching back returns to the dark theme you came from',()=>{
    expect(toggledTheme(toggledTheme('fjord'))).toBe('fjord');
    expect(toggledTheme(toggledTheme('retro'))).toBe('retro');
    expect(toggledTheme(toggledTheme('aurora'))).toBe('aurora');
  });

  it('ignores a remembered dark theme that belongs to a different light theme',()=>{
    toggledTheme('aurora');                     // remembers aurora, whose partner is mist
    expect(toggledTheme('light')).toBe('cool');  // from Light, aurora would be the wrong pair
  });

  it('still works when storage is blocked',()=>{
    delete (globalThis as any).localStorage;
    expect(toggledTheme('cool')).toBe('light');
    expect(toggledTheme('light')).toBe('cool');
  });
});
