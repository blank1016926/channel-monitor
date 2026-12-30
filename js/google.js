// 구글 로그인 후 내 드라이브에 새 시트를 만든다.
// drive.file 권한이라 이 웹이 만든 파일 말고는 볼 수 없다. 토큰은 저장하지 않는다.
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
let loading, token = null;

// 팝업은 클릭 직후에만 열 수 있으므로 보내기 창을 열 때 미리 불러 둔다.
export function loadGoogle() {
  return loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve;
    s.onerror = () => { loading = null; s.remove(); reject(new Error('구글 로그인을 불러오지 못했습니다. 광고 차단 프로그램을 끄고 다시 시도해 주세요.')); };
    document.head.append(s);
  });
}

function login(clientId) {
  if (token && token.until > Date.now()) return Promise.resolve(token.value);
  return new Promise((resolve, reject) => {
    window.google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE,
      callback: r => {
        if (r.error || !window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return reject(new Error('구글 시트를 만들 권한을 허용해야 보낼 수 있습니다. 다시 눌러 허용해 주세요.'));
        token = { value: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 };
        resolve(token.value);
      },
      error_callback: e => reject(new Error(e.type === 'popup_failed_to_open'
        ? '로그인 창이 막혔습니다. 주소창 오른쪽에서 팝업을 허용하고 다시 눌러 주세요.' : '구글 로그인을 마치지 않아 시트를 만들지 않았습니다.')),
    }).requestAccessToken();
  });
}

export async function createSheet(clientId, spreadsheet) {
  await loadGoogle();
  const access = await login(clientId);
  let res, body;
  try {
    res = await fetch('https://sheets.googleapis.com/v4/spreadsheets?fields=spreadsheetUrl', {
      method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' }, body: JSON.stringify(spreadsheet),
    });
    body = await res.json();
  } catch { throw new Error('구글 시트에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'); }
  if (res.ok) return body.spreadsheetUrl;
  if (res.status === 401) { token = null; throw new Error('로그인이 만료됐습니다. 다시 눌러 주세요.'); }
  if (body.error?.details?.some(d => d.reason === 'SERVICE_DISABLED')) throw new Error('구글 클라우드에서 Google Sheets API를 사용 설정해 주세요. 방금 켰다면 몇 분 뒤 다시 시도하세요.');
  throw new Error(`시트를 만들지 못했습니다: ${body.error?.message || res.status}`);
}
