/**
 * Inforix ERP design tokens — SAP Fiori (Horizon / Morning Horizon theme).
 *
 * Source: SAP Fiori Design Guidelines https://experience.sap.com/fiori-design-web/
 * and the official SAP theming base `sap_horizon` / `sap_horizon_dark` theme
 * variables (https://github.com/SAP/theming-base-content). No SAP package,
 * font file or runtime service is imported; the values below mirror the
 * `--fiori-*` / `--sap*` custom properties defined in `fiori.css` so React
 * components and SVG charts read the same scale in JavaScript.
 */

/** SAP Morning Horizon (light) semantic colors. */
export const fioriColors = {
  /** Page / app canvas behind cards (sapBackgroundColor). */
  bg: '#f5f6f7',
  /** Base surface for cards, tables and dialogs (sapBaseColor). */
  surface: '#ffffff',
  surfaceHover: '#eaecee',
  surfaceActive: '#dee2e5',
  surfaceSelected: '#ebf8ff',
  surfaceSecondary: '#eff1f2',
  surfaceTertiary: '#eaecee',
  fillSecondary: '#eff1f2',
  fillTertiary: '#e5e5e5',
  /** Emphasized button / brand (sapButton_Emphasized_Background). */
  fillBrand: '#0070f2',
  fillBrandHover: '#0064d9',
  fillBrandActive: '#0040b0',
  fillBrandDisabled: 'rgba(19, 30, 41, 0.1)',
  /** Semantic fills and surfaces. */
  fillInfo: '#0070f2',
  fillSuccess: '#256f3a',
  fillWarning: '#e76500',
  fillCritical: '#f53232',
  fillCriticalHover: '#e90b0b',
  surfaceInfo: '#e1f4ff',
  surfaceSuccess: '#f5fae5',
  surfaceWarning: '#fff8d6',
  surfaceCritical: '#ffeaf4',
  /** Text. */
  text: '#131e29',
  textSecondary: '#556b82',
  textDisabled: 'rgba(19, 30, 41, 0.45)',
  textLink: '#0064d9',
  textLinkHover: '#0057d2',
  textOnFill: '#ffffff',
  textInfo: '#0064d9',
  textSuccess: '#256f3a',
  textWarning: '#b44f00',
  textCritical: '#aa0808',
  /** Borders and icons. */
  border: '#d9d9d9',
  borderHover: '#758ca4',
  borderSecondary: '#e5e5e5',
  borderCritical: '#e90b0b',
  borderInput: '#556b81',
  icon: '#131e29',
  iconSecondary: '#758ca4',
  /** Focus ring (sapContent_FocusColor). */
  focus: '#0032a5',
} as const;

/** SAP Horizon Dark semantic colors. */
export const fioriColorsDark = {
  bg: '#12171c',
  surface: '#1d232a',
  surfaceHover: '#222b35',
  surfaceActive: '#2a3440',
  surfaceSelected: '#1d2d3e',
  surfaceSecondary: '#242e38',
  surfaceTertiary: '#2e3742',
  fillSecondary: '#242e38',
  fillTertiary: '#2e3742',
  fillBrand: '#0070f2',
  fillBrandHover: '#0064d9',
  fillBrandActive: '#0057d2',
  fillBrandDisabled: 'rgba(245, 246, 247, 0.12)',
  fillInfo: '#4db1ff',
  fillSuccess: '#97dd40',
  fillWarning: '#ffdf72',
  fillCritical: '#f53232',
  fillCriticalHover: '#e90b0b',
  surfaceInfo: '#00144a',
  surfaceSuccess: '#11331a',
  surfaceWarning: '#382700',
  surfaceCritical: '#350000',
  text: '#f5f6f7',
  textSecondary: '#8396a8',
  textDisabled: 'rgba(245, 246, 247, 0.45)',
  textLink: '#4db1ff',
  textLinkHover: '#7bc4ff',
  textOnFill: '#ffffff',
  textInfo: '#4db1ff',
  textSuccess: '#97dd40',
  textWarning: '#ffdf72',
  textCritical: '#fa6161',
  border: '#2e3742',
  borderHover: '#5b6d7f',
  borderSecondary: '#262f39',
  borderCritical: '#fa6161',
  borderInput: '#a9b4be',
  icon: '#f5f6f7',
  iconSecondary: '#8396a8',
  focus: '#4db1ff',
} as const;

/** Horizon corner radius scale (field .25, button .5, card .75, tile 1rem). */
export const fioriRadii = {
  none: '0rem',
  xs: '0.125rem',
  sm: '0.25rem',
  md: '0.375rem',
  lg: '0.5rem',
  xl: '0.75rem',
  '2xl': '1rem',
  '3xl': '1.25rem',
  full: '9999px',
} as const;

/** 4px-based spacing scale used by the Fiori layout components. */
export const fioriSpacing = {
  '025': '0.125rem',
  '050': '0.25rem',
  '100': '0.25rem',
  '150': '0.375rem',
  '200': '0.5rem',
  '300': '0.75rem',
  '400': '1rem',
  '500': '1.5rem',
  '600': '2rem',
  '800': '2.5rem',
  '1000': '3rem',
} as const;

export const fioriTypography = {
  /** SAP 72 with web-safe fallbacks; Arabic falls back to IBM Plex Sans Arabic. */
  family: "'72', '72full', 'Inter', 'IBM Plex Sans Arabic', Arial, Helvetica, sans-serif",
  familyArabic: "'IBM Plex Sans Arabic', '72', 'Inter', Arial, Helvetica, sans-serif",
  familyMono: "'IBM Plex Sans', '72', ui-monospace, SFMono-Regular, Menlo, monospace",
  weights: {regular: 400, medium: 500, semibold: 600, bold: 700},
  sizes: {
    xs: '0.75rem', // 12 — small text / captions
    sm: '0.75rem', // 12
    base: '0.875rem', // 14 — body (sapFontSize)
    md: '0.875rem', // 14
    lg: '1rem', // 16 — H5 / card titles
    xl: '1.25rem', // 20 — H4 / dialog titles
    '2xl': '1.5rem', // 24 — H3 / object page title
    '3xl': '2rem', // 32 — H2
  },
  lineHeights: {
    1: '1rem',
    2: '1.25rem',
    3: '1.375rem',
    4: '1.5rem',
    5: '2rem',
    6: '2.5rem',
    7: '3rem',
  },
} as const;

/** Horizon elevation (sapContent_Shadow0 … Shadow3). */
export const fioriShadows = {
  100: '0 0 0.125rem 0 rgba(34, 53, 72, 0.2), 0 0.125rem 0.25rem 0 rgba(34, 53, 72, 0.2)',
  200: '0 0 0.125rem 0 rgba(34, 53, 72, 0.2), 0 0.125rem 0.25rem 0 rgba(34, 53, 72, 0.2)',
  300: '0 0 0 0.0625rem rgba(34, 53, 72, 0.48), 0 0.125rem 0.5rem 0 rgba(34, 53, 72, 0.3)',
  400: '0 0 0 0.0625rem rgba(34, 53, 72, 0.48), 0 0.625rem 1.875rem 0 rgba(34, 53, 72, 0.25)',
  500: '0 0 0 0.0625rem rgba(34, 53, 72, 0.48), 0 0.625rem 1.875rem 0 rgba(34, 53, 72, 0.25)',
  600: '0 0 0 0.0625rem rgba(34, 53, 72, 0.48), 0 1.25rem 5rem 0 rgba(34, 53, 72, 0.25)',
  shell: '0 0.125rem 0.125rem 0 rgba(34, 53, 72, 0.15), inset 0 -0.0625rem 0 0 rgba(34, 53, 72, 0.2)',
  /** Horizon buttons are flat: the border carries the elevation. */
  button: 'none',
  buttonPrimary: 'none',
  buttonPrimaryHover: 'none',
} as const;

/** Analytical / chart palette tuned to the Horizon accent and status colors. */
export const chartColors = {
  pickup: '#e76500',
  warehouse: '#0070f2',
  outForDelivery: '#7858ff',
  delivered: '#256f3a',
  returns: '#aa0808',
  other: '#758ca4',
} as const;
