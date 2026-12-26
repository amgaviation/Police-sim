import type { Standing } from './notify';

/** A browser gets no notifications. Email carries what matters. */
export const standing = (): Promise<Standing> => Promise.resolve('none');
export const turnOn = standing;
export const registerPhone = (): Promise<void> => Promise.resolve();
