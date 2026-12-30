// 수집 결과를 모니터 양식 모양의 엑셀로 만든다. ExcelJS는 저장할 때만 불러온다.
export const SECTIONS = {
  youtube_long: ['유튜브 롱폼', '274B7F'], youtube_short: ['유튜브 숏폼', 'A3262A'], instagram_reels: ['인스타 릴스', '7B2148'],
};
export function duration(s) {
  if (s == null) return null;
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return m ? `${m}분 ${String(r).padStart(2, '0')}초` : `${r}초`;
}
function addRow(ws, values, color) {
  const row = ws.addRow(values);
  for (let c = 1; c <= values.length; c++) {
    const cell = row.getCell(c), side = { style: 'thin', color: { argb: 'FFD5D9E0' } };
    cell.border = { top: side, left: side, bottom: side, right: side };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    if (typeof values[c - 1] === 'number') cell.numFmt = '#,##0';
    if (color) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${color}` } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    }
  }
  return row;
}
const widths = (ws, list) => list.forEach((w, i) => { ws.getColumn(i + 1).width = w; });

export function buildWorkbook(ExcelJS, run) {
  const wb = new ExcelJS.Workbook();
  let ws = wb.addWorksheet('채널 요약');
  addRow(ws, ['채널', '링크 이름', '플랫폼', '구독자/팔로워', '게시물 수', '총 조회수'], '1F2937');
  for (const p of run.profiles) addRow(ws, [p.name, p.handle, p.platform === 'youtube' ? '유튜브' : '인스타그램', p.followers, p.posts, p.total_views]);
  ws.addRow([]);
  addRow(ws, ['구분', '유형', '개수', '평균 조회수'], '1F2937');
  for (const [key, [label]] of Object.entries(SECTIONS)) {
    for (const [type, count, avg] of summarize(run.items.filter(i => i.section === key))) addRow(ws, [label, type, count, avg == null ? null : Math.round(avg)]);
  }
  widths(ws, [26, 22, 14, 16, 14, 18]);

  for (const [key, [label, color]] of Object.entries(SECTIONS)) {
    const items = run.items.filter(i => i.section === key);
    if (!items.length) continue;
    const insta = key === 'instagram_reels';
    ws = wb.addWorksheet(label, { views: [{ state: 'frozen', xSplit: 3, ySplit: 2 }] });
    ws.addRow([`${label}  |  모니터 기간: ${run.start} ~ ${run.end}`]).font = { bold: true, size: 13 };
    addRow(ws, ['번호', '채널', '콘텐츠 제목', '업로드 날짜', '유형', '조회수', '좋아요', '댓글수', insta ? '리포스트' : '길이', '링크', '특이사항'], color);
    items.forEach((i, n) => {
      const row = addRow(ws, [n + 1, i.channel, i.title, i.published.replaceAll('-', '.'), i.type, i.views, i.likes, i.comments, insta ? i.reposts : duration(i.duration), i.url ? { text: '열기', hyperlink: i.url } : null, i.note]);
      row.getCell(3).alignment = { vertical: 'middle', wrapText: true };
      row.getCell(10).font = { color: { argb: 'FF1D4ED8' }, underline: true };
    });
    ws.autoFilter = `A2:K${items.length + 2}`;
    widths(ws, [6, 18, 58, 13, 14, 13, 11, 10, 11, 8, 30]);
  }
  return wb;
}

// [유형, 개수, 평균 조회수] — 많은 순
export function summarize(items) {
  const groups = new Map();
  for (const i of items) groups.set(i.type, [...(groups.get(i.type) || []), i.views]);
  return [...groups].map(([type, views]) => {
    const known = views.filter(v => v != null);
    return [type, views.length, known.length ? known.reduce((a, b) => a + b, 0) / known.length : null];
  }).sort((a, b) => b[1] - a[1]);
}

export async function download(run) {
  if (!window.ExcelJS) await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/exceljs.min.js'; s.onload = resolve;
    s.onerror = () => { s.remove(); reject(new Error('엑셀 기능을 불러오지 못했습니다. 다시 눌러 주세요.')); };
    document.head.append(s);
  });
  const data = await buildWorkbook(window.ExcelJS, run).xlsx.writeBuffer();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `${run.name.replace(/[\\/:*?"<>|]/g, ' ').trim() || '채널모니터'}_${run.start}_${run.end}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
