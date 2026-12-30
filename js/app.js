import { TYPES } from './classify.js';
import { CollectError, collect, parseLink } from './collect.js';
import { SECTIONS, download, duration as length, summarize } from './export.js';
import * as store from './store.js';

const $ = id => document.getElementById(id);
const state = { run: null, section: null, type: null, sort: 'published', desc: true, busy: false, cancel: false };

// 화면 요소를 만든다. 문자열은 항상 글자로만 들어가므로 제목에 태그가 있어도 안전하다.
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in node) node[k] = v; else node.setAttribute(k, v);
  }
  node.append(...kids.filter(k => k != null));
  return node;
}
const num = n => n == null ? '–' : n.toLocaleString('ko-KR');
const compact = n => n == null ? '–' : new Intl.NumberFormat('ko-KR', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const duration = s => length(s) ?? '–';
const safeUrl = u => /^https:\/\//.test(u || '') ? u : null;

function message(text) { $('message').textContent = text || ''; $('message').hidden = !text; }

// 기간
const iso = d => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
function markPreset(days) {
  document.querySelectorAll('#presets button').forEach(b => b.setAttribute('aria-pressed', b.dataset.days === String(days)));
}
function preset(days) {
  const end = new Date(), start = new Date();
  start.setDate(end.getDate() - days);
  $('start').value = iso(start); $('end').value = iso(end);
  markPreset(days);
}
$('presets').onclick = e => e.target.dataset.days && preset(Number(e.target.dataset.days));
$('start').oninput = $('end').oninput = () => markPreset(null);

// 수집
$('form').onsubmit = async e => {
  e.preventDefault();
  if (state.busy) return;
  message();
  const start = $('start').value, end = $('end').value;
  const sections = [...document.querySelectorAll('[name=section]:checked')].map(c => c.value);
  let targets;
  try {
    const links = [...new Set($('links').value.split(/\s+/).filter(Boolean))];
    if (!links.length) throw new CollectError('채널 링크를 넣어 주세요.');
    targets = links.map(parseLink);
    if (start > end) throw new CollectError('시작일이 종료일보다 늦습니다.');
    const needs = p => targets.some(t => t.platform === p), saved = store.settings();
    if (needs('youtube') && !sections.length) throw new CollectError('유튜브에서 모을 영상 종류를 하나 이상 골라 주세요.');
    if ((needs('youtube') && !saved.youtube_api_key) || (needs('instagram') && !(saved.instagram_user_id && saved.instagram_token))) {
      return openSettings('이 채널을 수집하려면 유튜브 API 키 또는 인스타그램 계정 ID·토큰이 필요합니다. 처음 한 번만 넣으면 됩니다.');
    }
  } catch (err) { return message(err.message); }

  const run = { created: new Date().toISOString(), start, end, profiles: [], errors: [], items: [] };
  const found = new Map();
  setBusy(true);
  for (const target of targets) {
    if (state.cancel) break;
    const show = () => { $('progress-text').textContent = `${target.label} 수집 중 · ${found.size}개 찾음`; };
    show();
    try {
      const profile = await collect(target, {
        start, end, sections, settings: store.settings(), cancelled: () => state.cancel,
        report: item => { found.set(`${item.section}/${item.id}`, item); show(); },
      });
      if (profile) run.profiles.push(profile);
    } catch (err) {
      if (!(err instanceof CollectError)) console.error(err);
      run.errors.push(`${target.label}: ${err instanceof CollectError ? err.message : '예상하지 못한 오류가 났습니다.'}`);
    }
  }
  setBusy(false);
  run.items = [...found.values()].sort((a, b) => b.published.localeCompare(a.published));
  // 아무것도 얻지 못한 실패는 기록으로 남기지 않는다.
  if (!run.items.length && !run.profiles.length) return message(run.errors.join('\n'));
  try { run.id = await store.addRun(run); } catch (err) { run.errors.push(err.message); }
  $('search').value = '';
  show(run);
  await history().catch(() => {});
};
function setBusy(busy) {
  state.busy = busy; state.cancel = false;
  $('submit').disabled = busy; $('progress').hidden = !busy;
}
$('cancel').onclick = () => { state.cancel = true; $('progress-text').textContent = '중지하는 중…'; };

function show(run) {
  state.section = state.type = null;
  state.run = run && { ...run, items: store.withNotes(run.items) };
  message(run?.errors.join('\n'));
  render();
}
async function history() {
  const runs = await store.listRuns();
  $('history').replaceChildren(el('option', { value: '' }, runs.length ? '지난 수집 기록' : '수집 기록 없음'),
    ...runs.map(r => el('option', { value: r.id }, `${r.profiles.map(p => p.name).join(', ') || '채널'} · ${r.start} ~ ${r.end} · ${r.items.length}개`)));
  $('history').value = state.run?.id ?? '';
  return runs;
}
$('history').onchange = async e => {
  if (!e.target.value) return;
  try { show(await store.getRun(Number(e.target.value))); } catch (err) { message(err.message); }
};
$('delete').onclick = async () => {
  if (!confirm('이 수집 기록을 지울까요? 직접 적은 유형과 특이사항은 남습니다.')) return;
  try {
    if (state.run.id != null) await store.deleteRun(state.run.id);
    show(null); await history();
  } catch (err) { message(err.message); }
};
$('export').onclick = async () => {
  $('export').disabled = true;
  try { await download(state.run); } catch (err) { message(err.message); }
  $('export').disabled = false;
};

// 표
const COLUMNS = [
  ['번호', null], ['콘텐츠 제목', 'title', 'l'], ['업로드', 'published'], ['유형', 'type', 'l'],
  ['조회수', 'views'], ['좋아요', 'likes'], ['댓글', 'comments'],
  ['길이', 'duration', '', 'youtube'], ['리포스트', 'reposts', '', 'instagram'], ['특이사항', null, 'l'],
];

function render() {
  const run = state.run;
  $('empty').hidden = !!run;
  $('result').hidden = !run;
  if (!run) return;
  const present = Object.keys(SECTIONS).filter(s => run.items.some(i => i.section === s));
  if (!present.includes(state.section)) state.section = present[0] || null;
  document.body.dataset.section = state.section || '';

  $('profiles').replaceChildren(...run.profiles.map(p => el('div', { className: 'profile' },
    el('b', {}, p.name), ' ', el('span', {}, p.handle === p.name ? '' : p.handle),
    el('dl', {}, ...[[p.platform === 'youtube' ? '구독자' : '팔로워', p.followers],
      [p.platform === 'youtube' ? '동영상' : '게시물', p.posts], ['총 조회수', p.total_views]]
      .filter(x => x[1] != null).map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, (k === '동영상' || k === '게시물') ? num(v) : compact(v))))))));
  $('tabs').replaceChildren(...present.map(s => {
    const b = el('button', { role: 'tab', onclick: () => { state.section = s; state.type = null; render(); } },
      `${SECTIONS[s][0]} ${run.items.filter(i => i.section === s).length}`);
    b.setAttribute('aria-selected', s === state.section);
    return b;
  }));
  renderTypes(); renderTable();
}

function renderTypes() {
  const groups = summarize(state.run.items.filter(i => i.section === state.section));
  if (state.type && !groups.some(g => g[0] === state.type)) state.type = null;
  $('types').replaceChildren(...groups.map(([name, count, avg]) => {
    const b = el('button', { onclick: () => { state.type = state.type === name ? null : name; renderTypes(); renderTable(); } },
      el('b', {}, name), `${count}개`, el('small', {}, `평균 조회수 ${compact(avg)}`));
    b.setAttribute('aria-pressed', state.type === name);
    return b;
  }));
}

function renderTable() {
  const platform = (state.section || '').split('_')[0];
  const cols = COLUMNS.filter(c => !c[3] || c[3] === platform);
  $('head').replaceChildren(...cols.map(([label, key, cls]) => {
    const th = el('th', { className: cls || '', scope: 'col' });
    if (!key) { th.append(el('span', {}, label)); return th; }
    const active = state.sort === key;
    if (active) th.setAttribute('aria-sort', state.desc ? 'descending' : 'ascending');
    th.append(el('button', { onclick: () => {
      state.desc = active ? !state.desc : !['title', 'type'].includes(key);
      state.sort = key; renderTable();
    } }, label + (active ? (state.desc ? ' ↓' : ' ↑') : '')));
    return th;
  }));

  const inSection = state.run.items.filter(i => i.section === state.section);
  const max = Math.max(1, ...inSection.map(i => i.views || 0));
  const q = $('search').value.trim().toLowerCase();
  const list = inSection.filter(i => (!state.type || i.type === state.type) && (!q || i.title.toLowerCase().includes(q)));
  const key = state.sort, dir = state.desc ? -1 : 1;
  list.sort((a, b) => {
    if (a[key] == null || b[key] == null) return (a[key] == null) - (b[key] == null);
    return dir * (typeof a[key] === 'number' ? a[key] - b[key] : a[key].localeCompare(b[key], 'ko'));
  });
  const many = new Set(inSection.map(i => i.channel)).size > 1;
  $('rows').replaceChildren(...list.map((i, n) => row(i, n, max, platform, many)));
  $('none').hidden = list.length > 0;
  $('none').textContent = inSection.length ? '조건에 맞는 영상이 없습니다.' : '이 기간에 올라온 영상을 찾지 못했습니다. 기간을 넓혀 보세요.';
}

function row(i, n, max, platform, many) {
  const img = safeUrl(i.thumbnail) && el('img', { src: i.thumbnail, alt: '', loading: 'lazy', onerror: e => { e.target.style.visibility = 'hidden'; } });
  const link = el('a', { title: i.title, target: '_blank', rel: 'noopener' }, i.title);
  if (safeUrl(i.url)) link.href = i.url;
  const bar = el('i'); bar.style.width = `${(i.views || 0) / max * 100}%`;
  const type = el('select', { className: i.auto ? 'auto' : '', title: i.auto ? '제목으로 추정한 유형입니다' : '', ariaLabel: '유형' },
    ...TYPES.map(t => el('option', { value: t }, t)));
  type.value = i.type;
  type.onchange = () => { if (save(i, 'type', type.value)) i.auto = false; renderTypes(); renderTable(); };
  const note = el('input', { value: i.note, ariaLabel: '특이사항', placeholder: '메모', maxLength: 1000 });
  note.onchange = () => save(i, 'note', note.value);
  return el('tr', {},
    el('td', {}, n + 1),
    el('td', { className: 'l' }, el('div', { className: 'title' }, img || null, el('div', {}, link, many ? el('small', {}, i.channel) : null))),
    el('td', {}, i.published.replaceAll('-', '.')),
    el('td', { className: 'l' }, type),
    el('td', { className: 'views' }, num(i.views), bar),
    el('td', {}, num(i.likes)), el('td', {}, num(i.comments)),
    el('td', {}, platform === 'youtube' ? duration(i.duration) : num(i.reposts)),
    el('td', { className: 'l' }, note));
}

function save(item, field, value) {
  try { store.annotate(item, field, value); } catch { message('저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.'); return false; }
  item[field] = value;
  return true;
}
$('search').oninput = renderTable;

// 설정
function openSettings(reason) {
  const f = $('settings-form'), saved = store.settings();
  f.reset();
  $('settings-error').textContent = reason || ''; $('settings-error').hidden = !reason;
  for (const input of f.querySelectorAll('input')) input.placeholder = saved[input.name] ? '저장됨' : '';
  $('settings').showModal();
}
$('open-settings').onclick = $('empty-settings').onclick = () => openSettings();
$('close-settings').onclick = () => $('settings').close();
$('clear-settings').onclick = () => {
  if (confirm('이 브라우저에 저장된 키와 토큰을 지울까요?')) { store.clearSettings(); $('settings').close(); }
};
$('settings-form').onsubmit = e => {
  e.preventDefault();
  const changes = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
  const error = changes.instagram_user_id && !/^\d+$/.test(changes.instagram_user_id) && '인스타그램 계정 ID는 숫자입니다.';
  if (error) { $('settings-error').textContent = error; $('settings-error').hidden = false; return; }
  store.saveSettings(changes);
  $('settings').close();
};

preset(7);
history().then(runs => runs.length && (show(runs[0]), $('history').value = runs[0].id)).catch(e => message(e.message));
