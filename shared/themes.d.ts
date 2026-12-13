export type ColorToken = 'bg' | 'surface' | 'text' | 'sub' | 'accent' | 'accent2' | 'line';
export interface Theme { id: string; name: string; colors: Record<ColorToken, string>; fonts: { heading: string; body: string } }
export interface FontFamily { id: string; label: string; css: string; ios: string | undefined; pptx: string }
export const COLOR_TOKENS: ColorToken[];
export const THEMES: ReadonlyArray<{ id: string; name: string; colors: Record<ColorToken, string> }>;
export const FONTS: Record<string, FontFamily>;
export const FONT_PAIRS: ReadonlyArray<{ id: string; name: string; heading: string; body: string }>;
export const DEFAULT_THEME_ID: string;
export function getTheme(id: string): Theme;
export function resolveColor(theme: Theme | undefined, ref: string | null | undefined): string | null;
export function fontFor(theme: Theme | undefined, role: 'heading' | 'body'): FontFamily;
export function readableOn(hex: string): string;
