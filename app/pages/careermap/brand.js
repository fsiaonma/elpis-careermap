// 职途的图标：岔路口的路牌，两块牌子指向相反的方向，实心的是走的那条，空心的是没走的那条。
// 同一份图形也在 docs/icon.svg（README 用），改动时两处一起改。
export const BRAND_ICON_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2334d399'/%3E%3Cg fill='none' stroke='%23052e1c' stroke-width='2.3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 5.2v2.8M16 13.6v3.8M16 23v3.8M12.2 26.8h7.6'/%3E%3Cpath d='M21.4 17.4h-9.8l-3.4 2.8 3.4 2.8h9.8z'/%3E%3C/g%3E%3Cpath d='M10.6 8h9.8l3.4 2.8-3.4 2.8h-9.8z' fill='%23052e1c' stroke='%23052e1c' stroke-width='2.3' stroke-linejoin='round'/%3E%3C/svg%3E";

// Elpis 的页面模板不带本项目的图标，这里在页面启动时补上
if (typeof document !== 'undefined') {
  let icon = document.querySelector('link[rel~="icon"]');
  if (!icon) {
    icon = document.createElement('link');
    icon.rel = 'icon';
    document.head.appendChild(icon);
  }
  icon.type = 'image/svg+xml';
  icon.href = BRAND_ICON_URI;
}
