// 제목 키워드로 유형을 추정한다. 틀리면 화면에서 고칠 수 있다. 위에 있는 규칙이 우선.
const RULES = [
  ['챌린지', /챌린지|challenge/i],
  ['비하인드', /비하인드|behind|making|메이킹|sketch|스케치|현장/i],
  ['POV', /\bpov\b/i],
  ['일상', /브이로그|vlog|일상|q&a|grwm/i],
  ['비주얼 티징', /teaser|티저|trailer|예고|concept photo|coming soon/i],
  ['퍼포먼스', /live clip|라이브 클립|performance|퍼포먼스|dance practice|안무|직캠|fancam|cover|커버|stage|special clip|\bm\/?v\b|official video/i],
  ['자체 예능', /\bep\.?\s?\d+|예능|게임|몰래카메라/i],
  ['프로모션', /출시|이벤트|event|sale|할인|예약|pre-?order|광고|협찬|발매|out now/i],
  ['트렌드 밈', /\bmeme\b|밈|trend|트렌드/i],
];
export const TYPES = [...RULES.map(r => r[0]), '기타', '미분류'];
export const guess = title => (RULES.find(([, rx]) => rx.test(title)) || ['미분류'])[0];
