/** 站內網址：自動加上網站的 base 路徑（例如部署在 GitHub Pages 子路徑時的 /repo-name） */
export const url = (path: string) => import.meta.env.BASE_URL.replace(/\/$/, '') + path;
