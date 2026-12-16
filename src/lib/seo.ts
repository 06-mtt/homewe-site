import { COMPANY, DEFAULT_DESCRIPTION } from '../site.config';

// 結構化資料（JSON-LD）：讓搜尋引擎認得公司資訊與頁面層級

/** 03-8526107 → +886-3-8526107 */
const intlTel = (s: string) => '+886-' + s.replace(/^0/, '');

/** 公司資訊（首頁、聯絡頁）；home = 網站首頁的完整網址，image = 代表圖的完整網址 */
export function localBusiness(home: string, image: string) {
  const m = COMPANY.address.match(/^(.+?[縣市])(.+?[鄉鎮市區])(.+)$/);
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${home}#business`,
    name: `${COMPANY.zh} ${COMPANY.en}`,
    alternateName: [COMPANY.zh, COMPANY.en],
    description: DEFAULT_DESCRIPTION,
    url: home,
    image,
    logo: new URL('apple-touch-icon.png', home).href,
    telephone: intlTel(COMPANY.phone),
    faxNumber: intlTel(COMPANY.fax),
    address: {
      '@type': 'PostalAddress',
      streetAddress: m ? m[3] : COMPANY.address,
      ...(m ? { addressLocality: m[2], addressRegion: m[1] } : {}),
      postalCode: COMPANY.postalCode,
      addressCountry: 'TW',
    },
    areaServed: { '@type': 'AdministrativeArea', name: '花蓮縣' },
  };
}

/** 麵包屑（首頁 › 作品 › 作品名）；最後一層可以不給網址 */
export function breadcrumb(items: { name: string; url?: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, ...(it.url ? { item: it.url } : {}) })),
  };
}
