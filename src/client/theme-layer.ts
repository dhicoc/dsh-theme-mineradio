/**
 * the Mineradio layer: one toggleable visual skin over the whole Web surface.
 * Everything this layer owns is an effect — token overrides ride the theme
 * service's override stack, the CSS hooks ride a `data-dsh-aqua` attribute on
 * <html> (the stylesheet only applies under it), the ambient scene and page
 * fades are mounted/removed with the layer — so switching the flag off (or
 * unloading the plugin) restores the stock UI exactly: no residue, no reload.
 *
 * The enable flag persists in localStorage: a client-only visual preference
 * (like the selected-session key), written and read by this plugin alone.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ThemeTokenOverrides } from '@deepseek-ai/dsh-client-ui-theme/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { ensureAmbientScene, removeAmbientScene, ensurePageFades, removePageFades } from './critters.ts'
import { attachFluidShader, SITE_FLUID_PARAMS, type FluidParams, type FluidShaderHandle } from './fluid-shader.ts'
import { fluidToneColors, vividRainbowColors, HUE_BASE } from './fluid-tones.ts'
import { deleteVideoBlob, loadVideoBlob, loadVideoHandle } from './wallpaper-store.ts'
import { attachFluidInteractions } from './fluid-interactions.ts'
import { startSeamStamper } from './seam-stamper.ts'
import { startRoleCensus, type CensusHandle, type CensusStats } from './role-census.ts'
import { mountWhale, type WhaleHandle } from './whale.ts'
import { mountMesh, type MeshHandle } from './mesh.ts'
import { startSpotlight, SPOTLIGHT_ATTRIBUTE, PRESS_ATTRIBUTE } from './spotlight.ts'
import { mountStarRiver, type StarRiverHandle } from './star-river.ts'
import { startCinemaDrift, type CinemaDriftHandle } from './cinema-drift.ts'
import { startGlassDispersion, type GlassDispersionHandle } from './glass-dispersion.ts'
import { startSpecularParallax } from './specular-parallax.ts'
import { createAudioReactivity, type AudioReactivityHandle } from './audio-reactivity.ts'
import { extractDominantHue } from './color-extract.ts'

/** html attribute selecting the Mineradio layer: CSS hooks and ambient effects.
 *  Kept as the internal `data-dsh-aqua` seam so the stylesheet's 100+ gated
 *  selectors and the helper modules stay consistent across the skin. */
export const MINERADIO_ATTRIBUTE = 'data-dsh-aqua'

/** localStorage key carrying the layer enable flag. */
export const MINERADIO_ENABLED_KEY = 'dsh.ui-mineradio.enabled'

/** Default state when nothing is stored yet: on. */
export const DEFAULT_ENABLED = true

/** The layer's identity in the theme override stack (inspection-visible). */
const OVERRIDE_SOURCE = 'dsh-theme-mineradio'

const FONT_STACK = "'Inter', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', "
  + "'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif"

// Mineradio palette tokens (the "cinema gold" identity).
const CHAMPAGNE = '#f4d28a'
const CHAMPAGNE_DEEP = '#9a6f2c'
const CHAMPAGNE_RGB = '244, 210, 138'
const MINT = '#7ad7c2'
const MINT_RGB = '122, 215, 194'
const ROSE = '#ff5367'
const ROSE_RGB = '255, 83, 103'
/**
 * The page-ground colour, kept for shadows, masks and ink-on-light pairings.
 * This is NOT used as an opaque fill any more — see `PAGE_GROUND` below.
 */
const INK = '#08090B'
const PAPER = '#0E1014'
const INK_SOFT = '#1A1D22'

/**
 * The page ground, as a translucent mix rather than an opaque colour.
 *
 * `--dsw-alias-bg-base` is consumed by 42 backgrounds in 0.2.0-rc.2 — the frame,
 * the centre column, the DockKit `tabHost`, and the conversation column among
 * them — so whatever this token resolves to becomes the floor under essentially
 * the whole UI. Overriding it to the opaque `#08090B` (the previous value) is
 * what painted the conversation area as a black plate and hid the fluid: every
 * consumer the stylesheet's selectors did not reach stayed opaque, and no amount
 * of tuning the glass on top could reveal the backdrop through it.
 *
 * Measured with the real rc.2 stylesheets (outputs/harness/theme-ink-test.mjs):
 * opaque `#08090B` leaves 5 plates including `centerCol`, `tabHost` and the
 * conversation column at `rgb(8, 9, 11)`; this translucent mix removes all three.
 * The `--dsh-aqua-frost` knob still scales how much body the ground carries.
 */
const PAGE_GROUND_DARK = `color-mix(in srgb, ${INK} calc(78% * var(--dsh-aqua-frost, 1)), transparent)`
const PAGE_GROUND_LIGHT = `color-mix(in srgb, #F7F3EA calc(78% * var(--dsh-aqua-frost, 1)), transparent)`

/** Scheme-invariant override value (applied to both palettes). */
const both = (value: string): { light: string; dark: string } => ({ light: value, dark: value })

/**
 * Alias-token override layer: the Mineradio "cinema gold" palette. Every
 * value is a `{ light, dark }` pair so the layer stays legible when the user
 * switches the Appearance preference — dark is the near-black studio
 * ({INK}), light is a warm paper white. The brand accent is champagne gold
 * with mint + ember rose echoes, straight from the Mineradio wordmark.
 */
export const MINERADIO_TOKEN_OVERRIDES: ThemeTokenOverrides = {
  // Typography: Inter + Noto Sans SC, CJK keeps the system stack.
  '--dsw-font-family': both(FONT_STACK),

  // Backgrounds. The base stays opaque (the fallback behind the fluid); every
  // LAYERED surface is translucent so the fluid/wallpaper shows through the
  // controls, dropdowns and cards — no solid black slabs anywhere.
  // The whole-page ground. Translucent on purpose: 42 backgrounds consume this
  // token, so an opaque value becomes a black floor under the entire UI and the
  // fluid never reaches the eye (measured — see PAGE_GROUND_DARK above).
  '--dsw-alias-bg-base': { light: PAGE_GROUND_LIGHT, dark: PAGE_GROUND_DARK },
  '--dsw-alias-bg-layer-1': { light: 'rgba(255, 255, 255, 0.55)', dark: 'color-mix(in srgb, rgb(14 16 20) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-layer-2': { light: 'rgba(240, 234, 224, 0.50)', dark: 'color-mix(in srgb, rgb(21 23 28) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-layer-3': { light: 'rgba(233, 226, 214, 0.45)', dark: 'color-mix(in srgb, rgb(28 31 37) calc(50% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-overlay': { light: 'rgba(227, 219, 203, 0.60)', dark: 'color-mix(in srgb, rgb(35 38 45) 88%, transparent)' },
  '--dsw-alias-bg-module-platform': { light: 'rgba(255, 255, 255, 0.55)', dark: 'color-mix(in srgb, rgb(14 16 20) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-multi-select': { light: 'rgba(255, 255, 255, 0.55)', dark: 'color-mix(in srgb, rgb(21 23 28) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-skeleton': { light: 'rgba(154, 111, 44, 0.10)', dark: 'rgba(244, 210, 138, 0.12)' },
  '--dsw-alias-bg-mask-1': { light: 'rgba(24, 22, 18, 0.30)', dark: 'rgba(4, 5, 6, 0.55)' },
  '--dsw-alias-bg-mask-2': { light: 'rgba(24, 22, 18, 0.12)', dark: 'rgba(4, 5, 6, 0.25)' },
  '--dsw-alias-bg-mask-3': { light: 'rgba(24, 22, 18, 0.30)', dark: 'rgba(4, 5, 6, 0.50)' },
  '--dsw-alias-bg-mask-drop': { light: 'rgba(247, 243, 234, 0.72)', dark: 'rgba(8, 9, 11, 0.70)' },

  // Hairlines and strokes.
  '--dsw-alias-border-l1': { light: 'rgba(122, 86, 28, 0.20)', dark: 'rgba(244, 210, 138, 0.09)' },
  '--dsw-alias-border-l2': { light: 'rgba(122, 86, 28, 0.28)', dark: 'rgba(244, 210, 138, 0.16)' },
  '--dsw-alias-border-l2-darkmode-thin': { light: 'rgba(122, 86, 28, 0.20)', dark: 'rgba(244, 210, 138, 0.10)' },
  '--dsw-alias-border-l3': { light: 'rgba(122, 86, 28, 0.38)', dark: 'rgba(244, 210, 138, 0.26)' },
  '--dsw-alias-border-l4': { light: 'rgba(122, 86, 28, 0.50)', dark: 'rgba(244, 210, 138, 0.36)' },
  '--dsw-alias-border-inverted': { light: 'rgba(122, 86, 28, 0.16)', dark: 'rgba(244, 210, 138, 0.12)' },
  '--dsw-alias-border-inverted2': { light: 'rgba(122, 86, 28, 0.18)', dark: 'rgba(244, 210, 138, 0.08)' },

  // Text ink.
  '--dsw-alias-label-primary': { light: '#1F1A14', dark: '#F2F0EA' },
  '--dsw-alias-label-secondary': { light: '#4A4030', dark: '#CBC4B8' },
  '--dsw-alias-label-tertiary': { light: '#675A45', dark: '#98917F' },
  '--dsw-alias-label-caption': { light: '#7A6C54', dark: '#7A7468' },
  '--dsw-alias-label-dimmed': { light: '#A89880', dark: '#5A564C' },
  '--dsw-alias-label-primary-bluish': { light: '#A97A2A', dark: '#E8CEA0' },
  '--dsw-alias-label-primary-dimmed': { light: '#4A3A1E', dark: '#EADFC6' },
  '--dsw-alias-label-primary-inverted': { light: '#FFFFFF', dark: '#15171C' },
  '--dsw-alias-label-primary-foreground': { light: '#FFFFFF', dark: '#15171C' },

  // Brand (wordmark ink stays scheme ink; accents go champagne gold).
  '--dsw-alias-brand-primary': { light: '#1F1A14', dark: '#F2F0EA' },
  '--dsw-alias-brand-text': { light: '#1F1A14', dark: '#F2F0EA' },
  '--dsw-alias-brand-primary-invert': { light: '#FFFFFF', dark: INK },
  '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: CHAMPAGNE_DEEP, dark: CHAMPAGNE },

  // States.
  '--dsw-alias-state-business-primary': { light: CHAMPAGNE_DEEP, dark: CHAMPAGNE },
  '--dsw-alias-state-business-tertiary': { light: 'rgba(244, 210, 138, 0.22)', dark: 'rgba(244, 210, 138, 0.16)' },
  '--dsw-alias-state-success-tertiary': { light: 'rgba(122, 215, 194, 0.22)', dark: 'rgba(122, 215, 194, 0.14)' },
  '--dsw-alias-state-warn-tertiary': { light: 'rgba(255, 83, 103, 0.18)', dark: 'rgba(255, 83, 103, 0.14)' },
  // File-diff line fills & gutters. The host ships these opaque (design-platform.css:244-249,
  // 362-367), so a diff view was a solid green/red slab over the backdrop with harsh black gutters.
  // We keep them translucent and harmonious with the theme's glass backdrop.
  '--dsw-alias-file-diff-added-bg': { light: 'rgba(46, 125, 64, 0.20)', dark: 'rgba(64, 160, 88, 0.22)' },
  '--dsw-alias-file-diff-added-gutter': { light: 'rgba(46, 125, 64, 0.10)', dark: 'rgba(64, 160, 88, 0.12)' },
  '--dsw-alias-file-diff-deleted-bg': { light: 'rgba(190, 54, 50, 0.18)', dark: 'rgba(210, 72, 66, 0.22)' },
  '--dsw-alias-file-diff-deleted-gutter': { light: 'rgba(190, 54, 50, 0.10)', dark: 'rgba(210, 72, 66, 0.12)' },

  // Buttons: the primary action becomes champagne gold with dark ink.
  '--dsw-alias-button-primary-fill': { light: CHAMPAGNE_DEEP, dark: CHAMPAGNE },
  '--dsw-alias-button-primary-hover': { light: '#B68A38', dark: '#F7DDA2' },
  '--dsw-alias-button-primary-dimmed': { light: 'rgba(244, 210, 138, 0.24)', dark: 'rgba(244, 210, 138, 0.16)' },
  '--dsw-alias-button-info-fill': { light: CHAMPAGNE_DEEP, dark: CHAMPAGNE },
  '--dsw-alias-button-info-hover': { light: '#B68A38', dark: '#F7DDA2' },
  '--dsw-alias-button-elevated-fill': { light: '#FFFFFF', dark: 'color-mix(in srgb, rgb(21 23 28) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-button-floating-fill': { light: '#FFFFFF', dark: 'color-mix(in srgb, rgb(21 23 28) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-button-floating-hover': { light: '#F2EAE0', dark: 'color-mix(in srgb, rgb(28 31 37) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-button-contrast-fill': { light: '#1F1A14', dark: '#F2F0EA' },
  '--dsw-alias-button-ghost-active-fill': { light: 'rgba(244, 210, 138, 0.16)', dark: 'color-mix(in srgb, rgb(28 31 37) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-button-ghost-active-hover': { light: 'rgba(244, 210, 138, 0.22)', dark: 'color-mix(in srgb, rgb(21 23 28) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-button-ghost-active-border': { light: CHAMPAGNE_DEEP, dark: '#BF9E5B' },

  // Interaction fills.
  '--dsw-alias-interactive-bg-hover': { light: 'rgba(154, 111, 44, 0.10)', dark: 'rgba(244, 210, 138, 0.10)' },
  '--dsw-alias-interactive-bg-hover-accent': { light: 'rgba(154, 111, 44, 0.16)', dark: 'rgba(244, 210, 138, 0.20)' },
  '--dsw-alias-interactive-bg-active': { light: 'rgba(154, 111, 44, 0.22)', dark: 'rgba(244, 210, 138, 0.26)' },
  '--dsw-alias-interactive-bg-hover-danger': { light: 'rgba(255, 83, 103, 0.06)', dark: 'rgba(255, 83, 103, 0.14)' },
  '--dsw-alias-interactive-bg-hover-solid': { light: '#F2EAE0', dark: 'color-mix(in srgb, rgb(28 31 37) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },

  // Markdown / code surfaces — translucent so code blocks read as glass.
  '--dsw-alias-markdown-code-block': { light: '#F2EAE0', dark: 'color-mix(in srgb, rgb(13 14 17) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-code-block-banner': { light: '#F5EEE4', dark: 'color-mix(in srgb, rgb(18 20 24) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-inline-code': { light: 'rgba(244, 210, 138, 0.20)', dark: 'rgba(244, 210, 138, 0.10)' },
  '--dsw-alias-markdown-citation': { light: '#F0E9DC', dark: 'color-mix(in srgb, rgb(25 27 32) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-tag': { light: 'rgba(244, 210, 138, 0.18)', dark: 'color-mix(in srgb, rgb(21 23 28) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-placeholder': { light: '#F0E9DC', dark: 'color-mix(in srgb, rgb(18 20 24) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-code-segment-selected': { light: '#FFFFFF', dark: 'color-mix(in srgb, rgb(28 31 37) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-code-segment-unselected': { light: '#F2EAE0', dark: 'color-mix(in srgb, rgb(14 16 19) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },

  // Scrollbars.
  '--dsw-alias-scrollbar-bg-l1': { light: 'rgba(154, 111, 44, 0.28)', dark: 'rgba(244, 210, 138, 0.28)' },
  '--dsw-alias-scrollbar-bg-l2': { light: 'rgba(154, 111, 44, 0.40)', dark: 'rgba(244, 210, 138, 0.36)' },
  '--dsw-alias-scrollbar-hover-l1': { light: 'rgba(154, 111, 44, 0.50)', dark: 'rgba(244, 210, 138, 0.44)' },
  '--dsw-alias-scrollbar-hover-l2': { light: 'rgba(154, 111, 44, 0.60)', dark: 'rgba(244, 210, 138, 0.52)' },

  // Specific surfaces. The sidebar root fill goes transparent — the glass
  // panel styling lives on the column itself, so no double tint. The small
  // surfaces (nav item, menu, selector, bubble, tip, toast, tooltip) are
  // translucent so the fluid reads through them instead of solid slabs.
  '--dsw-specific-sidebar-fill': { light: 'transparent', dark: 'transparent' },
  '--dsw-specific-sidebar-nav-item-active': { light: 'rgba(244, 210, 138, 0.18)', dark: 'rgba(26, 29, 34, 0.55)' },
  '--dsw-specific-sidebar-nav-item-hover': { light: 'rgba(244, 210, 138, 0.12)', dark: 'rgba(21, 23, 28, 0.55)' },
  '--dsw-specific-sidebar-nav-item-active-accent': { light: CHAMPAGNE_DEEP, dark: CHAMPAGNE },
  '--dsw-specific-input-major': { light: 'rgba(255, 255, 255, 0.55)', dark: 'color-mix(in srgb, rgb(16 18 22) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-login-input': { light: '#F2EAE0', dark: 'color-mix(in srgb, rgb(13 14 17) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-menu': { light: '#F0E9DC', dark: 'color-mix(in srgb, rgb(21 23 28) 92%, transparent)' },
  '--dsw-specific-selector': { light: '#F0E9DC', dark: 'color-mix(in srgb, rgb(28 31 37) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-bubble': { light: '#F4EEE2', dark: 'color-mix(in srgb, rgb(18 20 24) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-bubble-highlight': { light: 'rgba(244, 210, 138, 0.24)', dark: 'color-mix(in srgb, rgb(26 29 34) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-tip': { light: '#F0E9DC', dark: 'color-mix(in srgb, rgb(18 20 24) calc(60% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-toast-bg': { light: '#4A3A1E', dark: 'color-mix(in srgb, rgb(28 31 37) calc(60% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-tooltip-bg': { light: '#2A241A', dark: 'color-mix(in srgb, rgb(21 23 28) calc(72% * var(--dsh-aqua-frost, 1)), transparent)' },
  // The onboarding screen's secondary button. The host ships it opaque
  // (`onboarding.css:14`, rgb(72 73 76)), so on a fresh install the first thing a user
  // sees has a plate the token layer could not reach. Its other onboarding tokens are
  // deliberately left alone: the accent and the three brand gradients are identity, and
  // the card fill is already a color-mix the host computes itself.
  '--dsw-alias-onboarding-secondary-fill': {
    light: 'color-mix(in srgb, rgb(240 233 220) calc(62% * var(--dsh-aqua-frost, 1)), transparent)',
    dark: 'color-mix(in srgb, rgb(72 73 76) calc(62% * var(--dsh-aqua-frost, 1)), transparent)',
  },

  // Elevation shadows (warm-tinted depth with a champagne bloom).
  '--dsw-shadow-lv1': { light: '0 2px 4px rgba(60, 43, 17, 0.08)', dark: '0 2px 4px rgba(0, 0, 0, 0.5)' },
  '--dsw-shadow-lv1-blur': { light: '0 4px 12px rgba(60, 43, 17, 0.06)', dark: '0 4px 12px rgba(0, 0, 0, 0.4)' },
  '--dsw-shadow-lv2': {
    light: '0 4px 12px rgba(60, 43, 17, 0.07), 0 2px 8px rgba(60, 43, 17, 0.08)',
    dark: '0 4px 12px rgba(0, 0, 0, 0.4), 0 2px 8px rgba(0, 0, 0, 0.35)',
  },
  '--dsw-shadow-lv3': {
    light: '0 0 1px rgba(60, 43, 17, 0.10), 0 12px 32px rgba(60, 43, 17, 0.12)',
    dark: '0 0 1px rgba(0, 0, 0, 0.6), 0 12px 32px rgba(0, 0, 0, 0.55)',
  },
}

/** Preset global text-ink tints: the "text colour" switch swaps the warm
 *  champagne ink for a neutral / mint / rose tint or a custom hex colour while
 *  keeping a readable lightness ladder in either scheme. The champagne preset
 *  reproduces the shipped values exactly (no regression). */
export type TextStyle = 'champagne' | 'neutral' | 'mint' | 'rose' | 'custom'

/** hsl(h,s,l) → #rrggbb (s/l in 0-1, h in degrees). */
function hslHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360
  const sn = Math.min(1, Math.max(0, s))
  const ln = Math.min(1, Math.max(0, l))
  const c = (1 - Math.abs(2 * ln - 1)) * sn
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1))
  const m = ln - c / 2
  let r = 0, g = 0, b = 0
  if (hn < 60) { r = c; g = x } else if (hn < 120) { r = x; g = c }
  else if (hn < 180) { g = c; b = x } else if (hn < 240) { g = x; b = c }
  else if (hn < 300) { r = x; b = c } else { r = c; b = x }
  const hex = (v: number): string => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/** Normalize a CSS hex string to #rrggbb (returns null if invalid). */
export function normalizeHexColor(raw: string): string | null {
  const m = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(raw.trim())
  if (m === null) return null
  const hex = m[1].toLowerCase()
  if (hex.length === 3) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`
  }
  return `#${hex}`
}

/** #rrggbb → { h: 0-360, s: 0-1, l: 0-1 }. */
function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = normalizeHexColor(hex) ?? '#f2f0ea'
  const r = parseInt(clean.slice(1, 3), 16) / 255
  const g = parseInt(clean.slice(3, 5), 16) / 255
  const b = parseInt(clean.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return { h: h * 60, s, l }
}

/** The readable ink ladder for one preset, per scheme. */
interface TextInkPalette {
  primary: string
  secondary: string
  tertiary: string
  caption: string
  dimmed: string
  bluish: string
  primaryDimmed: string
}

function textInkPalette(style: TextStyle, customColor = '#F2F0EA'): { light: TextInkPalette; dark: TextInkPalette } {
  if (style === 'champagne') {
    // Neutral ink ladder: every step is the SAME near-neutral hue, differing
    // only in lightness. The earlier palette carried a warm-brown cast in
    // secondary/tertiary and a gold `bluish`, which read as different colours
    // next to the neutral-white primary (most visible over the rainbow). One
    // hue + stepped lightness keeps the hierarchy without the colour clash.
    return {
      light: { primary: '#1B1B1D', secondary: '#3C3C40', tertiary: '#5A5A60', caption: '#6E6E74', dimmed: '#9A9AA0', bluish: '#4A4A50', primaryDimmed: '#2A2A2E' },
      dark: { primary: '#F2F2F4', secondary: '#CFCFD4', tertiary: '#A0A0A6', caption: '#828288', dimmed: '#5E5E64', bluish: '#B8B8BE', primaryDimmed: '#E4E4E8' },
    }
  }
  if (style === 'custom') {
    const clean = normalizeHexColor(customColor) ?? '#f2f0ea'
    const { h, s, l } = hexToHsl(clean)
    const darkPrimary = l >= 0.48 ? clean : hslHex(h, Math.min(1, s * 0.9), 0.90)
    const lightPrimary = l <= 0.52 ? clean : hslHex(h, Math.min(1, s * 0.9), 0.16)
    return {
      light: {
        primary: lightPrimary,
        secondary: hslHex(h, s * 0.85, 0.28),
        tertiary: hslHex(h, s * 0.75, 0.40),
        caption: hslHex(h, s * 0.65, 0.48),
        dimmed: hslHex(h, s * 0.50, 0.62),
        bluish: hslHex(h, Math.min(1, s + 0.15), 0.30),
        primaryDimmed: hslHex(h, s * 0.9, 0.20),
      },
      dark: {
        primary: darkPrimary,
        secondary: hslHex(h, s * 0.85, 0.76),
        tertiary: hslHex(h, s * 0.75, 0.62),
        caption: hslHex(h, s * 0.65, 0.50),
        dimmed: hslHex(h, s * 0.50, 0.38),
        bluish: hslHex(h, Math.min(1, s + 0.15), 0.82),
        primaryDimmed: hslHex(h, s * 0.9, 0.88),
      },
    }
  }
  const h = style === 'mint' ? 166 : style === 'rose' ? 352 : 0
  const s = style === 'mint' ? 0.18 : style === 'rose' ? 0.15 : 0
  return {
    light: {
      primary: hslHex(h, s, 0.11),
      secondary: hslHex(h, s, 0.26),
      tertiary: hslHex(h, s, 0.38),
      caption: hslHex(h, s, 0.46),
      dimmed: hslHex(h, s, 0.62),
      bluish: hslHex(h, Math.min(1, s + 0.12), 0.28),
      primaryDimmed: hslHex(h, s, 0.18),
    },
    dark: {
      primary: hslHex(h, s, 0.95),
      secondary: hslHex(h, s, 0.73),
      tertiary: hslHex(h, s, 0.60),
      caption: hslHex(h, s, 0.48),
      dimmed: hslHex(h, s, 0.36),
      bluish: hslHex(h, Math.min(1, s + 0.12), 0.80),
      primaryDimmed: hslHex(h, s, 0.88),
    },
  }
}

/**
 * Compatibility-mode token set: the same palette as the floating mode, but
 * every surface token turns translucent, so the fluid/wallpaper backdrop
 * shows through the STOCK layout. This is what makes the material generic —
 * any plugin that consumes the shared design tokens gets the glass for free.
 */
const COMPAT_SURFACE_OVERRIDES: ThemeTokenOverrides = {
  '--dsw-alias-bg-layer-1': { light: 'rgba(255, 255, 255, 0.55)', dark: 'color-mix(in srgb, rgb(17 26 39) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-layer-2': { light: 'rgba(236, 242, 250, 0.5)', dark: 'color-mix(in srgb, rgb(22 33 48) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-layer-3': { light: 'rgba(226, 235, 247, 0.45)', dark: 'color-mix(in srgb, rgb(28 42 61) calc(50% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-overlay': { light: 'rgba(220, 231, 244, 0.6)', dark: 'color-mix(in srgb, rgb(34 51 74) 88%, transparent)' },
  '--dsw-alias-bg-module-platform': { light: 'rgba(255, 255, 255, 0.55)', dark: 'color-mix(in srgb, rgb(17 26 39) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-bg-multi-select': { light: 'rgba(255, 255, 255, 0.55)', dark: 'color-mix(in srgb, rgb(22 33 48) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-menu': { light: 'rgba(234, 241, 249, 0.6)', dark: 'color-mix(in srgb, rgb(22 33 48) 92%, transparent)' },
  '--dsw-specific-selector': { light: 'rgba(234, 241, 249, 0.55)', dark: 'color-mix(in srgb, rgb(28 42 61) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-bubble': { light: 'rgba(240, 245, 252, 0.55)', dark: 'color-mix(in srgb, rgb(18 28 42) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-bubble-highlight': { light: 'rgba(220, 233, 251, 0.55)', dark: 'color-mix(in srgb, rgb(26 40 58) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-tip': { light: 'rgba(234, 241, 249, 0.6)', dark: 'color-mix(in srgb, rgb(19 29 43) calc(60% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-input-major': { light: 'rgba(255, 255, 255, 0.5)', dark: 'color-mix(in srgb, rgb(16 25 39) calc(50% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-specific-login-input': { light: 'rgba(240, 245, 251, 0.5)', dark: 'color-mix(in srgb, rgb(13 20 31) calc(50% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-code-block': { light: 'rgba(240, 245, 251, 0.5)', dark: 'color-mix(in srgb, rgb(13 20 31) calc(50% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-code-block-banner': { light: 'rgba(245, 248, 253, 0.55)', dark: 'color-mix(in srgb, rgb(18 27 41) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-inline-code': { light: 'rgba(228, 237, 248, 0.5)', dark: 'rgba(23, 35, 52, 0.5)' },
  '--dsw-alias-markdown-citation': { light: 'rgba(234, 241, 249, 0.55)', dark: 'color-mix(in srgb, rgb(26 37 52) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-tag': { light: 'rgba(228, 237, 248, 0.5)', dark: 'color-mix(in srgb, rgb(22 33 48) calc(50% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-markdown-placeholder': { light: 'rgba(234, 241, 249, 0.55)', dark: 'color-mix(in srgb, rgb(19 29 43) calc(55% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-toast-bg': { light: 'rgba(27, 50, 86, 0.85)', dark: 'color-mix(in srgb, rgb(28 42 61) calc(85% * var(--dsh-aqua-frost, 1)), transparent)' },
  '--dsw-alias-tooltip-bg': { light: 'rgba(19, 36, 62, 0.88)', dark: 'color-mix(in srgb, rgb(22 33 48) calc(88% * var(--dsh-aqua-frost, 1)), transparent)' },
}

/** Compatibility token layer: the palette plus the translucent surfaces. */
const COMPAT_TOKEN_OVERRIDES: ThemeTokenOverrides = { ...MINERADIO_TOKEN_OVERRIDES, ...COMPAT_SURFACE_OVERRIDES }

/** Read the persisted enable flag (absent storage means on). */
function readEnabled(): boolean {
  try {
    const raw = localStorage.getItem(MINERADIO_ENABLED_KEY)
    return raw === null ? DEFAULT_ENABLED : raw === 'true'
  } catch {
    return DEFAULT_ENABLED
  }
}

/** Persist the enable flag (storage failures keep the in-memory state). */
function writeEnabled(value: boolean): void {
  try {
    localStorage.setItem(MINERADIO_ENABLED_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Tunable layer knobs, persisted independently of the enable flag. */
export interface MineradioSettings {
  /** Rendering mode: mica (frosted floating cards) or the stock layout with a generic glass material. */
  mode: 'mica' | 'compat'
  /** Global text-ink tint: warm champagne (default) or a neutral/mint/rose/custom. */
  textStyle: TextStyle
  /** Custom text color in hex format (used when textStyle === 'custom'). */
  customTextColor: string
  /** Glass backdrop blur radius, px. */
  blur: number
  /** Glass fill opacity, 0-100 (50 = the shipped look; drives the frost multiplier). */
  frost: number
  /** Fluid hue, degrees (0-360, continuous). */
  fluidHue: number
  /** Fluid depth, 0-100 (0 = deep saturated, 100 = pale light, continuous). */
  fluidDepth: number
  /** Glass dispersion tint hue, degrees (0-360, continuous). */
  dispersionHue: number
  /** Glass refraction strength, 0-100 (0 = none, 100 = strong). */
  dispersionRefract: number
  /** Background brightness, 0-100 (0 = pure black, 50 = transparent, 100 = pure white). */
  bgBrightness: number
  /** Backdrop source: the living fluid board or a custom wallpaper. */
  background: 'fluid' | 'wallpaper'
  /** Wallpaper image data URL (empty until one is picked). */
  wallpaper: string
  /** Auto-derive the accent hue from the wallpaper (spotlight/bloom/dispersion). */
  autoTint: boolean
  /** Particle whale in the chat area center (opt-in extra; off by default —
   *  the Mineradio star river is the shipped particle stage). */
  whale: boolean
  /** Ambient marine life (fish / bubbles / plankton). */
  critters: boolean
  /** Interactive mesh (the site's dot-grid with pointer repel). */
  mesh: boolean
  /** Star-river particle density, 0-100 (50 = 1×, 100 = 2× the default field). */
  starDensity: number
  /** Cursor spotlight glow that follows the pointer over the glass panes. */
  spotlight: boolean
  /** Hover press-down: the pane under the cursor sinks a touch (tactile depth). */
  press: boolean
  /** Audio reactivity: the backdrop pulses with mic audio (fluid/stars/glow). */
  audioReact: boolean
  /** Wallpaper blur radius, px. */
  wallpaperBlur: number
  /** Wallpaper frost veil, 0-100. */
  wallpaperFrost: number
  /** Frosted-glass mask over the wallpaper (readability veil + stronger blur). */
  wallpaperMask: boolean
  /** Frost mask blur radius, px (0 = none, 40 = heavy frosted glass). */
  wallpaperMaskBlur: number
  /** Frost mask veil opacity, 0-100 (0 = clear, 100 = fully opaque scrim). */
  wallpaperMaskOpacity: number
  /** Video wallpaper blur radius, px (0 = crisp, 40 = heavy acrylic). */
  videoBlur: number
  /** Video wallpaper brightness, 0-100 (100 = fully lit, 0 = deepest dim). */
  videoBrightness: number
  /** Performance gate: which motion layers actually run. Orthogonal to scenes. */
  perf: PerfTier
  /** Optional rainbow fluid drift. Off by default; does not rewrite fluidHue. */
  rainbow: boolean
}

/** Performance gate. Scenes keep their knob values; this only mounts layers. */
export type PerfTier = 'performance' | 'balanced' | 'vivid'

/** One-click scene: a named bundle of existing knobs (never the wallpaper). */
export type ScenePreset = 'studio' | 'deepsea' | 'midnight' | 'mist' | 'rainbow'

/** Knob bundle for one scene. Wallpaper / video files stay untouched. */
type SceneBundle = Pick<MineradioSettings,
  | 'textStyle' | 'blur' | 'frost' | 'fluidHue' | 'fluidDepth'
  | 'dispersionHue' | 'dispersionRefract' | 'starDensity'
  | 'spotlight' | 'press' | 'audioReact' | 'background' | 'rainbow'
>

const SCENE_BUNDLES: Record<ScenePreset, SceneBundle> = {
  studio: {
    textStyle: 'champagne', blur: 22, frost: 50,
    fluidHue: 44, fluidDepth: 22, dispersionHue: 44, dispersionRefract: 60,
    starDensity: 60, spotlight: true, press: true, audioReact: false, background: 'fluid', rainbow: false,
  },
  deepsea: {
    textStyle: 'mint', blur: 24, frost: 48,
    fluidHue: 166, fluidDepth: 28, dispersionHue: 166, dispersionRefract: 55,
    starDensity: 70, spotlight: true, press: true, audioReact: false, background: 'fluid', rainbow: false,
  },
  midnight: {
    textStyle: 'rose', blur: 22, frost: 52,
    fluidHue: 352, fluidDepth: 26, dispersionHue: 352, dispersionRefract: 55,
    starDensity: 55, spotlight: true, press: true, audioReact: false, background: 'fluid', rainbow: false,
  },
  mist: {
    textStyle: 'neutral', blur: 26, frost: 78,
    fluidHue: 44, fluidDepth: 18, dispersionHue: 44, dispersionRefract: 30,
    starDensity: 20, spotlight: false, press: false, audioReact: false, background: 'fluid', rainbow: false,
  },
  rainbow: {
    textStyle: 'neutral', blur: 22, frost: 48,
    fluidHue: 44, fluidDepth: 24, dispersionHue: 44, dispersionRefract: 0,
    starDensity: 50, spotlight: true, press: true, audioReact: false, background: 'fluid', rainbow: true,
  },
}

/* ---- Rainbow shuffle: a fresh random three-colour combination every few
   seconds, eased into place rather than jumped to. The triad is three
   independent hues (not a fixed 120° spread) with a minimum separation so
   the mix never collapses to near-identical colours. ---- */
/** How long a combination is held before a new random one is drawn (ms). */
const RAINBOW_SHUFFLE_MS = 6000
/** How long the cross-fade from one triad to the next takes (ms). */
const RAINBOW_EASE_MS = 1600
/** Minimum circular separation between any two hues in one triad (degrees). */
const RAINBOW_MIN_GAP = 55
/** Shortest signed arc from `a` to `b` in [-180, 180]. */
function hueArc(a: number, b: number): number {
  const d = ((b - a) % 360 + 360) % 360
  return d > 180 ? d - 360 : d
}
/** Draw three random hues at least RAINBOW_MIN_GAP apart (bounded attempts). */
function randomTriad(): [number, number, number] {
  const out: number[] = []
  for (let tries = 0; out.length < 3 && tries < 200; tries++) {
    const h = Math.random() * 360
    if (out.every((o) => Math.abs(hueArc(o, h)) >= RAINBOW_MIN_GAP)) out.push(h)
  }
  // Degenerate fallback (practically unreachable) — fall back to an even spread.
  while (out.length < 3) out.push((out.length * 120) % 360)
  return [out[0], out[1], out[2]]
}

/** Which scene the current knobs match, or null after a manual tweak. */
export function matchScenePreset(settings: Pick<MineradioSettings, keyof SceneBundle>): ScenePreset | null {
  // The rainbow scene is the ONLY bundle whose `rainbow` flag is true, and
  // that single boolean is what actually drives the mixed three-hue ribbon
  // and its drift. The other 11 knobs are pure cosmetics on top of it.
  // Requiring all 12 to match exactly used to drop the highlight the moment
  // the user tuned a knob (text style, blur, hue…) — it looked like the
  // rainbow scene had been lost even though the multicolour drift was still
  // running. Treat `rainbow` as authoritative for this one scene; the four
  // single-hue scenes keep their full exact-match discrimination below.
  if (settings.rainbow) return 'rainbow'
  for (const id of Object.keys(SCENE_BUNDLES) as ScenePreset[]) {
    const bundle = SCENE_BUNDLES[id]
    if (
      settings.textStyle === bundle.textStyle
      && settings.blur === bundle.blur
      && settings.frost === bundle.frost
      && settings.fluidHue === bundle.fluidHue
      && settings.fluidDepth === bundle.fluidDepth
      && settings.dispersionHue === bundle.dispersionHue
      && settings.dispersionRefract === bundle.dispersionRefract
      && settings.starDensity === bundle.starDensity
      && settings.spotlight === bundle.spotlight
      && settings.press === bundle.press
      && settings.audioReact === bundle.audioReact
      && settings.background === bundle.background
      && settings.rainbow === bundle.rainbow
    ) return id
  }
  return null
}

/** Shipped defaults — what a first-time install sees (the tuned look). */
const SETTINGS_DEFAULTS: MineradioSettings = {
  mode: 'mica',
  textStyle: 'champagne',
  customTextColor: '#F2F0EA',
  blur: 22,
  frost: 50,
  bgBrightness: 50,
  background: 'fluid',
  wallpaper: '',
  autoTint: true,
  whale: false,
  critters: false,
  mesh: false,
  starDensity: 60,
  spotlight: true,
  press: true,
  audioReact: false,
  fluidHue: 44,
  fluidDepth: 22,
  dispersionHue: 44,
  dispersionRefract: 60,
  wallpaperBlur: 0,
  wallpaperFrost: 0,
  wallpaperMask: false,
  wallpaperMaskBlur: 24,
  wallpaperMaskOpacity: 62,
  videoBlur: 6,
  videoBrightness: 45,
  perf: 'balanced',
  rainbow: false,
}

/** Numeric knob keys and their localStorage names. */
const NUMERIC_KEYS = {
  blur: 'dsh.ui-mineradio.blur',
  frost: 'dsh.ui-mineradio.frost',
  fluidHue: 'dsh.ui-mineradio.fluidHue',
  fluidDepth: 'dsh.ui-mineradio.fluidDepth',
  starDensity: 'dsh.ui-mineradio.starDensity',
  dispersionHue: 'dsh.ui-mineradio.dispersionHue',
  dispersionRefract: 'dsh.ui-mineradio.dispersionRefract',
  bgBrightness: 'dsh.ui-mineradio.bgBrightness',
  wallpaperBlur: 'dsh.ui-mineradio.wallpaperBlur',
  wallpaperFrost: 'dsh.ui-mineradio.wallpaperFrost',
  wallpaperMaskBlur: 'dsh.ui-mineradio.wallpaperMaskBlur',
  wallpaperMaskOpacity: 'dsh.ui-mineradio.wallpaperMaskOpacity',
  videoBlur: 'dsh.ui-mineradio.videoBlur',
  videoBrightness: 'dsh.ui-mineradio.videoBrightness',
} as const
type NumericKey = keyof typeof NUMERIC_KEYS

const MODE_KEY = 'dsh.ui-mineradio.mode'
const TEXT_STYLE_KEY = 'dsh.ui-mineradio.textStyle'
const CUSTOM_TEXT_COLOR_KEY = 'dsh.ui-mineradio.customTextColor'
const BACKGROUND_KEY = 'dsh.ui-mineradio.background'
const WALLPAPER_KEY = 'dsh.ui-mineradio.wallpaper'
const AUTO_TINT_KEY = 'dsh.ui-mineradio.autoTint'
const WALLPAPER_MASK_KEY = 'dsh.ui-mineradio.wallpaperMask'
const WHALE_KEY = 'dsh.ui-mineradio.whale'
const CRITTERS_KEY = 'dsh.ui-mineradio.critters'
const MESH_KEY = 'dsh.ui-mineradio.mesh'
const SPOTLIGHT_KEY = 'dsh.ui-mineradio.spotlight'
const PRESS_KEY = 'dsh.ui-mineradio.press'
const AUDIO_REACT_KEY = 'dsh.ui-mineradio.audioReact'
const PERF_KEY = 'dsh.ui-mineradio.perf'
const RAINBOW_KEY = 'dsh.ui-mineradio.rainbow'

/** Read the performance gate (absent/invalid means balanced). */
function readPerf(): PerfTier {
  try {
    const stored = localStorage.getItem(PERF_KEY)
    return stored === 'performance' || stored === 'vivid' ? stored : 'balanced'
  } catch {
    return 'balanced'
  }
}

/** Persist the performance gate. */
function writePerf(value: PerfTier): void {
  try {
    localStorage.setItem(PERF_KEY, value)
  } catch {
    /* in-memory state still applies */
  }
}

/** Read the rainbow-fluid flag (absent means off). */
function readRainbow(): boolean {
  try {
    return localStorage.getItem(RAINBOW_KEY) === 'true'
  } catch {
    return false
  }
}

/** Persist the rainbow-fluid flag. */
function writeRainbow(value: boolean): void {
  try {
    localStorage.setItem(RAINBOW_KEY, String(value))
  } catch {
    /* in-memory state still applies */
  }
}

/** Clamp a numeric knob into its sane range. */
function clampSetting(key: NumericKey, value: number): number {
  const max = key === 'blur' || key === 'wallpaperBlur' || key === 'wallpaperMaskBlur' || key === 'videoBlur' ? 40
    : key === 'frost' || key === 'wallpaperFrost' || key === 'wallpaperMaskOpacity' || key === 'starDensity' || key === 'bgBrightness' || key === 'videoBrightness' || key === 'dispersionRefract' ? 100
      : 360
  return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : SETTINGS_DEFAULTS[key]
}

/** Read one numeric knob from localStorage (absent/parse failure means the default). */
function readSetting(key: NumericKey): number {
  try {
    const raw = localStorage.getItem(NUMERIC_KEYS[key])
    return raw === null ? SETTINGS_DEFAULTS[key] : clampSetting(key, Number(raw))
  } catch {
    return SETTINGS_DEFAULTS[key]
  }
}

/** Persist one numeric knob (storage failures keep the in-memory state). */
function writeSetting(key: NumericKey, value: number): void {
  try {
    localStorage.setItem(NUMERIC_KEYS[key], String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the backdrop source ('fluid' or 'wallpaper'). */
function readBackground(): 'fluid' | 'wallpaper' {
  try {
    return localStorage.getItem(BACKGROUND_KEY) === 'wallpaper' ? 'wallpaper' : 'fluid'
  } catch {
    return 'fluid'
  }
}

/** Persist the backdrop source. */
function writeBackground(value: 'fluid' | 'wallpaper'): void {
  try {
    localStorage.setItem(BACKGROUND_KEY, value)
  } catch {
    /* in-memory state still applies */
  }
}

/** Read the rendering mode ('mica' or 'compat'; legacy 'float'/'liquid'
 *  values migrate to 'mica'). */
function readMode(): 'mica' | 'compat' {
  try {
    const stored = localStorage.getItem(MODE_KEY)
    if (stored === 'compat') return 'compat'
    return 'mica'
  } catch {
    return 'mica'
  }
}

/** Persist the rendering mode. */
function writeMode(value: 'mica' | 'compat'): void {
  try {
    localStorage.setItem(MODE_KEY, value)
  } catch {
    /* in-memory state still applies */
  }
}

/** Read the global text-ink preset (absent/invalid means 'champagne'). */
function readTextStyle(): TextStyle {
  try {
    const stored = localStorage.getItem(TEXT_STYLE_KEY)
    return stored === 'neutral' || stored === 'mint' || stored === 'rose' || stored === 'custom' ? stored : 'champagne'
  } catch {
    return 'champagne'
  }
}

/** Persist the global text-ink preset. */
function writeTextStyle(value: TextStyle): void {
  try {
    localStorage.setItem(TEXT_STYLE_KEY, value)
  } catch {
    /* in-memory state still applies */
  }
}

/** Read the custom global text color (absent/invalid means '#F2F0EA'). */
function readCustomTextColor(): string {
  try {
    const stored = localStorage.getItem(CUSTOM_TEXT_COLOR_KEY)
    if (stored !== null) {
      const normalized = normalizeHexColor(stored)
      if (normalized !== null) return normalized.toUpperCase()
    }
    return '#F2F0EA'
  } catch {
    return '#F2F0EA'
  }
}

/** Persist the custom global text color. */
function writeCustomTextColor(value: string): void {
  try {
    const normalized = normalizeHexColor(value)
    if (normalized !== null) {
      localStorage.setItem(CUSTOM_TEXT_COLOR_KEY, normalized.toUpperCase())
    }
  } catch {
    /* in-memory state still applies */
  }
}

/** Read the wallpaper data URL (absent/oversized means empty). */
function readWallpaper(): string {
  try {
    return localStorage.getItem(WALLPAPER_KEY) ?? ''
  } catch {
    return ''
  }
}

/** Persist the wallpaper data URL (quota failures keep it in memory only). */
function writeWallpaper(value: string): void {
  try {
    localStorage.setItem(WALLPAPER_KEY, value)
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the wallpaper auto-tint flag (absent means on). */
function readAutoTint(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_TINT_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the wallpaper auto-tint flag. */
function writeAutoTint(value: boolean): void {
  try {
    localStorage.setItem(AUTO_TINT_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the wallpaper frost-mask flag (absent means off). */
function readWallpaperMask(): boolean {
  try {
    const raw = localStorage.getItem(WALLPAPER_MASK_KEY)
    return raw === null ? false : raw === 'true'
  } catch {
    return false
  }
}

/** Persist the wallpaper frost-mask flag. */
function writeWallpaperMask(value: boolean): void {
  try {
    localStorage.setItem(WALLPAPER_MASK_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the particle-whale flag (absent means ON — the champagne-gold whale
 *  is the theme's centerpiece; a missing key on fresh install or after the
 *  decoration migration shows it rather than hiding it). */
function readWhale(): boolean {
  try {
    const raw = localStorage.getItem(WHALE_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the particle-whale flag. */
function writeWhale(value: boolean): void {
  try {
    localStorage.setItem(WHALE_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the critters flag (absent means off — retired Aqua decoration). */
function readCritters(): boolean {
  try {
    const raw = localStorage.getItem(CRITTERS_KEY)
    return raw === null ? false : raw === 'true'
  } catch {
    return false
  }
}

/** Persist the critters flag. */
function writeCritters(value: boolean): void {
  try {
    localStorage.setItem(CRITTERS_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the interactive-mesh flag (absent means off — retired Aqua decoration). */
function readMesh(): boolean {
  try {
    const raw = localStorage.getItem(MESH_KEY)
    return raw === null ? false : raw === 'true'
  } catch {
    return false
  }
}

/** Persist the interactive-mesh flag. */
function writeMesh(value: boolean): void {
  try {
    localStorage.setItem(MESH_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the cursor-spotlight flag (absent means on). */
function readSpotlight(): boolean {
  try {
    const raw = localStorage.getItem(SPOTLIGHT_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the cursor-spotlight flag. */
function writeSpotlight(value: boolean): void {
  try {
    localStorage.setItem(SPOTLIGHT_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the hover-press flag (absent means on). */
function readPress(): boolean {
  try {
    // One-shot migration: the entrance-rise key from the earlier iteration
    // never shipped — drop it so no stale preference lingers.
    localStorage.removeItem('dsh.ui-mineradio.entrance')
    const raw = localStorage.getItem(PRESS_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the hover-press flag. */
function writePress(value: boolean): void {
  try {
    localStorage.setItem(PRESS_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the audio-reactivity flag (absent means off — mic access is opt-in). */
function readAudioReact(): boolean {
  try {
    const raw = localStorage.getItem(AUDIO_REACT_KEY)
    return raw === null ? false : raw === 'true'
  } catch {
    return false
  }
}

/** Persist the audio-reactivity flag. */
function writeAudioReact(value: boolean): void {
  try {
    localStorage.setItem(AUDIO_REACT_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Current scheme from the presenter-owned body attribute. */
function activeScheme(): 'light' | 'dark' {
  return document.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light'
}

/**
 * Owns the Mineradio layer lifecycle: reads the durable enable flag, and applies /
 * retracts every layer on change. Cross-tab flips arrive through the storage
 * event; every subscription and mounted effect are released when the plugin
 * fiber is disposed.
 */
export class MineradioLayer {
  private enabled = false
  private settings: MineradioSettings = { ...SETTINGS_DEFAULTS }
  /** Resolved palette scheme: dark = the brightness knob darkens, light = it brightens. */
  private dark = false
  private tokenDisposer: (() => void) | undefined
  private mainFluid: FluidShaderHandle | undefined
  private interactionDisposer: (() => void) | undefined
  private themeListener: (() => void) | undefined
  private seamDisposer: (() => void) | undefined
  /** Runtime role census: the coverage engine (see role-census.ts). */
  private censusHandle: CensusHandle | undefined
  private spotlightDisposer: (() => void) | undefined
  private whaleHandle: WhaleHandle | undefined
  private meshHandle: MeshHandle | undefined
  private starRiverHandle: StarRiverHandle | undefined
  private audioHandle: AudioReactivityHandle | undefined
  private cinemaDrift: CinemaDriftHandle | undefined
  private dispersion: GlassDispersionHandle | undefined
  private specularParallaxDisposer: (() => void) | undefined
  /** Object URL of the current large-video wallpaper (revoked on replace). */
  private videoObjectUrl: string | undefined
  /** IndexedDB id backing the current object URL (guards against reloads). */
  private videoBlobId: string | undefined
  /** Extracted accent hue from the wallpaper (undefined until read). */
  private extractedHue: number | undefined
  /** Wallpaper source the extracted hue was computed from (guards re-reads). */
  private extractedWallpaper: string | undefined
  /** Live rainbow triad + cross-fade state, only while the scene is on. Not persisted. */
  private rainbowTriad: [number, number, number] = [0, 120, 240]
  private rainbowFrom: [number, number, number] = [0, 120, 240]
  private rainbowTo: [number, number, number] = [0, 120, 240]
  private rainbowBlend = 1
  private rainbowShuffleAt = 0
  private rainbowTuneAt = 0
  private rainbowRaf = 0
  private readonly ctx: Context

  /**
   * @param ctx - owning client context.
   */
  constructor(ctx: Context) {
    this.ctx = ctx
    ctx.effect(() => {
      const onStorage = (event: StorageEvent): void => {
        if (event.key === MINERADIO_ENABLED_KEY) {
          this.enabled = readEnabled()
          this.sync()
        }
        const key = event.key
        if (key !== null && (key in NUMERIC_KEYS || key === BACKGROUND_KEY || key === WALLPAPER_KEY || key === AUTO_TINT_KEY || key === WALLPAPER_MASK_KEY || key === MODE_KEY || key === TEXT_STYLE_KEY || key === WHALE_KEY || key === CRITTERS_KEY || key === MESH_KEY || key === SPOTLIGHT_KEY || key === PRESS_KEY || key === AUDIO_REACT_KEY)) {
          this.reloadSettings()
          if (this.enabled) { this.applySettings(); this.applyTokens(); this.applyFluidPalettes(); this.syncWhale(); this.syncAudioReact() }
        }
      }
      window.addEventListener('storage', onStorage)
      // Follow the Appearance switch: the brightness knob's half-range and
      // the overlay direction flip with the resolved scheme (`system` follows
      // the OS). Runs even while disabled so the settings row stays correct.
      this.themeListener = this.ctx.on('theme/change', () => {
        this.dark = this.resolveScheme()
        this.whaleHandle?.setDark(this.dark)
        this.starRiverHandle?.setDark(this.dark)
        if (this.enabled) {
          this.applySettings()
          this.applyFluidPalettes()
        }
      })
      return () => {
        window.removeEventListener('storage', onStorage)
        this.themeListener?.()
        this.themeListener = undefined
        this.unmount()
      }
    }, 'ui-mineradio: layer lifecycle')
    this.enabled = readEnabled()
    this.reloadSettings()
    this.dark = this.resolveScheme()
    this.sync()
  }

  /** Current enable state (the settings row mirrors this). */
  getEnabled(): boolean {
    return this.enabled
  }

  /** Current knob values (the settings row mirrors these). */
  getSettings(): MineradioSettings {
    return { ...this.settings }
  }

  /** Whether the resolved palette is dark (the brightness knob darkens). */
  getDark(): boolean {
    return this.dark
  }

  /** Resolved scheme from the theme service (falls back to the body attribute). */
  private resolveScheme(): boolean {
    try {
      return this.ctx.theme.getTheme().active.colorScheme === 'dark'
    } catch {
      return activeScheme() === 'dark'
    }
  }

  /** Re-read every knob from localStorage into memory. */
  private reloadSettings(): void {
    try {
      // One-shot cleanup: knobs from reverted iterations never shipped.
      localStorage.removeItem('dsh.ui-mineradio.tilt')
      localStorage.removeItem('dsh.ui-mineradio.lens')
      localStorage.removeItem('dsh.ui-mineradio.fluidTone')
      // One-shot decoration migration: the Mineradio rework ships the star
      // river as the particle stage, so stale whale/critters/mesh = on
      // preferences from the Aqua era are dropped once and re-defaulted.
      if (localStorage.getItem('dsh.ui-mineradio.decor.v2') === null) {
        localStorage.removeItem(WHALE_KEY)
        localStorage.removeItem(CRITTERS_KEY)
        localStorage.removeItem(MESH_KEY)
        localStorage.setItem('dsh.ui-mineradio.decor.v2', '1')
      }
    } catch {
      /* ignore */
    }
    this.settings = {
      mode: readMode(),
      textStyle: readTextStyle(),
      customTextColor: readCustomTextColor(),
      blur: readSetting('blur'),
      frost: readSetting('frost'),
      fluidHue: readSetting('fluidHue'),
      fluidDepth: readSetting('fluidDepth'),
      starDensity: readSetting('starDensity'),
      dispersionHue: readSetting('dispersionHue'),
      dispersionRefract: readSetting('dispersionRefract'),
      bgBrightness: readSetting('bgBrightness'),
      background: readBackground(),
      wallpaper: readWallpaper(),
      autoTint: readAutoTint(),
      whale: readWhale(),
      critters: readCritters(),
      mesh: readMesh(),
      spotlight: readSpotlight(),
      press: readPress(),
      audioReact: readAudioReact(),
      wallpaperBlur: readSetting('wallpaperBlur'),
      wallpaperFrost: readSetting('wallpaperFrost'),
      wallpaperMask: readWallpaperMask(),
      wallpaperMaskBlur: readSetting('wallpaperMaskBlur'),
      wallpaperMaskOpacity: readSetting('wallpaperMaskOpacity'),
      videoBlur: readSetting('videoBlur'),
      videoBrightness: readSetting('videoBrightness'),
      perf: readPerf(),
      rainbow: readRainbow(),
    }
  }

  /** Set the performance gate (does not rewrite scene knobs). */
  setPerf(value: PerfTier): void {
    if (value === this.settings.perf) return
    this.settings.perf = value
    writePerf(value)
    if (!this.enabled) return
    this.applySettings()
    this.syncMotionLayers()
  }

  /** Apply one named scene. Wallpaper / video files stay as they are. */
  applyScene(preset: ScenePreset): void {
    const bundle = SCENE_BUNDLES[preset]
    this.settings.textStyle = bundle.textStyle
    this.settings.blur = bundle.blur
    this.settings.frost = bundle.frost
    this.settings.fluidHue = bundle.fluidHue
    this.settings.fluidDepth = bundle.fluidDepth
    this.settings.dispersionHue = bundle.dispersionHue
    this.settings.dispersionRefract = bundle.dispersionRefract
    this.settings.starDensity = bundle.starDensity
    this.settings.spotlight = bundle.spotlight
    this.settings.press = bundle.press
    this.settings.audioReact = bundle.audioReact
    this.settings.background = bundle.background
    this.settings.rainbow = bundle.rainbow
    writeTextStyle(bundle.textStyle)
    writeSetting('blur', bundle.blur)
    writeSetting('frost', bundle.frost)
    writeSetting('fluidHue', bundle.fluidHue)
    writeSetting('fluidDepth', bundle.fluidDepth)
    writeSetting('dispersionHue', bundle.dispersionHue)
    writeSetting('dispersionRefract', bundle.dispersionRefract)
    writeSetting('starDensity', bundle.starDensity)
    writeSpotlight(bundle.spotlight)
    writePress(bundle.press)
    writeAudioReact(bundle.audioReact)
    writeBackground(bundle.background)
    writeRainbow(bundle.rainbow)
    if (!this.enabled) return
    this.applySettings()
    this.applyTokens()
    this.applyFluidPalettes()
    this.dispersion?.setTint(this.dispersionTintHue())
    this.dispersion?.setRefraction(bundle.dispersionRefract)
    this.starRiverHandle?.setDensity(bundle.starDensity)
    this.syncAudioReact()
    this.syncMotionLayers()
    this.syncRainbowDrift()
  }

  /** Flip the layer: persist, then apply or retract every owned effect. */
  setEnabled(value: boolean): void {
    if (value === this.enabled) return
    this.enabled = value
    writeEnabled(value)
    this.sync()
  }

  /** Set the rendering mode ('mica' or 'compat'). */
  setMode(value: 'mica' | 'compat'): void {
    if (value === this.settings.mode) return
    this.settings.mode = value
    writeMode(value)
    if (this.enabled) { this.applySettings(); this.applyTokens() }
  }

  /** Set the global text-ink preset ('champagne' | 'neutral' | 'mint' | 'rose' | 'custom'). */
  setTextStyle(value: TextStyle): void {
    if (value === this.settings.textStyle) return
    this.settings.textStyle = value
    writeTextStyle(value)
    if (this.enabled) this.applyTokens()
  }

  /** Set the custom global text color in hex format. */
  setCustomTextColor(value: string): void {
    const normalized = normalizeHexColor(value)
    if (normalized === null) return
    const formatted = normalized.toUpperCase()
    if (formatted === this.settings.customTextColor && this.settings.textStyle === 'custom') return
    this.settings.customTextColor = formatted
    this.settings.textStyle = 'custom'
    writeCustomTextColor(formatted)
    writeTextStyle('custom')
    if (this.enabled) this.applyTokens()
  }

  /** Set the glass blur radius (px). */
  setBlur(value: number): void {
    const next = clampSetting('blur', value)
    if (next === this.settings.blur) return
    this.settings.blur = next
    writeSetting('blur', next)
    if (this.enabled) this.applySettings()
  }

  /** Set the glass frost amount (0-100). */
  setFrost(value: number): void {
    const next = clampSetting('frost', value)
    if (next === this.settings.frost) return
    this.settings.frost = next
    writeSetting('frost', next)
    if (this.enabled) this.applySettings()
  }

  /** Set the fluid hue (degrees, continuous). */
  setFluidHue(value: number): void {
    const next = clampSetting('fluidHue', value)
    if (next === this.settings.fluidHue) return
    this.settings.fluidHue = next
    writeSetting('fluidHue', next)
    if (this.enabled) {
      this.applySettings()
      this.applyFluidPalettes()
    }
  }

  /** Set the glass dispersion tint hue (degrees, continuous). */
  setDispersionHue(value: number): void {
    const next = clampSetting('dispersionHue', value)
    if (next === this.settings.dispersionHue) return
    this.settings.dispersionHue = next
    writeSetting('dispersionHue', next)
    if (this.enabled) this.dispersion?.setTint(this.dispersionTintHue())
  }

  /** Set the glass refraction strength (0-100). */
  setDispersionRefract(value: number): void {
    const next = clampSetting('dispersionRefract', value)
    if (next === this.settings.dispersionRefract) return
    this.settings.dispersionRefract = next
    writeSetting('dispersionRefract', next)
    if (this.enabled) this.dispersion?.setRefraction(next)
  }

  /** Set the fluid depth (0-100, continuous: deep ↔ pale). */
  setFluidDepth(value: number): void {
    const next = clampSetting('fluidDepth', value)
    if (next === this.settings.fluidDepth) return
    this.settings.fluidDepth = next
    writeSetting('fluidDepth', next)
    if (this.enabled) this.applyFluidPalettes()
  }

  /** Set the background brightness (0-100: 0 = pure black, 50 = transparent, 100 = pure white). */
  setBgBrightness(value: number): void {
    const next = clampSetting('bgBrightness', value)
    if (next === this.settings.bgBrightness) return
    this.settings.bgBrightness = next
    writeSetting('bgBrightness', next)
    if (this.enabled) this.applySettings()
  }

  /** Set the backdrop source (fluid board or custom wallpaper). */
  setBackground(value: 'fluid' | 'wallpaper'): void {
    if (value === this.settings.background) return
    this.settings.background = value
    writeBackground(value)
    if (this.enabled) this.applySettings()
  }

  /** Set the wallpaper image (a data URL; empty clears it) or a large video
   *  (`idb:<id>` marker whose blob lives in IndexedDB). */
  setWallpaper(value: string): void {
    const previous = this.settings.wallpaper
    this.settings.wallpaper = value
    writeWallpaper(value)
    if (previous.startsWith('idb:') && value !== previous) {
      void deleteVideoBlob(previous.slice(4))
    }
    if (!value.startsWith('idb:') && this.videoObjectUrl !== undefined) {
      URL.revokeObjectURL(this.videoObjectUrl)
      this.videoObjectUrl = undefined
      this.videoBlobId = undefined
    }
    if (this.enabled) this.applySettings()
  }

  /** Set the wallpaper auto-tint flag (derive accent hues from the wallpaper). */
  setAutoTint(value: boolean): void {
    if (value === this.settings.autoTint) return
    this.settings.autoTint = value
    writeAutoTint(value)
    if (this.enabled) this.applySettings()
  }

  /** Set the particle-whale flag (chat-area center decoration). */
  setWhale(value: boolean): void {
    if (value === this.settings.whale) return
    this.settings.whale = value
    writeWhale(value)
    if (this.enabled) this.syncWhale()
  }

  /** Set the ambient marine-life flag (fish / bubbles / plankton). */
  setCritters(value: boolean): void {
    if (value === this.settings.critters) return
    this.settings.critters = value
    writeCritters(value)
    if (this.enabled) this.applySettings()
  }

  /** Set the interactive-mesh flag (dot-grid decoration). */
  setMesh(value: boolean): void {
    if (value === this.settings.mesh) return
    this.settings.mesh = value
    writeMesh(value)
    if (this.enabled) this.syncMesh()
  }

  /** Set the star-river particle density (0-100). */
  setStarDensity(value: number): void {
    const next = clampSetting('starDensity', value)
    if (next === this.settings.starDensity) return
    this.settings.starDensity = next
    writeSetting('starDensity', next)
    this.starRiverHandle?.setDensity(next)
  }

  /** Set the cursor-spotlight flag (pointer-tracking glass glow). */
  setSpotlight(value: boolean): void {
    if (value === this.settings.spotlight) return
    this.settings.spotlight = value
    writeSpotlight(value)
    if (this.enabled) this.applySettings()
  }

  /** Set the hover-press flag (pane sinks a touch under the cursor). */
  setPress(value: boolean): void {
    if (value === this.settings.press) return
    this.settings.press = value
    writePress(value)
    if (this.enabled) this.applySettings()
  }

  /** Set the audio-reactivity flag (mic-driven backdrop pulse). */
  setAudioReact(value: boolean): void {
    if (value === this.settings.audioReact) return
    this.settings.audioReact = value
    writeAudioReact(value)
    if (this.enabled) this.syncAudioReact()
  }

  /** Set the wallpaper blur radius (px). */
  setWallpaperBlur(value: number): void {
    const next = clampSetting('wallpaperBlur', value)
    if (next === this.settings.wallpaperBlur) return
    this.settings.wallpaperBlur = next
    writeSetting('wallpaperBlur', next)
    if (this.enabled) this.applySettings()
  }

  /** Set the wallpaper frost veil (0-100). */
  setWallpaperFrost(value: number): void {
    const next = clampSetting('wallpaperFrost', value)
    if (next === this.settings.wallpaperFrost) return
    this.settings.wallpaperFrost = next
    writeSetting('wallpaperFrost', next)
    if (this.enabled) this.applySettings()
  }

  /** Set the wallpaper frost-mask flag (readability veil + stronger blur). */
  setWallpaperMask(value: boolean): void {
    if (value === this.settings.wallpaperMask) return
    this.settings.wallpaperMask = value
    writeWallpaperMask(value)
    if (this.enabled) this.applySettings()
  }

  /** Set the frost-mask blur radius (px). */
  setWallpaperMaskBlur(value: number): void {
    const next = clampSetting('wallpaperMaskBlur', value)
    if (next === this.settings.wallpaperMaskBlur) return
    this.settings.wallpaperMaskBlur = next
    writeSetting('wallpaperMaskBlur', next)
    if (this.enabled) this.applySettings()
  }

  /** Set the frost-mask veil opacity (0-100). */
  setWallpaperMaskOpacity(value: number): void {
    const next = clampSetting('wallpaperMaskOpacity', value)
    if (next === this.settings.wallpaperMaskOpacity) return
    this.settings.wallpaperMaskOpacity = next
    writeSetting('wallpaperMaskOpacity', next)
    if (this.enabled) this.applySettings()
  }

  /** Set the video wallpaper blur radius (px). */
  setVideoBlur(value: number): void {
    const next = clampSetting('videoBlur', value)
    if (next === this.settings.videoBlur) return
    this.settings.videoBlur = next
    writeSetting('videoBlur', next)
    if (this.enabled) this.applySettings()
  }

  /** Set the video wallpaper brightness (0-100, 100 = fully lit). */
  setVideoBrightness(value: number): void {
    const next = clampSetting('videoBrightness', value)
    if (next === this.settings.videoBrightness) return
    this.settings.videoBrightness = next
    writeSetting('videoBrightness', next)
    if (this.enabled) this.applySettings()
  }

  /** After the user re-grants file access (选择视频 click on an fsa: video),
   *  drop the mount guard and re-apply so the file is re-read and played. */
  authorizeVideo(): void {
    if (this.videoObjectUrl !== undefined) {
      URL.revokeObjectURL(this.videoObjectUrl)
      this.videoObjectUrl = undefined
    }
    this.videoBlobId = undefined
    if (this.enabled) this.applySettings()
  }

  private sync(): void {
    if (this.enabled) this.mount()
    else this.unmount()
  }

  /** Write the knob-driven CSS variables and mode attributes onto <html>. */
  private applySettings(): void {
    const style = document.documentElement.style
    // Reflect the performance gate for CSS-side gating (the L1 catch-all
    // glass drops its backdrop blur under 'performance'; see the sweep in
    // mineradio.module.css). Kept in applySettings so mount, tier changes,
    // scene bundles and enable flips all ride the same write.
    document.documentElement.setAttribute('data-dsh-aqua-perf', this.settings.perf)
    style.setProperty('--dsh-aqua-blur', `${this.settings.blur}px`)
    // Frost 0-100 → a 0-1.0 alpha multiplier (50 = 1x). It is CAPPED AT 1.0:
    // the dark surfaces mix `calc(X% * var(--dsh-aqua-frost))`, so any cap
    // above 1.0 pushes every translucent dark fill toward opaque black
    // ("raising frost makes it darker"). Past the mid point the knob instead
    // drives a WHITE veil, so more frost reads as mist/light, never ink.
    style.setProperty('--dsh-aqua-frost', String(Math.min(this.settings.frost / 50, 1.0)))
    // The new-session button's frost rides the same knob, +20 points.
    style.setProperty('--dsh-aqua-surface-frost', String(Math.min((this.settings.frost + 20) / 50, 1.0)))
    // White mist veil: 0 at frost 50, ~0.4 at 100 — lightens the glass as it
    // frosts over, instead of deepening it (see glass-card gradients).
    style.setProperty('--dsh-aqua-frost-white', String(Math.max(0, (this.settings.frost - 50) / 50) * 0.4))
    // Accent hue: auto-extracted from the wallpaper when auto-tint is on and
    // a wallpaper is active, otherwise the fluid tone (spotlight/bloom) and
    // the dispersion knob.
    this.applyAccentTint()
    style.setProperty('--dsh-aqua-wallpaper-blur', `${this.settings.wallpaperBlur}px`)
    style.setProperty('--dsh-aqua-wallpaper-frost', String(this.settings.wallpaperFrost / 100))
    style.setProperty('--dsh-aqua-wallpaper-mask-blur', `${this.settings.wallpaperMaskBlur}px`)
    style.setProperty('--dsh-aqua-wallpaper-mask-veil', String(this.settings.wallpaperMaskOpacity / 100))
    // Video wallpaper: blur rides the video's own filter; brightness drives
    // the scrim veil's alpha (100 = fully lit / no veil, 0 = deepest dim,
    // capped at 0.65 so the film never goes fully black).
    style.setProperty('--dsh-aqua-video-blur', `${this.settings.videoBlur}px`)
    style.setProperty('--dsh-aqua-video-dim', String(((100 - this.settings.videoBrightness) / 100) * 0.65))
    // Background brightness: dark mode darkens (0 = pure black, 50 = off),
    // light mode brightens (50 = off, 100 = pure white) — the knob's range
    // and the overlay direction both follow the resolved scheme.
    const dark = this.dark
    style.setProperty('--dsh-aqua-brightness-black', String(dark ? Math.max(0, (50 - this.settings.bgBrightness) / 50) : 0))
    style.setProperty('--dsh-aqua-brightness-white', String(dark ? 0 : Math.max(0, (this.settings.bgBrightness - 50) / 50)))

    // Rendering mode: the float rules key off data-dsh-float; the compat
    // (generic glass) rules key off data-dsh-compat.
    const compat = this.settings.mode === 'compat'
    document.documentElement.toggleAttribute('data-dsh-float', !compat)
    document.documentElement.toggleAttribute('data-dsh-compat', compat)

    // Cursor spotlight and hover press ride the floating glass only —
    // compat keeps the stock layout, so neither effect applies there.
    document.documentElement.toggleAttribute(SPOTLIGHT_ATTRIBUTE, !compat && this.settings.spotlight && this.allowHoverFx())
    document.documentElement.toggleAttribute(PRESS_ATTRIBUTE, !compat && this.settings.press && this.allowHoverFx())

    // Backdrop source: flip the ambient container between fluid and wallpaper.
    const ambient = document.querySelector<HTMLElement>('[data-dsh-aqua-ambient]')
    if (ambient !== null) ambient.dataset.background = this.settings.background
    if (ambient !== null) ambient.dataset.critters = this.settings.critters && this.allowDecor() ? 'on' : 'off'
    // The wallpaper may be an image or a video: images and small videos are
    // data URLs; large videos are `idb:<id>` markers (blob in IndexedDB);
    // File System Access videos are `fsa:<name>` markers (the handle lives
    // in IndexedDB and re-reads the original file).
    const wallpaper = this.settings.wallpaper
    const isVideo = wallpaper.startsWith('data:video/') || wallpaper.startsWith('idb:') || wallpaper.startsWith('fsa:')
    const wallpaperLayer = document.querySelector<HTMLElement>('[data-dsh-aqua-wallpaper-layer]')
    if (wallpaperLayer !== null) {
      wallpaperLayer.dataset.background = this.settings.background
      wallpaperLayer.dataset.media = isVideo ? 'video' : 'image'
    }
    // Mirror the wallpaper state onto <html> so the stylesheet can scope
    // video-mode readability rules (bubble plates) without touching the app.
    const wallpaperOn = this.settings.background === 'wallpaper' && wallpaper !== ''
    document.documentElement.toggleAttribute('data-dsh-aqua-wallpaper', wallpaperOn)
    // Frost mask: readable frosted glass over the wallpaper (blur + veil) and
    // the particle stage is silenced while it is on.
    document.documentElement.toggleAttribute('data-dsh-aqua-wallpaper-mask', wallpaperOn && this.settings.wallpaperMask)
    if (wallpaperOn) {
      document.documentElement.setAttribute('data-dsh-aqua-media', isVideo ? 'video' : 'image')
    } else {
      document.documentElement.removeAttribute('data-dsh-aqua-media')
    }
    const img = document.querySelector<HTMLImageElement>('[data-dsh-aqua-wallpaper-img]')
    if (img !== null) {
      if (this.settings.background === 'wallpaper' && wallpaper !== '' && !isVideo) {
        img.src = wallpaper
      } else {
        img.removeAttribute('src')
      }
    }
    const video = document.querySelector<HTMLVideoElement>('[data-dsh-aqua-wallpaper-video]')
    if (video !== null) {
      if (this.settings.background === 'wallpaper' && isVideo) {
        if (wallpaper.startsWith('idb:')) {
          const id = wallpaper.slice(4)
          if (this.videoBlobId === id && this.videoObjectUrl !== undefined) {
            // Already mounted — never reload/revoke on repeated applySettings
            // runs (knob tweaks would otherwise restart the video).
          } else {
            void loadVideoBlob(id).then((blob) => {
              if (blob === null) return
              if (this.settings.wallpaper !== wallpaper) return // stale load
              const url = URL.createObjectURL(blob)
              if (this.videoObjectUrl !== undefined) URL.revokeObjectURL(this.videoObjectUrl)
              this.videoObjectUrl = url
              this.videoBlobId = id
              video.setAttribute('src', url)
              this.configureWallpaperVideo(video)
            })
          }
        } else if (wallpaper.startsWith('fsa:')) {
          if (this.videoBlobId === wallpaper && this.videoObjectUrl !== undefined) {
            // Already mounted — knob tweaks must not reload the file.
          } else {
            void loadVideoHandle().then(async (handle) => {
              if (handle === null) return
              if (this.settings.wallpaper !== wallpaper) return // stale load
              try {
                // The browser remembers the file authorization; only a live
                // grant lets us re-read the original file automatically.
                const permission = await handle.queryPermission({ mode: 'read' })
                if (permission !== 'granted') return // re-authorize on 选择视频 click
                const file = await handle.getFile()
                const url = URL.createObjectURL(file)
                if (this.videoObjectUrl !== undefined) URL.revokeObjectURL(this.videoObjectUrl)
                this.videoObjectUrl = url
                this.videoBlobId = wallpaper
                video.setAttribute('src', url)
                this.configureWallpaperVideo(video)
              } catch {
                /* file moved/deleted or access revoked — stays empty until re-picked */
              }
            })
          }
        } else if (video.getAttribute('src') !== wallpaper) {
          video.setAttribute('src', wallpaper)
          this.configureWallpaperVideo(video)
        }
      } else {
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
    }

    // Re-run wallpaper color extraction when the source changes.
    this.ensureWallpaperTint()
  }

  /** The wallpaper plays as a plain <video> element (the browser's own
   *  decoder, no player chrome at all): looping on, cover fill via CSS, and
   *  autoplay with a muted fallback where policy requires it. A direct
   *  element (not an iframe) keeps backdrop-filter working over it, so the
   *  glass panels stay frosted above the video. */
  private configureWallpaperVideo(video: HTMLVideoElement): void {
    video.loop = true
    if (!video.paused) return
    void video.play().catch(() => {
      // Autoplay policy blocked unmuted playback — mute and retry.
      video.muted = true
      void video.play().catch(() => { /* ignore */ })
    })
  }

  /** The hue driving the spotlight glow + ambient bloom right now. */
  private accentHue(): number {
    if (this.settings.autoTint && this.settings.background === 'wallpaper'
      && this.settings.wallpaper !== '' && this.extractedHue !== undefined) {
      return this.extractedHue
    }
    return ((this.settings.fluidHue + HUE_BASE) % 360 + 360) % 360
  }

  /** The dispersion edge-tint hue (auto-extracted, or the user's knob). */
  private dispersionTintHue(): number {
    if (this.settings.autoTint && this.settings.background === 'wallpaper'
      && this.settings.wallpaper !== '' && this.extractedHue !== undefined) {
      return this.extractedHue
    }
    return ((this.settings.dispersionHue % 360) + 360) % 360
  }

  /** Write the hue-driven accent vars (spotlight glow + bloom + dispersion). */
  private applyAccentTint(): void {
    const glowHue = this.accentHue()
    const style = document.documentElement.style
    // The champagne-bloom hue drives the ambient gold behind the glass,
    // scoped to amber→mint so the brand stays warm.
    style.setProperty('--dsh-aqua-bloom-h', String(((glowHue - 44) * 0.5 + 44 + 360) % 360))
    style.setProperty('--dsh-aqua-spot-color', this.dark
      ? `hsla(${glowHue}, 90%, 62%, 0.17)`
      : `hsla(${glowHue}, 90%, 45%, 0.16)`)
    this.dispersion?.setTint(this.dispersionTintHue())
  }

  /** Kick off (or clear) wallpaper color extraction, guarded by source. */
  private ensureWallpaperTint(): void {
    const wallpaper = this.settings.wallpaper
    const active = this.settings.autoTint && this.settings.background === 'wallpaper' && wallpaper !== ''
    if (!active) {
      if (this.extractedHue !== undefined || this.extractedWallpaper !== undefined) {
        this.extractedHue = undefined
        this.extractedWallpaper = undefined
        this.applyAccentTint()
      }
      return
    }
    if (this.extractedWallpaper === wallpaper) return
    this.extractedWallpaper = wallpaper
    void this.extractWallpaperTint(wallpaper)
  }

  /** Extract the dominant hue and repaint the accents (async, guarded). */
  private async extractWallpaperTint(wallpaper: string): Promise<void> {
    const isVideo = wallpaper.startsWith('data:video/') || wallpaper.startsWith('idb:') || wallpaper.startsWith('fsa:')
    const hue = isVideo ? await this.extractVideoHue() : await this.extractImageHue(wallpaper)
    if (this.settings.wallpaper !== wallpaper) return // stale load
    this.extractedHue = hue ?? undefined
    this.applyAccentTint()
  }

  /** Draw a wallpaper image into the extractor. */
  private extractImageHue(dataUrl: string): Promise<number | null> {
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve(extractDominantHue(img))
      img.onerror = () => resolve(null)
      img.src = dataUrl
    })
  }

  /** Draw the wallpaper video's first available frame into the extractor. */
  private extractVideoHue(): Promise<number | null> {
    return new Promise((resolve) => {
      const video = document.querySelector<HTMLVideoElement>('[data-dsh-aqua-wallpaper-video]')
      if (video === null) {
        resolve(null)
        return
      }
      const draw = (): void => resolve(extractDominantHue(video))
      if (video.readyState >= 2) {
        draw()
        return
      }
      video.addEventListener('loadeddata', draw, { once: true })
      video.addEventListener('error', () => resolve(null), { once: true })
    })
  }

  /** Apply the mode's token layer (floating palette, or translucent compat). */
  private applyTokens(): void {
    this.tokenDisposer?.()
    const base = this.settings.mode === 'compat' ? COMPAT_TOKEN_OVERRIDES : MINERADIO_TOKEN_OVERRIDES
    this.tokenDisposer = this.ctx.theme.overrideTokens(
      OVERRIDE_SOURCE,
      { ...base, ...this.inkOverrides() },
    )
  }

  /** The text-ink override for the current preset: redefines the warm ink
   *  tokens only; every other token falls through to the base layer. */
  private inkOverrides(): ThemeTokenOverrides {
    const p = textInkPalette(this.settings.textStyle, this.settings.customTextColor)
    return {
      '--dsw-alias-label-primary': { light: p.light.primary, dark: p.dark.primary },
      '--dsw-alias-label-secondary': { light: p.light.secondary, dark: p.dark.secondary },
      '--dsw-alias-label-tertiary': { light: p.light.tertiary, dark: p.dark.tertiary },
      '--dsw-alias-label-caption': { light: p.light.caption, dark: p.dark.caption },
      '--dsw-alias-label-dimmed': { light: p.light.dimmed, dark: p.dark.dimmed },
      '--dsw-alias-label-primary-bluish': { light: p.light.bluish, dark: p.dark.bluish },
      '--dsw-alias-label-primary-dimmed': { light: p.light.primaryDimmed, dark: p.dark.primaryDimmed },
    }
  }

  private mount(): void {
    document.documentElement.setAttribute(MINERADIO_ATTRIBUTE, '')
    ensureAmbientScene()
    ensurePageFades()
    this.applySettings()
    this.applyTokens()
    this.mountFluid()
    this.startSeamStamper()
    this.startSpotlightFeed()
    this.startRoleCensus()
    this.syncMotionLayers()
    this.syncRainbowDrift()
  }

  /** Performance / balanced keep the last fluid frame; vivid runs the loop. */
  private allowFluidLoop(): boolean {
    return this.settings.perf === 'vivid'
  }

  /** Balanced + vivid keep stars / drift / dispersion / specular. */
  private allowMotionFx(): boolean {
    return this.settings.perf !== 'performance'
  }

  /** Only vivid mounts the optional extras (whale / mesh / audio). */
  private allowDecor(): boolean {
    return this.settings.perf === 'vivid'
  }

  /** Hover glow / tilt stay off in the performance gate. */
  private allowHoverFx(): boolean {
    return this.settings.perf !== 'performance'
  }

  /** Mount or drop motion layers to match the performance gate. */
  private syncMotionLayers(): void {
    this.syncStarRiver()
    this.syncCinemaDrift()
    this.syncGlassDispersion()
    this.syncSpecularParallax()
    this.syncWhale()
    this.syncMesh()
    this.syncAudioReact()
    this.mainFluid?.setRunning(this.allowFluidLoop())
  }

  /** Mount the Mineradio star-river particle stage when the gate allows it. */
  private syncStarRiver(): void {
    if (this.enabled && this.allowMotionFx()) {
      if (this.starRiverHandle !== undefined) return
      const ambient = document.querySelector<HTMLElement>('[data-dsh-aqua-ambient]')
      if (ambient === null) return
      this.starRiverHandle = mountStarRiver(ambient, { dark: this.dark, density: this.settings.starDensity })
      return
    }
    this.starRiverHandle?.dispose()
    this.starRiverHandle = undefined
  }

  /** Start or stop the cinematic camera drift. */
  private syncCinemaDrift(): void {
    if (this.enabled && this.allowMotionFx()) {
      if (this.cinemaDrift !== undefined) return
      const ambient = document.querySelector<HTMLElement>('[data-dsh-aqua-ambient]')
      if (ambient === null) return
      this.cinemaDrift = startCinemaDrift(ambient)
      return
    }
    this.cinemaDrift?.dispose()
    this.cinemaDrift = undefined
  }

  /** Start or stop the glass chromatic-dispersion filter. */
  private syncGlassDispersion(): void {
    if (this.enabled && this.allowMotionFx()) {
      if (this.dispersion !== undefined) return
      this.dispersion = startGlassDispersion()
      this.dispersion.setTint(this.dispersionTintHue())
      this.dispersion.setRefraction(this.settings.dispersionRefract)
      return
    }
    this.dispersion?.dispose()
    this.dispersion = undefined
  }

  /** Start or stop the specular-highlight cursor parallax. */
  private syncSpecularParallax(): void {
    if (this.enabled && this.allowHoverFx()) {
      if (this.specularParallaxDisposer !== undefined) return
      this.specularParallaxDisposer = startSpecularParallax()
      return
    }
    this.specularParallaxDisposer?.()
    this.specularParallaxDisposer = undefined
  }

  /** Mount or drop the particle whale to match enabled + the whale flag.
   *  Gated on allowMotionFx (balanced and vivid), not the vivid-only
   *  allowDecor, so the golden whale rides along on the default tier. */
  private syncWhale(): void {
    if (this.enabled && this.settings.whale && this.allowMotionFx()) {
      if (this.whaleHandle !== undefined) return
      const ambient = document.querySelector<HTMLElement>('[data-dsh-aqua-ambient]')
      if (ambient === null) return
      this.whaleHandle = mountWhale(ambient, this.dark)
    } else {
      this.whaleHandle?.dispose()
      this.whaleHandle = undefined
    }
  }

  /** Mount or drop the interactive mesh to match enabled + the mesh flag. */
  private syncMesh(): void {
    if (this.enabled && this.settings.mesh && this.allowDecor()) {
      if (this.meshHandle !== undefined) return
      const ambient = document.querySelector<HTMLElement>('[data-dsh-aqua-ambient]')
      if (ambient === null) return
      this.meshHandle = mountMesh(ambient)
    } else {
      this.meshHandle?.dispose()
      this.meshHandle = undefined
    }
  }

  /** Start or stop the mic audio feed to match enabled + the audioReact flag.
   *  The feed routes bass → fluid, mids/highs → star river, and overall
   *  loudness → a CSS var that lifts the spotlight glow. */
  private syncAudioReact(): void {
    const root = document.documentElement
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const shouldRun = this.enabled && this.settings.audioReact && this.allowDecor() && !reducedMotion
    if (shouldRun) {
      if (this.audioHandle !== undefined) return
      root.dataset.dshAquaAudioStatus = 'starting'
      this.audioHandle = createAudioReactivity((env) => {
        // Only the star particles pulse with the music — bass drives the hop,
        // treble the sparkle. The fluid and spotlight glow stay audio-free.
        this.starRiverHandle?.setAudio(env.low, env.high)
        // Diagnostic: exposes the live envelope (low,high,volume) for DevTools.
        root.dataset.dshAquaAudioEnv =
          `${env.low.toFixed(2)},${env.high.toFixed(2)},${env.volume.toFixed(2)}`
      })
      void this.audioHandle.start().then((ok) => {
        if (ok) {
          root.dataset.dshAquaAudioStatus = 'running'
        } else {
          // Mic denied / no device: drop the inert handle so a re-toggle retries.
          root.dataset.dshAquaAudioStatus = 'failed'
          this.audioHandle?.dispose()
          this.audioHandle = undefined
        }
      })
    } else {
      root.dataset.dshAquaAudioStatus = !this.enabled ? 'theme-off'
        : !this.settings.audioReact ? 'toggle-off'
          : 'reduced-motion'
      this.audioHandle?.dispose()
      this.audioHandle = undefined
      root.style.removeProperty('--dsh-aqua-audio-glow')
      delete root.dataset.dshAquaAudioEnv
    }
  }

  private unmount(): void {
    document.documentElement.removeAttribute(MINERADIO_ATTRIBUTE)
    document.documentElement.removeAttribute('data-dsh-float')
    document.documentElement.removeAttribute('data-dsh-compat')
    document.documentElement.removeAttribute('data-dsh-aqua-wallpaper')
    document.documentElement.removeAttribute('data-dsh-aqua-wallpaper-mask')
    document.documentElement.removeAttribute('data-dsh-aqua-media')
    document.documentElement.removeAttribute(SPOTLIGHT_ATTRIBUTE)
    document.documentElement.removeAttribute(PRESS_ATTRIBUTE)
    // Drop every role stamp before the attribute gate closes, so an unmounted
    // theme leaves no residue behind.
    this.censusHandle?.dispose()
    this.censusHandle = undefined
    this.spotlightDisposer?.()
    this.spotlightDisposer = undefined
    this.starRiverHandle?.dispose()
    this.starRiverHandle = undefined
    this.cinemaDrift?.dispose()
    this.cinemaDrift = undefined
    this.dispersion?.dispose()
    this.dispersion = undefined
    this.specularParallaxDisposer?.()
    this.specularParallaxDisposer = undefined
    this.whaleHandle?.dispose()
    this.whaleHandle = undefined
    this.meshHandle?.dispose()
    this.meshHandle = undefined
    this.audioHandle?.dispose()
    this.audioHandle = undefined
    this.stopRainbowDrift()
    document.documentElement.style.removeProperty('--dsh-aqua-audio-glow')
    delete document.documentElement.dataset.dshAquaAudioEnv
    delete document.documentElement.dataset.dshAquaAudioStatus
    this.tokenDisposer?.()
    this.tokenDisposer = undefined
    if (this.videoObjectUrl !== undefined) {
      URL.revokeObjectURL(this.videoObjectUrl)
      this.videoObjectUrl = undefined
      this.videoBlobId = undefined
    }
    this.teardownFluid()
    removeAmbientScene()
    removePageFades()
    this.seamDisposer?.()
    this.seamDisposer = undefined
  }

  /** Attach the fluid shader and the interaction feeds. */
  private mountFluid(): void {
    const mainCanvas = document.querySelector<HTMLCanvasElement>('[data-dsh-aqua-fluid-canvas]')
    try {
      if (mainCanvas !== null) this.mainFluid = attachFluidShader(mainCanvas, this.fluidParams())
      // Palette follows the Appearance switch via the layer-lifecycle
      // `theme/change` listener (which also refreshes the brightness overlay).
      this.applyFluidPalettes()
      if (this.mainFluid !== undefined && mainCanvas !== null) {
        this.interactionDisposer = attachFluidInteractions({
          main: this.mainFluid,
          mainCanvas,
        })
      }
    } catch {
      // A GPU / driver failure must never take the glass theme down with it:
      // the ambient CSS wash still paints, only the WebGL water is skipped.
      this.mainFluid = undefined
    }
  }

  private teardownFluid(): void {
    this.interactionDisposer?.()
    this.interactionDisposer = undefined
    this.mainFluid?.dispose()
    this.mainFluid = undefined
  }

  private fluidParams(): FluidParams {
    // Continuous hue + depth drive the palette through HSL interpolation —
    // the depth lives in the colors, so the canvas needs no global filter.
    // The rainbow scene drifts its own hue; the stored fluidHue knob stays
    // byte-stable so scenes and presets keep their exact colors.
    const hue = ((this.settings.fluidHue) % 360 + 360) % 360
    const depth = this.settings.rainbow ? Math.max(this.settings.fluidDepth, 22) : this.settings.fluidDepth
    const tones = fluidToneColors(this.dark, hue, depth)
    if (!this.settings.rainbow) return { ...SITE_FLUID_PARAMS, ...tones }
    // Rainbow uses a dedicated VIVID palette fed by the live shuffled triad —
    // three independent hues at equal saturation/lightness, redrawn every few
    // seconds. The legibility palette above crushes its third stop to
    // near-black, so it would hide one colour of the mix.
    return { ...SITE_FLUID_PARAMS, ...vividRainbowColors(this.rainbowTriad, depth) }
  }

  /** Periodically draw a fresh random three-colour combination and ease into
   *  it. Does not rewrite the stored knob. */
  private syncRainbowDrift(): void {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const should = this.enabled && this.settings.rainbow && this.settings.background === 'fluid' && !reduced
    if (!should) {
      this.stopRainbowDrift()
      return
    }
    if (this.rainbowRaf !== 0) return
    const base = this.settings.fluidHue
    this.rainbowTriad = [base, base + 120, base + 240]
    this.rainbowFrom = [...this.rainbowTriad] as [number, number, number]
    this.rainbowTo = [...this.rainbowTriad] as [number, number, number]
    this.rainbowBlend = 1
    const started = performance.now()
    this.rainbowShuffleAt = started
    this.rainbowTuneAt = 0
    const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
    const tick = (now: number): void => {
      this.rainbowRaf = requestAnimationFrame(tick)
      // Start a new cross-fade when the held combination has been shown long
      // enough and the previous ease has settled.
      if (this.rainbowBlend >= 1 && now - this.rainbowShuffleAt >= RAINBOW_SHUFFLE_MS) {
        this.rainbowFrom = [...this.rainbowTriad] as [number, number, number]
        this.rainbowTo = randomTriad()
        this.rainbowTuneAt = now
        this.rainbowBlend = 0
        this.rainbowShuffleAt = now
      }
      if (this.rainbowBlend < 1) {
        const t = Math.min(1, (now - this.rainbowTuneAt) / RAINBOW_EASE_MS)
        const k = ease(t)
        this.rainbowTriad = this.rainbowTo.map((to, i) =>
          this.rainbowFrom[i] + hueArc(this.rainbowFrom[i], to) * k) as [number, number, number]
        this.rainbowBlend = t
        this.applyFluidPalettes()
      }
    }
    this.rainbowRaf = requestAnimationFrame(tick)
  }

  private stopRainbowDrift(): void {
    if (this.rainbowRaf === 0) return
    cancelAnimationFrame(this.rainbowRaf)
    this.rainbowRaf = 0
  }

  private applyFluidPalettes(): void {
    this.mainFluid?.setParams(this.fluidParams())
  }

  /** Stamp the data-* seams the stylesheet keys off (self-contained mode). */
  private startSeamStamper(): void {
    if (this.seamDisposer !== undefined) return
    this.seamDisposer = startSeamStamper()
  }

  /** Attach the cursor-spotlight pointer feeds (idempotent per mount). */
  private startSpotlightFeed(): void {
    if (this.spotlightDisposer !== undefined) return
    this.spotlightDisposer = startSpotlight()
  }

  /**
   * Start the runtime role census (idempotent per mount).
   *
   * This is the coverage engine: it reads what the host actually paints, stamps a
   * role attribute, and the stylesheet dresses by role with `!important` so a
   * declaration wins on priority rather than on a specificity contest it cannot
   * reliably win. It runs after the seams and the token layer so it can see their
   * effect, and it skips faces that already wear the family rim — the token layer
   * and the hand-written rules have already dressed those, and re-dressing them
   * is what flattened the session header in an earlier revision.
   */
  private startRoleCensus(): void {
    if (this.censusHandle !== undefined) return
    this.censusHandle = startRoleCensus()
  }

  /** Role counters for the console API (`__mineradioCensus()`). */
  censusStats(): CensusStats {
    return this.censusHandle?.stats() ??
      { measured: 0, stamped: 0, handDressed: 0, pending: 0,
        byRole: { ground: 0, structure: 0, pane: 0, overlay: 0, control: 0, chip: 0 } }
  }

  /** Force a fresh census pass (after a host repaint the memo missed). */
  censusRescan(): CensusStats {
    this.censusHandle?.rescan()
    return this.censusStats()
  }
}
