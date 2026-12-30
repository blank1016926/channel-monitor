// 채널 링크 해석과 수집. 브라우저가 유튜브·인스타그램의 공식 API를 직접 부른다.
export class CollectError extends Error {}

export function parseLink(raw) {
  const bad = new CollectError(`채널 링크가 아닙니다: ${raw} — youtube.com/@이름 또는 instagram.com/이름 형식으로 넣어 주세요.`);
  let host, parts;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    host = url.hostname;
    parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch { throw bad; }
  const [first, second] = parts;
  if (/^(www\.|m\.)?youtube\.com$/.test(host) && first) {
    if (/^@[^\s/?#&%]+$/.test(first)) return { platform: 'youtube', label: first, query: { forHandle: first } };
    if (first === 'channel' && /^UC[\w-]{22}$/.test(second)) return { platform: 'youtube', label: second, query: { id: second } };
    if (first === 'user' && second) return { platform: 'youtube', label: second, query: { forUsername: second } };
    if (first === 'c') throw new CollectError('youtube.com/c/ 링크는 찾을 수 없습니다. 채널 화면에 보이는 @이름 링크를 넣어 주세요.');
  }
  const reserved = ['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'tv', 'direct'];
  if (/^(www\.|m\.)?instagram\.com$/.test(host) && /^[A-Za-z0-9._]{1,30}$/.test(first || '') && !reserved.includes(first.toLowerCase())) {
    return { platform: 'instagram', label: `@${first}`, username: first };
  }
  throw bad;
}

// 한국 시간 기준 날짜 (YYYY-MM-DD). 인스타그램은 +0000 형식이라 콜론을 넣어 준다.
export function kstDate(iso) {
  const ms = Date.parse(iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
}
export function seconds(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || '');
  if (!m || !m.slice(1).some(Boolean)) return null;
  const [d, h, mi, s] = m.slice(1).map(x => Number(x || 0));
  return d * 86400 + h * 3600 + mi * 60 + s;
}
const int = v => v == null ? null : Number(v);

async function getJson(url, name) {
  try {
    const res = await fetch(url);
    return { ok: res.ok, body: await res.json() };
  } catch { throw new CollectError(`${name}에 연결하지 못했습니다. 인터넷 연결이나 광고 차단 프로그램을 확인해 주세요.`); }
}

// opts: { start, end, sections, settings, report(item), cancelled() } → 채널 프로필
export const collect = (target, opts) =>
  target.platform === 'youtube' ? collectYoutube(target, opts) : collectInstagram(target, opts);

// ── 유튜브 ──
// 유튜브가 채널마다 자동으로 만드는 재생목록. 채널 ID의 UC를 바꿔 쓰면 된다.
const PLAYLIST = { youtube_long: 'UULF', youtube_short: 'UUSH' };

async function youtube(resource, key, params) {
  const { ok, body } = await getJson(`https://www.googleapis.com/youtube/v3/${resource}?${new URLSearchParams({ ...params, key })}`, '유튜브 API');
  if (ok) return body;
  const error = body.error || {};
  const reason = error.errors?.[0]?.reason;
  const detail = error.details?.find(d => d.reason)?.reason;
  if (reason === 'playlistNotFound') return { items: [] };
  if (['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded'].includes(reason)) throw new CollectError('유튜브 API 하루 사용량을 다 썼습니다. 내일 다시 시도해 주세요.');
  if (detail === 'API_KEY_INVALID') throw new CollectError('유튜브 API 키가 잘못됐습니다. 설정에서 다시 넣어 주세요.');
  if (reason === 'accessNotConfigured' || detail === 'SERVICE_DISABLED') throw new CollectError('구글 클라우드에서 YouTube Data API v3를 사용 설정해 주세요. 방금 켰다면 몇 분 뒤 다시 시도하세요.');
  throw new CollectError(`유튜브 API 오류: ${error.message || '알 수 없음'}`);
}

async function collectYoutube(target, { start, end, sections, settings, report, cancelled }) {
  const key = settings.youtube_api_key;
  if (!key) throw new CollectError('설정에서 유튜브 API 키를 먼저 넣어 주세요.');
  const channel = (await youtube('channels', key, { part: 'snippet,statistics', ...target.query })).items?.[0];
  if (!channel) throw new CollectError('유튜브 채널을 찾지 못했습니다.');
  const name = channel.snippet.title, stats = channel.statistics || {};

  for (const section of Object.keys(PLAYLIST).filter(s => sections.includes(s))) {
    let pageToken;
    while (!cancelled()) {
      const page = await youtube('playlistItems', key, {
        part: 'contentDetails', playlistId: PLAYLIST[section] + channel.id.slice(2), maxResults: 50, ...(pageToken && { pageToken }) });
      const dates = new Map();
      for (const { contentDetails: c } of page.items || []) if (c.videoPublishedAt) dates.set(c.videoId, kstDate(c.videoPublishedAt));
      const wanted = [...dates].filter(([, d]) => d >= start && d <= end).map(([id]) => id);
      if (wanted.length) {
        const videos = await youtube('videos', key, { part: 'snippet,statistics,contentDetails', id: wanted.join(','), maxResults: 50 });
        for (const v of videos.items || []) {
          const st = v.statistics || {};
          report({
            section, id: v.id, title: v.snippet.title, published: dates.get(v.id), channel: name,
            url: `https://www.youtube.com/${section === 'youtube_short' ? 'shorts/' : 'watch?v='}${v.id}`,
            thumbnail: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
            views: int(st.viewCount), likes: int(st.likeCount), comments: int(st.commentCount),
            reposts: null, duration: seconds(v.contentDetails.duration),
          });
        }
      }
      pageToken = page.nextPageToken;
      if (!pageToken || (dates.size && [...dates.values()].every(d => d < start))) break;
    }
  }
  return { platform: 'youtube', name, handle: target.label, followers: int(stats.subscriberCount), posts: int(stats.videoCount), total_views: int(stats.viewCount) };
}

// ── 인스타그램 (Business Discovery) ──
const MEDIA = 'id,caption,timestamp,permalink,thumbnail_url,media_product_type,like_count,comments_count,view_count,reposts_count';

async function instagram(settings, fields) {
  const { body } = await getJson(`https://graph.facebook.com/v27.0/${settings.instagram_user_id}?${new URLSearchParams({ fields, access_token: settings.instagram_token })}`, '인스타그램 API');
  if (body.business_discovery) return body.business_discovery;
  const { code, message } = body.error || {};
  if (code === 190) throw new CollectError('인스타그램 토큰이 만료됐거나 잘못됐습니다. 설정에서 새 토큰을 넣어 주세요.');
  if (code === 110) throw new CollectError('계정을 찾지 못했습니다. 비즈니스/크리에이터 계정만 수집할 수 있습니다.');
  if ([4, 17, 32].includes(code)) throw new CollectError('인스타그램 API 사용량 제한에 걸렸습니다. 1시간쯤 뒤에 다시 시도해 주세요.');
  throw new CollectError(`인스타그램 API 오류: ${message || '알 수 없음'}`);
}

async function collectInstagram(target, { start, end, settings, report, cancelled }) {
  if (!settings.instagram_user_id || !settings.instagram_token) throw new CollectError('설정에서 인스타그램 계정 ID와 토큰을 먼저 넣어 주세요.');
  let profile = null, cursor;
  while (!cancelled()) {
    const data = await instagram(settings, `business_discovery.username(${target.username}){username,name,followers_count,media_count,media${cursor ? `.after(${cursor})` : ''}.limit(50){${MEDIA}}}`);
    const name = data.name || data.username || target.username;
    profile ||= { platform: 'instagram', name, handle: target.label, followers: int(data.followers_count), posts: int(data.media_count), total_views: null };
    const dates = [];
    for (const m of data.media?.data || []) {
      const published = kstDate(m.timestamp);
      dates.push(published);
      if (m.media_product_type !== 'REELS' || published < start || published > end) continue;
      report({
        section: 'instagram_reels', id: m.id, title: (m.caption || '(내용 없음)').replace(/\s+/g, ' ').trim(), published, channel: name,
        url: m.permalink, thumbnail: m.thumbnail_url, views: int(m.view_count), likes: int(m.like_count),
        comments: int(m.comments_count), reposts: int(m.reposts_count), duration: null,
      });
    }
    cursor = data.media?.paging?.cursors?.after;
    if (!cursor || !dates.length || dates.every(d => d < start)) break;
  }
  return profile;
}
