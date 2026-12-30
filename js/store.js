// 모든 기록은 이 브라우저에만 저장된다. 수집 결과는 IndexedDB, 설정과 메모는 localStorage.
import { guess } from './classify.js';

const read = key => { try { return JSON.parse(localStorage.getItem(`cm.${key}`)) || {}; } catch { return {}; } };
const write = (key, value) => localStorage.setItem(`cm.${key}`, JSON.stringify(value));

export const settings = () => read('settings');
export const saveSettings = changes => write('settings', { ...settings(), ...changes });
export const clearSettings = () => localStorage.removeItem('cm.settings');

// 유형·메모는 영상 단위로 저장해서 다시 수집해도 유지된다.
export function annotate(item, field, value) {
  const notes = read('notes'), key = `${item.section}/${item.id}`;
  notes[key] = { ...notes[key], [field]: value };
  write('notes', notes);
}
export function withNotes(items) {
  const notes = read('notes');
  return items.map(i => {
    const n = notes[`${i.section}/${i.id}`] || {};
    return { ...i, type: n.type || guess(i.title), auto: !n.type, note: n.note || '' };
  });
}

let opening;
function open() {
  return opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('channel-monitor', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('runs', { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error('브라우저 저장소를 열지 못했습니다. 시크릿 모드라면 일반 창에서 열어 주세요.'));
  });
}
async function runs(mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('runs', mode), req = action(tx.objectStore('runs'));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(new Error('브라우저에 저장하지 못했습니다. 저장 공간을 확인해 주세요.'));
  });
}
export const addRun = run => runs('readwrite', s => s.add(run));
export const getRun = id => runs('readonly', s => s.get(id));
export async function renameRun(id, title) {
  const run = await getRun(id);
  return runs('readwrite', s => s.put({ ...run, title }));
}
export const deleteRun = id => runs('readwrite', s => s.delete(id));
export const listRuns = async () => (await runs('readonly', s => s.getAll())).reverse();
