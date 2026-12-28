import localFont from 'next/font/local';

/** Titles, buttons and numbers. The file has one weight; the range stops browsers from thickening it again. */
export const displayFont = localFont({ src: './lilita-one.woff2', weight: '400 900', variable: '--font-display', display: 'swap', fallback: ['Arial Black', 'system-ui', 'sans-serif'] });
/** Everything you read. */
export const bodyFont = localFont({ src: './nunito.woff2', weight: '200 1000', variable: '--font-body', display: 'swap', fallback: ['system-ui', 'Segoe UI', 'sans-serif'] });
