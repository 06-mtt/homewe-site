// Studio（關於我們）頁的內容。
// 每一區有填資料才會顯示；沒有內容的區塊整個隱藏，不放假資料。內容由宏暐提供後再填入。

export interface StudioData {
  /** 負責人／主持設計師；null = 不顯示。photo = public/studio/ 裡的照片檔名（選填，直式 4:5） */
  principal: null | {
    name: string; // 中文姓名
    nameEn?: string; // 英文姓名
    title?: string; // 職稱，例：主持設計師
    bio?: string; // 約 200 字的介紹
    photo?: string;
    cv?: { year: string; text: string }[]; // 經歷
  };
  /** 數字（例：完成案量），進入畫面時會從 0 數到該數字。例：{ value: 300, suffix: '+', en: 'Projects', zh: '完成案量' } */
  stats: { value: number; suffix?: string; en: string; zh: string }[];
  /** 服務流程。例：{ en: 'Consultation', zh: '初步諮詢', text: '電話或到公司討論需求與預算' } */
  process: { en: string; zh: string; text?: string }[];
  /** 沿革。例：{ year: '2010', text: '成立宏暐設計' } */
  history: { year: string; text: string }[];
  /** 服務地區。例：['花蓮縣', '台東縣'] */
  areas: string[];
  /** 登記證號。例：{ label: '室內裝修業登記證', value: '…' } */
  licenses: { label: string; value: string }[];
  /** 常見問題 */
  faq: { q: string; a: string }[];
}

export const STUDIO: StudioData = {
  principal: null,
  stats: [],
  process: [],
  history: [],
  areas: [],
  licenses: [],
  faq: [],
};
