# Inforix ERP design system (Shopify Polaris)

The ERP interface follows the Shopify Polaris design system as its visual reference.
The official documentation is the source for every token and component rule:

- https://polaris.shopify.com/
- https://polaris.shopify.com/tokens/shadow
- https://polaris-react.shopify.com/design/colors/color-tokens

The app does **not** install or import any Shopify package. It only uses the published
design values, adapted to the ERP's Arabic RTL workflow and existing tenant branding.

## Files

| File | Role |
| --- | --- |
| `src/design-system/polaris.css` | Polaris tokens (`--p-*`), app variable aliases, component classes, and the adaptation layer that normalises legacy Tailwind utilities inside `.tenant-app-shell` and `.polaris-scope`. |
| `src/design-system/tokens.ts` | The same tokens as typed constants for charts, SVG and inline styles. |
| `src/design-system/Button.tsx` | Button variants: primary, secondary, tertiary, plain, critical tone, slim size. |
| `src/design-system/Card.tsx` | Card, CardHeader, CardSection. |
| `src/design-system/Page.tsx` | Page container and PageHeader. |
| `src/design-system/Badge.tsx` | Status badge with subdued/info/success/warning/critical tones. |
| `src/design-system/Banner.tsx` | Inline banner with status icon. |
| `src/design-system/Modal.tsx` | Dialog with backdrop, header, body, footer. |
| `src/design-system/TextField.tsx` | TextField, SelectField, TextAreaField with label, help text and error. |
| `src/design-system/index.ts` | Single import entry for all components and tokens. |

## Tokens

### Color

| Purpose | Token | Light value |
| --- | --- | --- |
| Page canvas | `--p-color-bg` | `#f1f1f1` |
| Card / surface | `--p-color-bg-surface` | `#ffffff` |
| Surface hover | `--p-color-bg-surface-hover` | `#f7f7f7` |
| Surface selected (nav) | `--p-color-bg-surface-selected` | `#f1f1f1` |
| Secondary surface | `--p-color-bg-surface-secondary` | `#f7f7f7` |
| Primary action fill | `--p-color-bg-fill-brand` | `#303030` |
| Primary action hover | `--p-color-bg-fill-brand-hover` | `#1a1a1a` |
| Text | `--p-color-text` | `#303030` |
| Secondary text | `--p-color-text-secondary` | `#616161` |
| Link / active accent | `--p-color-text-link` | `#005bd3` |
| Border | `--p-color-border` | `#e3e3e3` |
| Secondary border | `--p-color-border-secondary` | `#ebebeb` |
| Input border | `--p-color-border-input` | `#8a8a8a` |
| Critical | `--p-color-bg-surface-critical` / `--p-color-text-critical` | `#fee8eb` / `#8e0b21` |
| Success | `--p-color-bg-surface-success` / `--p-color-text-success` | `#cdfed4` / `#014b40` |
| Warning | `--p-color-bg-surface-warning` / `--p-color-text-warning` | `#fff1e3` / `#5e4200` |
| Info | `--p-color-bg-surface-info` / `--p-color-text-info` | `#eaf4ff` / `#003a5a` |

Dark theme values are set on `.tenant-app-shell[data-app-theme="dark"]`.
Tenant branding can still override `--tenant-brand*` for white-label accents.

### Radius

`--p-border-radius-100` = 4px, `-200` = 8px (buttons, inputs, cards, badges),
`-300` = 12px (modals), `-400` = 16px.

### Spacing

4px base scale: `--p-space-025` (1px), `-050` (2px), `-100` (4px), `-150` (6px),
`-200` (8px), `-300` (12px), `-400` (16px), `-500` (20px), `-600` (24px),
`-800` (32px), `-1000` (40px). Tailwind's 4px spacing scale matches it.

### Typography

Font: Inter (Latin), IBM Plex Sans Arabic (Arabic), system fallback.
Weights: 450 regular, 550 medium, 650 semibold, 700 bold.
Sizes: 11, 12, 13 (base), 14, 16, 20, 24, 32 px.
Line heights: 16, 20, 24, 28, 32, 40, 48 px.

### Shadow

`--p-shadow-100` (cards), `-200`, `-300`, `-400` (dropdowns), `-500`,
`-600` (modals), plus `--p-shadow-button`, `--p-shadow-button-primary` and
their hover states. The Tailwind `shadow-sm`…`shadow-2xl` scale is mapped to them.

## Usage

```tsx
import {Banner, Button, Card, CardHeader, CardSection, Page, PageHeader, Badge} from '@/design-system';

<Page>
  <PageHeader title="قائمة العملاء" actions={<Button variant="primary">إنشاء عميل</Button>} />
  <Banner tone="warning" title="تنبيه">نص التنبيه</Banner>
  <Card>
    <CardHeader title="بيانات العميل" actions={<Badge tone="success">فعال</Badge>} />
    <CardSection>...</CardSection>
  </Card>
</Page>
```

## Rules for module pages

- Use `Page` and `PageHeader` for the top of each module screen.
- Put content in `Card` / `CardSection`; do not add a shadow heavier than `--p-shadow-100`.
- Primary actions use the neutral Polaris fill; one primary action per screen.
- Use `Banner` for inline messages and `Modal` for dialogs; never hide errors.
- Use `Badge` for static status labels.
- Use `DataTable` (already styled with Polaris tokens) for record lists.
- Use semantic tokens instead of raw hex values in new code.
- Keep labels, `aria-*` attributes, RTL logical utilities (`ms-`, `me-`, `ps-`, `pe-`)
  and visible focus outlines.
