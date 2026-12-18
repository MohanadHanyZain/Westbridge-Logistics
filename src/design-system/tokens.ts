/**
 * Inforix ERP design tokens, adapted from the Shopify Polaris design system.
 *
 * Source: https://polaris.shopify.com/ and @shopify/polaris-tokens (9.4.2).
 * These values mirror the `--p-*` custom properties defined in `polaris.css` so
 * React components and SVG charts can read the same scale in JavaScript.
 * The application does not import or depend on any Shopify package or service.
 */

export const polarisColors = {
  /** Page canvas behind cards. */
  bg: '#f1f1f1',
  surface: '#ffffff',
  surfaceHover: '#f7f7f7',
  surfaceActive: '#f3f3f3',
  surfaceSelected: '#f1f1f1',
  surfaceSecondary: '#f7f7f7',
  surfaceTertiary: '#f3f3f3',
  fillSecondary: '#f1f1f1',
  fillTertiary: '#e3e3e3',
  /** Primary action fill (Polaris neutral brand fill). */
  fillBrand: '#303030',
  fillBrandHover: '#1a1a1a',
  fillBrandActive: '#1a1a1a',
  fillBrandDisabled: 'rgba(0, 0, 0, 0.17)',
  /** Semantic fills and surfaces. */
  fillInfo: '#91d0ff',
  fillSuccess: '#047b5d',
  fillWarning: '#ffb800',
  fillCritical: '#c70a24',
  fillCriticalHover: '#a30a24',
  surfaceInfo: '#eaf4ff',
  surfaceSuccess: '#cdfed4',
  surfaceWarning: '#fff1e3',
  surfaceCritical: '#fee8eb',
  /** Text. */
  text: '#303030',
  textSecondary: '#616161',
  textDisabled: '#b5b5b5',
  textLink: '#005bd3',
  textLinkHover: '#004299',
  textOnFill: '#ffffff',
  textInfo: '#003a5a',
  textSuccess: '#014b40',
  textWarning: '#5e4200',
  textCritical: '#8e0b21',
  /** Borders and icons. */
  border: '#e3e3e3',
  borderHover: '#cccccc',
  borderSecondary: '#ebebeb',
  borderCritical: '#fec1c7',
  borderInput: '#8a8a8a',
  icon: '#4a4a4a',
  iconSecondary: '#8a8a8a',
  /** Focus ring. */
  focus: '#005bd3',
} as const;

export const polarisRadii = {
  none: '0rem',
  xs: '0.125rem',
  sm: '0.25rem',
  md: '0.375rem',
  lg: '0.5rem',
  xl: '0.75rem',
  '2xl': '1rem',
  '3xl': '1.25rem',
  full: '624.9375rem',
} as const;

export const polarisSpacing = {
  '025': '0.0625rem',
  '050': '0.125rem',
  '100': '0.25rem',
  '150': '0.375rem',
  '200': '0.5rem',
  '300': '0.75rem',
  '400': '1rem',
  '500': '1.25rem',
  '600': '1.5rem',
  '800': '2rem',
  '1000': '2.5rem',
} as const;

export const polarisTypography = {
  family: "'Inter', 'IBM Plex Sans Arabic', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
  familyArabic: "'IBM Plex Sans Arabic', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  familyMono: "'IBM Plex Sans', ui-monospace, SFMono-Regular, Menlo, monospace",
  weights: {regular: 450, medium: 550, semibold: 650, bold: 700},
  sizes: {
    xs: '0.6875rem', // 11
    sm: '0.75rem', // 12
    base: '0.8125rem', // 13
    md: '0.875rem', // 14
    lg: '1rem', // 16
    xl: '1.25rem', // 20
    '2xl': '1.5rem', // 24
    '3xl': '2rem', // 32
  },
  lineHeights: {
    1: '1rem',
    2: '1.25rem',
    3: '1.5rem',
    4: '1.75rem',
    5: '2rem',
    6: '2.5rem',
    7: '3rem',
  },
} as const;

export const polarisShadows = {
  100: '0 1px 0 0 rgba(26, 26, 26, 0.07)',
  200: '0 3px 1px -1px rgba(26, 26, 26, 0.07)',
  300: '0 4px 6px -2px rgba(26, 26, 26, 0.2)',
  400: '0 8px 16px -4px rgba(26, 26, 26, 0.22)',
  500: '0 12px 20px -8px rgba(26, 26, 26, 0.24)',
  600: '0 20px 20px -8px rgba(26, 26, 26, 0.28)',
  button:
    '0 -1px 0 0 #b5b5b5 inset, 0 0 0 1px rgba(0, 0, 0, 0.1) inset, 0 0.5px 0 1.5px #ffffff inset',
  buttonPrimary:
    '0 -1px 0 1px rgba(0, 0, 0, 0.8) inset, 0 0 0 1px #303030 inset, 0 0.5px 0 1.5px rgba(255, 255, 255, 0.25) inset',
  buttonPrimaryHover:
    '0 1px 0 0 rgba(255, 255, 255, 0.24) inset, 1px 0 0 0 rgba(255, 255, 255, 0.2) inset, -1px 0 0 0 rgba(255, 255, 255, 0.2) inset, 0 -1px 0 0 #000 inset, 0 -1px 0 1px #1a1a1a',
} as const;

/** Semantic chart colors mapped to the Polaris information palette. */
export const chartColors = {
  pickup: '#b28400',
  warehouse: '#005bd3',
  outForDelivery: '#0094d5',
  delivered: '#047b5d',
  returns: '#c70a24',
  other: '#8a8a8a',
} as const;
