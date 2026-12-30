// 구글 시트에 붙여 넣을 표를 만든다. 썸네일은 넣지 않는다.
import { SECTIONS, duration } from './export.js';

const COLUMNS = [
  ['구분', i => SECTIONS[i.section][0]], ['채널', i => i.channel], ['콘텐츠 제목', i => i.title],
  ['업로드 날짜', i => i.published], ['유형', i => i.type], ['조회수', i => i.views], ['좋아요', i => i.likes], ['댓글수', i => i.comments],
  ['길이', i => duration(i.duration), s => s.startsWith('youtube')], ['리포스트', i => i.reposts, s => s === 'instagram_reels'],
  ['링크', i => i.url], ['특이사항', i => i.note],
];
// 제목이 = 나 + 로 시작하면 시트가 수식으로 읽으므로 앞에 '를 붙여 글자로 둔다.
const cell = v => v == null ? '' : typeof v === 'number' ? String(v) : v.replace(/\s+/g, ' ').trim().replace(/^(?=[=+])/, "'");
const escape = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function buildTable(items) {
  const cols = COLUMNS.filter(([, , only]) => !only || items.some(i => only(i.section)));
  return [cols.map(c => c[0]), ...items.map(i => cols.map(c => cell(c[1](i))))];
}
export function toHtml([head, ...rows]) {
  const row = (tag, style, cells) => `<tr>${cells.map(c => `<${tag}${style}>${escape(c)}</${tag}>`).join('')}</tr>`;
  return `<table>${row('th', ' style="background-color:#274b7f;color:#ffffff;font-weight:bold"', head)}${rows.map(r => row('td', '', r)).join('')}</table>`;
}
export const toText = rows => rows.map(r => r.join('\t')).join('\n');

export function copyTable(items) {
  const rows = buildTable(items), blob = (type, text) => new Blob([text], { type });
  return navigator.clipboard.write([new ClipboardItem({ 'text/html': blob('text/html', toHtml(rows)), 'text/plain': blob('text/plain', toText(rows)) })]);
}
