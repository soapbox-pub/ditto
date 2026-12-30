// Values of an example's body, for its drawing.

import type { ComponentType } from 'react';

import type { RegisteredKind } from '../../kinds/all';

export type Drawing = ComponentType<{ body: RegisteredKind['body'] }>;

export const text = (x: unknown): string => String(x);
export const list = (x: unknown): string[] => (Array.isArray(x) ? x.map(text) : []);
