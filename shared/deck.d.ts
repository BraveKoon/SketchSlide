import type { Theme } from './themes.js';
export const FORMAT: 'sketchslide';
export const VERSION: number;
export const SLIDE_W: 1280;
export const SLIDE_H: 720;
export const MIN_SIZE: number;
export function newId(prefix?: string): string;

interface Box { id: string; x: number; y: number; w: number; h: number }
export interface TextEl extends Box {
  type: 'text'; text: string; size: number; bold: boolean; italic: boolean; align: 'left' | 'center' | 'right';
  valign: 'top' | 'middle' | 'bottom'; color: string; font: 'heading' | 'body'; bullet: boolean; lineHeight: number;
}
export type ShapeKind = 'rect' | 'round' | 'ellipse' | 'triangle' | 'arrow' | 'star' | 'line';
export interface ShapeEl extends Box { type: 'shape'; shape: ShapeKind; fill: string | null; stroke: string | null; strokeWidth: number; radius: number }
export interface ImageEl extends Box { type: 'image'; assetId: string | null; fit: 'cover' | 'contain'; radius: number }
export interface TableEl extends Box { type: 'table'; rows: string[][]; headerRow: boolean; size: number; headerFill: string; headerColor: string; stripe: boolean }
export type Element = TextEl | ShapeEl | ImageEl | TableEl;
export interface Slide { id: string; hidden: boolean; notes: string; bg: string | null; elements: Element[] }
export interface Asset { mime: 'image/jpeg' | 'image/png'; data: string; width: number; height: number }
export interface Deck {
  format: 'sketchslide'; version: number; id: string; title: string; theme: Theme; slides: Slide[];
  assets: Record<string, Asset>; createdAt: string; updatedAt: string;
}
export interface Rect { x: number; y: number; w: number; h: number }

export function makeText(props?: Partial<TextEl>): TextEl;
export function makeShape(props?: Partial<ShapeEl>): ShapeEl;
export function makeImage(props?: Partial<ImageEl>): ImageEl;
export function makeTable(props?: Partial<TableEl>): TableEl;
export function makeSlide(props?: Partial<Slide>): Slide;
export function fitInside(w: number, h: number, maxW?: number, maxH?: number): Rect;
export function createDeck(opts?: { title?: string; themeId?: string; slides?: Slide[] }): Deck;
export function loadDeck(input: unknown): Deck;
export function saveDeckJson(deck: Deck): string;
export function visibleSlides(deck: Deck): Slide[];
export function findElement(slide: Slide | undefined, id: string): Element | undefined;
export function slideTitle(slide: Slide): string;
export function slideBg(deck: Deck, slide: Slide): string;
