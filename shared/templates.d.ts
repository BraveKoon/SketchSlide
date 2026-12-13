import type { Slide } from './deck.js';
export interface TemplateInfo { id: string; name: string; category: string; make: () => Slide }
export const CATEGORIES: ReadonlyArray<{ id: string; label: string }>;
export const TEMPLATES: ReadonlyArray<TemplateInfo>;
export const BLANK_TEMPLATE: TemplateInfo;
export const STARTER_TEMPLATES: string[];
export function getTemplate(id: string): TemplateInfo | undefined;
export function slideFromTemplate(id: string): Slide;
export function templatesByCategory(category: string): TemplateInfo[];
