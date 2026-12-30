import { TYPES } from './classify.js';
import { CollectError, collect, parseLink } from './collect.js';
import { SECTIONS, download, duration as length, summarize } from './export.js';
import { GOOGLE_CLIENT_ID } from './config.js';
import { createSheet, loadGoogle } from './google.js';
import { buildSpreadsheet, copyTable } from './sheet.js';
import * as store from './store.js';

const $ = id => document.getElementById(id);
const state = { run: null, channel: null, section: null, type: null, sort: 'published', desc: true, busy: false, cancel: false };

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
const compact = n => n == null || n < 10000 ? num(n == null ? n : Math.round(n)) : new Intl.NumberFormat('ko-KR', { notation: 'compact', maximumFractionDigits: 1, useGrouping: 'always' }).format(n);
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
  show(run);
  await history().catch(() => {});
};
function setBusy(busy) {
  state.busy = busy; state.cancel = false;
  $('submit').disabled = $('new-run').disabled = busy; $('progress').hidden = !busy;
}
$('cancel').onclick = () => { state.cancel = true; $('progress-text').textContent = '중지하는 중…'; };

function show(run) {
  state.channel = state.section = state.type = null;
  $('search').value = '';
  editName(false);
  state.run = run && { ...run, items: store.withNotes(run.items) };
  message(run?.errors.join('\n'));
  render();
  markCurrent();
}
const dot = d => d.replaceAll('-', '.');
const period = r => `${dot(r.start)} ~ ${dot(r.start.slice(0, 4) === r.end.slice(0, 4) ? r.end.slice(5) : r.end)}`;
const when = iso => new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const channels = r => [...new Set([...r.profiles.map(p => p.name), ...r.items.map(i => i.channel)])];
const autoName = r => channels(r).join(', ') || '채널';
const names = r => r.title || autoName(r);
const SHORT = { youtube_long: '롱폼', youtube_short: '숏폼', instagram_reels: '릴스' };

async function history() {
  const runs = await store.listRuns();
  $('first-time').hidden = !!store.settings().youtube_api_key;
  $('history').replaceChildren(...runs.map(r => {
    const counts = Object.keys(SHORT).map(s => [SHORT[s], r.items.filter(i => i.section === s).length]).filter(c => c[1]);
    return el('li', {}, el('button', { value: r.id, onclick: () => open(r.id) },
      el('b', {}, names(r)), el('span', {}, period(r)),
      el('span', {}, counts.map(([k, n]) => `${k} ${n}개`).join(', ') || '영상 없음'), el('span', {}, `${when(r.created)} 수집`)));
  }));
  if (!runs.length) $('history').append(el('li', { className: 'no-history' }, '아직 수집한 기록이 없습니다.'));
  markCurrent();
  return runs;
}
function markCurrent() {
  for (const b of $('history').querySelectorAll('button')) b.setAttribute('aria-current', Number(b.value) === state.run?.id);
}
async function open(id) {
  if (state.busy) return message('수집이 끝난 뒤에 볼 수 있습니다.');
  try { show(await store.getRun(id)); window.scrollTo(0, 0); } catch (err) { message(err.message); }
}
// 기록 이름 바꾸기. 비워서 저장하면 채널 이름으로 돌아간다.
function editName(on) {
  $('name-form').hidden = !on;
  $('name-view').hidden = on;
  if (!on) return;
  $('name-input').value = names(state.run);
  $('name-input').placeholder = autoName(state.run);
  $('name-input').select();
}
$('rename').onclick = () => editName(true);
$('name-cancel').onclick = () => { editName(false); $('rename').focus(); };
$('name-input').onkeydown = e => { if (e.key === 'Escape') $('name-cancel').click(); };
$('name-form').onsubmit = async e => {
  e.preventDefault();
  const typed = $('name-input').value.trim(), title = typed === autoName(state.run) ? '' : typed;
  try {
    await store.renameRun(state.run.id, title);
    state.run.title = title;
    $('run-title').textContent = names(state.run);
    editName(false); $('rename').focus();
    await history();
  } catch (err) { message(err.message); }
};
$('new-run').onclick = () => { show(null); $('links').focus(); };
$('delete').onclick = async () => {
  if (!confirm('이 수집 기록을 지울까요? 직접 적은 유형과 특이사항은 남습니다.')) return;
  try {
    if (state.run.id != null) await store.deleteRun(state.run.id);
    show(null); await history();
  } catch (err) { message(err.message); }
};
$('export').onclick = async () => {
  $('export').disabled = true;
  const run = state.run;
  try { await download({ ...run, name: state.channel || names(run), items: scoped(), profiles: run.profiles.filter(p => !state.channel || p.name === state.channel) }); } catch (err) { message(err.message); }
  $('export').disabled = false;
};

// 구글 시트
function openSheet() {
  const all = state.run.items, now = visible(), mine = scoped();
  $('sheet-scope').replaceChildren(
    ...(state.channel ? [el('option', { value: 'channel' }, `${state.channel} 채널 전체 (${mine.length}개)`)] : []),
    el('option', { value: 'all' }, `이 기록 전체 (${all.length}개)`),
    el('option', { value: 'now' }, `지금 보는 목록만 (${SECTIONS[state.section][0]} ${now.length}개)`));
  $('sheet-status').hidden = true;
  $('sheet').showModal();
  if (GOOGLE_CLIENT_ID) loadGoogle().catch(e => sheetStatus(e.message));
}
function sheetStatus(...content) { $('sheet-status').hidden = false; $('sheet-status').replaceChildren(...content); }
function sheetItems() {
  const scope = $('sheet-scope').value;
  if (scope === 'now') return visible();
  const items = scope === 'channel' ? scoped() : state.run.items;
  return Object.keys(SECTIONS).flatMap(s => items.filter(i => i.section === s));
}
const newTab = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);

async function copyToSheet(openAfter) {
  const items = sheetItems();
  try {
    await copyTable(items);
    sheetStatus(`${items.length}개를 복사했습니다. 시트에서 Ctrl+V를 누르세요. `, newTab('https://sheets.new', '새 시트 열기'));
    if (openAfter) window.open('https://sheets.new', '_blank', 'noopener');
  } catch { sheetStatus('복사하지 못했습니다. 브라우저 주소창 옆에서 클립보드 사용을 허용하고 다시 눌러 주세요.'); }
}
async function makeSheet() {
  const items = sheetItems(), run = state.run;
  $('make-sheet').disabled = true;
  sheetStatus('구글 시트를 만드는 중입니다. 로그인 창이 뜨면 계정을 골라 주세요.');
  try {
    const url = await createSheet(GOOGLE_CLIENT_ID, buildSpreadsheet(`${$('sheet-scope').value !== 'all' && state.channel || names(run)} ${period(run)}`, items));
    sheetStatus(`내 구글 드라이브에 ${items.length}개를 담은 시트를 만들었습니다. `, newTab(safeUrl(url), '만든 시트 열기'));
  } catch (e) { sheetStatus(e.message); }
  $('make-sheet').disabled = false;
}
for (const node of document.querySelectorAll('[data-sheet]')) node.hidden = (node.dataset.sheet === 'login') !== !!GOOGLE_CLIENT_ID;
$('open-sheet').onclick = openSheet;
$('close-sheet').onclick = () => $('sheet').close();
$('copy-only').onclick = () => copyToSheet(false);
$('copy-open').onclick = () => copyToSheet(true);
$('make-sheet').onclick = makeSheet;

// 기록 화면
const COLUMNS = [
  ['콘텐츠', 'title', 'l'], ['업로드', 'published'], ['길이', 'duration', '', 'youtube'], ['유형', 'type', 'l'],
  ['조회수', 'views'], ['좋아요', 'likes'], ['댓글', 'comments'], ['리포스트', 'reposts', '', 'instagram'], ['특이사항', null, 'l'],
];
const scoped = () => state.run.items.filter(i => !state.channel || i.channel === state.channel);
const inSection = () => scoped().filter(i => i.section === state.section);
function visible() {
  const q = $('search').value.trim().toLowerCase(), key = state.sort, dir = state.desc ? -1 : 1;
  return inSection().filter(i => (!state.type || i.type === state.type) && (!q || i.title.toLowerCase().includes(q)))
    .sort((a, b) => {
      if (a[key] == null || b[key] == null) return (a[key] == null) - (b[key] == null);
      return dir * (typeof a[key] === 'number' ? a[key] - b[key] : a[key].localeCompare(b[key], 'ko'));
    });
}

function render() {
  const run = state.run;
  $('collect').hidden = !!run;
  $('result').hidden = !run;
  if (!run) { delete document.body.dataset.section; return; }
  const present = Object.keys(SECTIONS).filter(s => scoped().some(i => i.section === s));
  if (!present.includes(state.section)) state.section = present[0] || null;
  document.body.dataset.section = state.section || '';
  $('result').classList.toggle('no-items', !present.length);
  $('open-sheet').disabled = !present.length;
  $('rename').hidden = run.id == null;
  renderChannels();

  $('run-title').textContent = names(run);
  $('run-period').textContent = `${period(run)} 영상, ${when(run.created)}에 수집`;
  $('profiles').replaceChildren(...run.profiles.filter(p => !state.channel || p.name === state.channel).map(p => el('p', {}, el('b', {}, p.handle),
    ...[[p.platform === 'youtube' ? '구독자' : '팔로워', compact(p.followers), p.followers],
      [p.platform === 'youtube' ? '동영상' : '게시물', num(p.posts), p.posts], ['총 조회수', compact(p.total_views), p.total_views]]
      .filter(x => x[2] != null).map(([k, v]) => el('span', {}, `${k} ${v}`)))));
  $('tabs').replaceChildren(...present.map(s => {
    const b = el('button', { role: 'tab', onclick: () => { state.section = s; state.type = null; render(); } },
      SECTIONS[s][0], el('span', {}, scoped().filter(i => i.section === s).length));
    b.setAttribute('aria-selected', s === state.section);
    return b;
  }));
  renderSummary(); renderTypes(); renderTable();
}

// 채널이 둘 이상이면 골라 볼 수 있다. 고르면 탭, 요약, 그래프, 목록이 모두 그 채널만 보인다.
function renderChannels() {
  const run = state.run, list = channels(run);
  $('channels').hidden = list.length < 2;
  $('channels').replaceChildren(...[null, ...list].map(c => {
    const b = el('button', { onclick: () => {
      state.channel = c; state.type = null; $('search').value = '';
      render();
      $('channels').querySelector('[aria-pressed=true]').focus();
    } }, c || '모든 채널', el('span', {}, run.items.filter(i => !c || i.channel === c).length));
    b.setAttribute('aria-pressed', state.channel === c);
    return b;
  }));
}

function renderSummary() {
  const known = inSection().filter(i => i.views != null), total = known.reduce((a, i) => a + i.views, 0);
  const best = known.reduce((a, i) => !a || i.views > a.views ? i : a, null);
  $('summary').replaceChildren(...[
    ['총 조회수', compact(known.length ? total : null)], ['영상당 평균', compact(known.length ? total / known.length : null)],
    ['가장 많이 본 영상', best && el('button', { className: 'link', onclick: () => jump(best) }, `${best.title}`), best && compact(best.views)],
  ].filter(x => x[1]).map(([k, v, extra]) => el('div', {}, el('dt', {}, k), el('dd', {}, v, extra ? el('span', {}, extra) : null))));
}

function renderTypes() {
  const items = inSection(), groups = summarize(items);
  if (state.type && !groups.some(g => g[0] === state.type)) state.type = null;
  const button = (value, name, count, avg) => {
    const b = el('button', { onclick: () => { state.type = value; renderTypes(); renderTable(); } },
      el('b', {}, name), ` ${count}개`, el('small', {}, `평균 ${compact(avg)}`));
    b.setAttribute('aria-pressed', state.type === value);
    return b;
  };
  const known = items.filter(i => i.views != null);
  $('types').replaceChildren(
    button(null, '전체', items.length, known.length ? known.reduce((a, i) => a + i.views, 0) / known.length : null),
    ...groups.map(([name, count, avg]) => button(name, name, count, avg)));
}

function renderBars(shown) {
  const items = inSection().sort((a, b) => a.published.localeCompare(b.published));
  const max = Math.max(1, ...items.map(i => i.views || 0)), on = new Set(shown);
  $('bars').replaceChildren(...items.map(i => {
    const fill = el('i'); fill.style.height = `${Math.max(2, (i.views || 0) / max * 100)}%`;
    return el('span', { className: on.has(i) ? '' : 'off', title: `${dot(i.published)}  ${i.title}\n조회수 ${num(i.views)}`, onclick: () => jump(i) }, fill);
  }));
  $('axis-start').textContent = items.length ? dot(items[0].published) : '';
  $('axis-end').textContent = items.length > 1 ? dot(items.at(-1).published) : '';
}
function jump(item) {
  if (!visible().includes(item)) { state.type = null; $('search').value = ''; renderTypes(); renderTable(); }
  const tr = [...$('rows').children].find(r => r.dataset.id === item.id);
  tr.scrollIntoView({ block: 'center' });
  $('rows').querySelector('.found')?.classList.remove('found');
  tr.classList.add('found');
}

function sortBy(key, desc) { state.sort = key; state.desc = desc; renderTable(); }
$('sort').onchange = e => sortBy(e.target.value, true);

function renderTable() {
  const platform = (state.section || '').split('_')[0];
  const cols = COLUMNS.filter(c => !c[3] || c[3] === platform);
  $('head').replaceChildren(...cols.map(([label, key, cls]) => {
    const th = el('th', { className: cls || '', scope: 'col' });
    if (!key) { th.append(el('span', {}, label)); return th; }
    const active = state.sort === key;
    if (active) th.setAttribute('aria-sort', state.desc ? 'descending' : 'ascending');
    th.append(el('button', { onclick: () => sortBy(key, active ? !state.desc : !['title', 'type'].includes(key)) },
      label + (active ? (state.desc ? ' ↓' : ' ↑') : '')));
    return th;
  }));
  $('sort').value = state.desc ? state.sort : '';

  const list = visible(), all = inSection();
  const many = new Set(all.map(i => i.channel)).size > 1;
  $('rows').replaceChildren(...list.map(i => row(i, platform, many)));
  renderBars(list);
  $('none').hidden = list.length > 0;
  $('none').textContent = all.length ? '조건에 맞는 영상이 없습니다.' : '이 기간에 올라온 영상이 없습니다. 기간을 넓혀 다시 수집해 보세요.';
}

function row(i, platform, many) {
  const url = safeUrl(i.url);
  const link = (props, kid) => el(url ? 'a' : 'span', url ? { ...props, href: url, target: '_blank', rel: 'noopener' } : props, kid);
  const img = safeUrl(i.thumbnail) && el('img', { src: i.thumbnail, alt: '', loading: 'lazy', onerror: e => { e.target.style.visibility = 'hidden'; } });
  const type = el('select', { className: i.auto ? 'auto' : '', title: i.auto ? '제목으로 추정한 유형입니다' : '', ariaLabel: '유형' },
    ...TYPES.map(t => el('option', { value: t }, t)));
  type.value = i.type;
  type.onchange = () => { if (save(i, 'type', type.value)) i.auto = false; renderTypes(); renderTable(); };
  const note = el('input', { value: i.note, ariaLabel: '특이사항', placeholder: '메모 추가', maxLength: 1000 });
  note.onchange = () => save(i, 'note', note.value);
  const stat = (label, value, cls = '') => el('td', { className: cls, 'data-label': label, title: num(value) }, compact(value));
  const tr = el('tr', {},
    el('td', { className: 'l content' }, el('div', { className: 'title' }, img || null,
      el('div', {}, link({ title: i.title }, i.title), many ? el('small', {}, i.channel) : null))),
    el('td', { className: 'date' }, dot(i.published)),
    ...(platform === 'youtube' ? [el('td', { className: 'length' }, duration(i.duration))] : []),
    el('td', { className: 'l type' }, type),
    stat('조회수', i.views, 'views'), stat('좋아요', i.likes), stat('댓글', i.comments),
    ...(platform === 'instagram' ? [stat('리포스트', i.reposts)] : []),
    el('td', { className: 'l note' }, note));
  tr.dataset.id = i.id;
  return tr;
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
  $('first-time').hidden = !!store.settings().youtube_api_key;
  $('settings').close();
};

preset(7);
history().then(runs => runs.length && show(runs[0])).catch(e => message(e.message));
