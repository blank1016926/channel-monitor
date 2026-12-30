# 채널 모니터

유튜브(롱폼·숏폼)와 인스타그램 릴스의 채널 링크를 넣으면, 정한 기간에 올라온 영상을 표로 정리해 주는 웹입니다.

**바로 쓰기: https://blank1016926.github.io/channel-monitor/**

설치할 것이 없습니다. 브라우저에서 주소를 열고, 처음 한 번 **설정**에 아래의 API 키를 넣으면 됩니다.

## 기능

- 기간: 1주 / 1개월 / 3개월 / 1년 버튼 또는 날짜 직접 지정 (한국 시간 기준)
- 여러 채널을 한 줄에 하나씩 넣어 한 번에 수집
- 유형은 제목으로 추정하며 표에서 고칠 수 있음 (규칙은 `js/classify.js`)
- 특이사항 메모, 유형별 개수·평균 조회수, 정렬, 검색
- 구글 시트로 보내기, 엑셀 저장
- 고친 유형과 메모는 다시 수집해도 유지

## 모을 수 있는 정보

| 항목 | 유튜브 | 인스타 릴스 |
|---|---|---|
| 제목·날짜·링크·조회수·좋아요·댓글 | O | O |
| 길이 | O | X |
| 리포스트 | X | O |
| 저장·공유 수 | X | X |
| 도달·프로필 방문·평균 재생 시간 | X | X |

X 항목은 계정 주인만 볼 수 있거나 플랫폼이 제공하지 않는 값입니다. 채널이 숨긴 숫자는 `–`로 나옵니다.
유튜브 라이브 탭의 지난 방송은 수집하지 않습니다.

## 유튜브 API 키 (유튜브 수집에 필요, 무료)

1. [Google Cloud Console](https://console.cloud.google.com/)에서 프로젝트를 만듭니다.
2. [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)를 사용 설정합니다.
3. [사용자 인증 정보](https://console.cloud.google.com/apis/credentials)에서 **API 키**를 만들고, 웹의 **설정**에 붙여 넣습니다.
4. 권장: 키의 "웹사이트 제한"에 `https://blank1016926.github.io/*`를, "API 제한"에 YouTube Data API v3를 지정합니다.

롱폼·숏폼 구분에는 유튜브가 채널마다 자동으로 만드는 재생목록(`UULF…`, `UUSH…`)을 씁니다. 문서화되지 않은 기능이라 나중에 바뀔 수 있습니다.

## 인스타그램 연결 (릴스 수집에 필요)

공식 Graph API의 [Business Discovery](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/business-discovery)를 씁니다. 수집할 상대 계정도 비즈니스/크리에이터 계정이어야 합니다.

1. 내 인스타그램을 비즈니스 또는 크리에이터 계정으로 바꾸고 페이스북 페이지에 연결합니다.
2. [Meta for Developers](https://developers.facebook.com/apps/)에서 앱을 만듭니다.
3. [그래프 API 탐색기](https://developers.facebook.com/tools/explorer/)에서 `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement` 권한으로 토큰을 만듭니다.
4. 탐색기에서 `me/accounts?fields=instagram_business_account`를 실행해 나온 `instagram_business_account`의 `id`가 계정 ID입니다.
5. 계정 ID와 토큰을 웹의 **설정**에 넣습니다. 탐색기 토큰은 금방 만료되므로 [토큰 디버거](https://developers.facebook.com/tools/debug/accesstoken/)에서 장기 토큰으로 연장하세요.

## 구글 시트 로그인 (관리자가 한 번만)

`js/config.js`의 `GOOGLE_CLIENT_ID`가 비어 있으면 복사·붙여넣기 방식으로, 채워져 있으면 로그인해서 시트를 바로 만드는 방식으로 동작합니다.

1. [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com)를 사용 설정합니다.
2. [Google Auth Platform](https://console.cloud.google.com/auth/overview)에서 앱 이름과 이메일을 넣고, 대상은 **외부**로 만든 뒤 **앱 게시**를 누릅니다.
3. [클라이언트](https://console.cloud.google.com/auth/clients)에서 **웹 애플리케이션**을 만들고, 승인된 JavaScript 원본에 `https://blank1016926.github.io`를 넣습니다.
4. 나온 클라이언트 ID를 `js/config.js`에 넣습니다. 클라이언트 보안 비밀번호는 쓰지 않으며, 저장소에 올리면 안 됩니다.

권한은 이 웹이 만든 파일만 다루는 `drive.file` 하나이고, 로그인 정보는 저장하지 않습니다.

## 저장 위치

API 키·토큰·수집 기록·메모는 접속한 **브라우저에만** 저장됩니다. 다른 기기나 다른 브라우저에서는 보이지 않고, 방문 기록과 함께 사이트 데이터를 지우면 사라집니다. 필요한 결과는 엑셀로 저장해 두세요.

## 개발

서버와 빌드 과정이 없는 정적 웹입니다. `main` 브랜치가 GitHub Pages로 그대로 배포됩니다.
테스트는 `npm test`(Node.js 필요), 엑셀 저장에는 [ExcelJS](https://github.com/exceljs/exceljs)(MIT)를 씁니다.
