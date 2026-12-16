// Email 防垃圾信：HTML 原始碼裡不放完整的 email 地址，
// 只放「反轉後再 base64」的字串，瀏覽器執行時才組回（收集 email 的程式抓不到）。
export const encodeMail = (s: string) => btoa([...s].reverse().join(''));
export const decodeMail = (s: string) => [...atob(s)].reverse().join('');
