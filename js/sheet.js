// 구글 시트에 붙여 넣을 표를 만든다. 썸네일은 넣지 않는다.
import { SECTIONS, duration, summarize } from './export.js';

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

// ── 구글 시트 파일 만들기 (Sheets API 형식) ──
const rgb = hex => ({ red: parseInt(hex.slice(0, 2), 16) / 255, green: parseInt(hex.slice(2, 4), 16) / 255, blue: parseInt(hex.slice(4), 16) / 255 });
const WIDTH = { '콘텐츠 제목': 420, 채널: 140, 링크: 290, 특이사항: 220, 유형: 110, 구분: 110, '평균 조회수': 110 };
// 날짜는 시트의 날짜 값(1899-12-30부터 센 날수)으로 넣어야 정렬과 필터가 된다.
const serial = d => Date.parse(`${d}T00:00:00Z`) / 86400000 + 25569;

function toCell(name, v) {
  if (v == null || v === '') return {};
  if (name === '업로드 날짜') return { userEnteredValue: { numberValue: serial(v) }, userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy.mm.dd' } } };
  if (typeof v === 'number') return { userEnteredValue: { numberValue: v }, userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0' } } };
  return { userEnteredValue: { stringValue: v }, ...(name === '링크' && { userEnteredFormat: { textFormat: { link: { uri: v } } } }) };
}
function tab(sheetId, title, color, names, rows) {
  const head = names.map(n => ({ userEnteredValue: { stringValue: n }, userEnteredFormat: { backgroundColor: rgb(color), horizontalAlignment: 'CENTER', textFormat: { bold: true, foregroundColor: rgb('FFFFFF') } } }));
  const size = { rowCount: rows.length + 1, columnCount: names.length };
  return {
    properties: { sheetId, title, gridProperties: { ...size, frozenRowCount: 1 } },
    data: [{ rowData: [{ values: head }, ...rows.map(r => ({ values: r.map((v, i) => toCell(names[i], v)) }))], columnMetadata: names.map(n => ({ pixelSize: WIDTH[n] || 90 })) }],
    basicFilter: { range: { sheetId, startRowIndex: 0, endRowIndex: size.rowCount, startColumnIndex: 0, endColumnIndex: size.columnCount } },
  };
}
export function buildSpreadsheet(title, items) {
  const present = Object.keys(SECTIONS).filter(s => items.some(i => i.section === s)), of = s => items.filter(i => i.section === s);
  return {
    properties: { title, locale: 'ko_KR', timeZone: 'Asia/Seoul' },
    sheets: [
      ...present.map((s, n) => {
        const cols = COLUMNS.filter(([name, , only]) => name !== '구분' && (!only || only(s)));
        return tab(n + 1, SECTIONS[s][0], SECTIONS[s][1], cols.map(c => c[0]), of(s).map(i => cols.map(c => c[1](i))));
      }),
      tab(present.length + 1, '유형별 요약', '1F2937', ['구분', '유형', '개수', '평균 조회수'],
        present.flatMap(s => summarize(of(s)).map(([type, n, avg]) => [SECTIONS[s][0], type, n, avg == null ? null : Math.round(avg)]))),
    ],
  };
}
