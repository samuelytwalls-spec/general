// Small localStorage-backed store for preferences, favorites and recents.
const KEY = 'toolshed:';
export function get(k, dflt) { try { const v = localStorage.getItem(KEY + k); return v == null ? dflt : JSON.parse(v); } catch { return dflt; } }
export function set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* storage full or disabled */ } }
export function clear() { Object.keys(localStorage).filter(k => k.startsWith(KEY)).forEach(k => localStorage.removeItem(k)); }
export const favs = () => get('favs', []);
export const isFav = id => favs().includes(id);
export function toggleFav(id) { const f = favs(); set('favs', f.includes(id) ? f.filter(x => x !== id) : [id, ...f]); }
export const recents = () => get('recents', []);
export function addRecent(id) { set('recents', [id, ...recents().filter(x => x !== id)].slice(0, 24)); }
