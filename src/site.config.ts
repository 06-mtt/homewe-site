import { url } from './lib/url';
// 全站共用資料（公司資訊、表單設定）

export const COMPANY = {
  zh: '宏暐設計',
  en: 'Homewe Interior Design',
  taxId: '16924866', // 只在聯絡頁顯示
  address: '花蓮縣吉安鄉中華路二段105之1號',
  postalCode: '973', // 郵遞區號（只用在給搜尋引擎的公司資料）
  phone: '03-8526107',
  fax: '03-8527107',
  email: 'homewe.mail@msa.hinet.net',
  line: '', // LINE 官方帳號 ID，填了才顯示
  hours: '', // 辦公時間，填了才顯示
  copyright: '© 2026 Homewe Interior Design 宏暐設計',
};

/**
 * 聯絡表單送出位置。
 * - 空字串：沿用原設計，開啟訪客的郵件程式（mailto）。
 * - 填入表單服務網址（例如 Formspree 的 https://formspree.io/f/xxxxxxx）：直接在網頁上送出。
 */
export const FORM_ENDPOINT = '';

export const DEFAULT_DESCRIPTION =
  '宏暐設計 Homewe Interior Design，花蓮室內設計與統包施工：住宅設計、商業空間、老屋翻新、BIM 與 3D 模型。從丈量、設計到完工交屋，一次負責。';

export const NAV = [
  { en: 'Works', zh: '作品', href: url('/works/'), key: 'works' },
  { en: 'Studio', zh: '關於我們', href: url('/studio/'), key: 'studio' },
  { en: 'Contact', zh: '聯絡', href: url('/contact/'), key: 'contact' },
] as const;
