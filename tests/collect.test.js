import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { collect, parseLink, kstDate, seconds } from '../js/collect.js';
import { guess } from '../js/classify.js';
import { buildWorkbook } from '../js/export.js';
import { buildSpreadsheet, buildTable, toHtml, toText } from '../js/sheet.js';

const base = { start: '2026-12-01', end: '2026-12-30', sections: ['youtube_long', 'youtube_short'], cancelled: () => false,
  settings: { youtube_api_key: 'k', instagram_user_id: '1', instagram_token: 't' } };
const mock = fn => { globalThis.fetch = async url => { const [status, body] = fn(new URL(url)); return { ok: status < 400, json: async () => body }; }; };

test('링크', () => {
  assert.deepEqual(parseLink('https://www.youtube.com/@P1Harmonyofficial/shorts?x=1').query, { forHandle: '@P1Harmonyofficial' });
  assert.equal(parseLink('youtube.com/@%ED%95%9C%EA%B8%80').label, '@한글');
  assert.equal(parseLink('https://www.instagram.com/p1h_official/reels/').username, 'p1h_official');
  for (const bad of ['hello', 'https://evil.com/@a', 'https://instagram.com/reel/abc', 'https://youtube.com.evil.com/@a', 'https://youtube.com/watch?v=a', 'youtube.com/c/abc']) assert.throws(() => parseLink(bad));
});
test('날짜·길이·유형', () => {
  assert.equal(kstDate('2026-11-30T15:00:00Z'), '2026-12-01');
  assert.equal(kstDate('2026-11-30T14:59:00+0000'), '2026-11-30');
  assert.equal(seconds('PT1H2M3S'), 3723); assert.equal(seconds('P0D'), 0);
  assert.equal(guess("'ICE' LIVE CLIP"), '퍼포먼스'); assert.equal(guess('EP.23 | 멜로디'), '자체 예능'); assert.equal(guess('Hi...Mj'), '미분류');
});
test('유튜브: 기간을 벗어나면 멈추고 숏폼이 없어도 계속한다', async () => {
  let pages = 0;
  mock(u => {
    const p = u.searchParams;
    if (u.pathname.endsWith('channels')) return [200, { items: [{ id: 'UCabc', snippet: { title: '채널' }, statistics: { subscriberCount: '10' } }] }];
    if (u.pathname.endsWith('playlistItems')) {
      if (p.get('playlistId') === 'UUSHabc') return [404, { error: { errors: [{ reason: 'playlistNotFound' }] } }];
      pages++;
      const rows = p.get('pageToken') ? [['old', '2026-11-01T00:00:00Z']] : [['a', '2026-12-10T00:00:00Z'], ['b', '2026-11-30T15:00:00Z'], ['c', '2026-11-30T00:00:00Z']];
      return [200, { nextPageToken: 'n', items: rows.map(([videoId, videoPublishedAt]) => ({ contentDetails: { videoId, videoPublishedAt } })) }];
    }
    assert.equal(p.get('id'), 'a,b');
    return [200, { items: ['a', 'b'].map(id => ({ id, snippet: { title: id }, statistics: { viewCount: '5' }, contentDetails: { duration: 'PT9S' } })) }];
  });
  const got = [];
  const profile = await collect(parseLink('youtube.com/@a'), { ...base, report: i => got.push(i) });
  assert.equal(profile.followers, 10); assert.equal(pages, 2);
  assert.deepEqual(got.map(g => [g.published, g.views, g.likes, g.duration]), [['2026-12-10', 5, null, 9], ['2026-12-01', 5, null, 9]]);
});
test('유튜브: 잘못된 키', async () => {
  mock(() => [400, { error: { message: 'x', errors: [{ reason: 'badRequest' }], details: [{ reason: 'API_KEY_INVALID' }] } }]);
  await assert.rejects(collect(parseLink('youtube.com/@a'), base), /키가 잘못/);
});
test('인스타: 릴스만, 다음 페이지까지', async () => {
  mock(u => {
    const next = u.searchParams.get('fields').includes('.after(CUR)');
    const rows = next ? [['r2', 'REELS', '2026-10-01']] : [['r1', 'REELS', '2026-12-20'], ['p1', 'FEED', '2026-12-19']];
    return [200, { business_discovery: { username: 'abc', followers_count: 3, media: { paging: { cursors: { after: 'CUR' } },
      data: rows.map(([id, media_product_type, d]) => ({ id, media_product_type, timestamp: `${d}T10:00:00+0000`, caption: 'a\nb' })) } } }];
  });
  const got = [];
  await collect(parseLink('instagram.com/abc'), { ...base, report: i => got.push(i) });
  assert.deepEqual(got.map(g => [g.id, g.title]), [['r1', 'a b']]);
});
test('엑셀: 제목이 수식으로 바뀌지 않는다', () => {
  const ExcelJS = createRequire(import.meta.url)('../vendor/exceljs.min.js');
  const wb = buildWorkbook(ExcelJS, { ...base, profiles: [], items: [{ section: 'youtube_long', channel: 'c', title: '=1+1', published: '2026-12-01', type: '일상', views: 3, likes: null, comments: 1, duration: 65, url: 'https://x', note: '메모' }] });
  const ws = wb.getWorksheet('유튜브 롱폼');
  assert.equal(ws.getCell('C3').type, ExcelJS.ValueType.String); assert.equal(ws.getCell('I3').value, '1분 05초');
});
test('구글 시트: 썸네일 없이, 제목은 글자로', () => {
  const item = { section: 'youtube_short', channel: 'c', title: '=1+1 <b>\t"x"', published: '2026-12-01', type: '일상', views: 3, likes: null, comments: 1, duration: 9, url: 'https://x', thumbnail: 'https://img', note: '' };
  const rows = buildTable([item]);
  assert.deepEqual(rows[0], ['구분', '채널', '콘텐츠 제목', '업로드 날짜', '유형', '조회수', '좋아요', '댓글수', '길이', '링크', '특이사항']);
  assert.equal(rows[1][2], `'=1+1 <b> "x"`); assert.equal(rows[1][6], '');
  assert.ok(toHtml(rows).includes('&lt;b&gt;')); assert.ok(!toHtml(rows).includes('https://img'));
  assert.equal(toText(rows).split('\n')[1].split('\t').length, 11);
});
test('구글 시트 만들기: 종류별 탭, 날짜와 글자 값', () => {
  const item = { section: 'youtube_short', channel: 'c', title: '=1+1', published: '2026-12-30', type: '일상', views: 3, likes: null, comments: 1, duration: 9, url: 'https://x', note: '' };
  const s = buildSpreadsheet('t', [item, { ...item, section: 'youtube_long' }]);
  assert.deepEqual(s.sheets.map(x => x.properties.title), ['유튜브 롱폼', '유튜브 숏폼', '유형별 요약']);
  const cells = s.sheets[0].data[0].rowData[1].values;
  assert.equal(cells[1].userEnteredValue.stringValue, '=1+1');
  assert.equal(cells[2].userEnteredValue.numberValue, 46386); // 2026-12-30
  assert.deepEqual(cells[5], {});
});
