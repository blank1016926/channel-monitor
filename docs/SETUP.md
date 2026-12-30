# 설정 방법

[웹 열기](https://blank1016926.github.io/channel-monitor/) | [프로젝트 소개](../README.md)

## 유튜브 API 키 (유튜브 수집에 필요, 무료)

1. [Google Cloud Console](https://console.cloud.google.com/)에서 프로젝트를 만듭니다.
2. [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)를 사용 설정합니다.
3. [사용자 인증 정보](https://console.cloud.google.com/apis/credentials)에서 **API 키**를 만들고, 웹의 **설정**에 붙여 넣습니다.
4. 권장: 키의 "웹사이트 제한"에 `https://blank1016926.github.io/*`를, "API 제한"에 YouTube Data API v3를 지정합니다.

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
