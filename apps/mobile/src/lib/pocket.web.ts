/** The browser version is a development preview, so this lasts as long as the tab. */
const KEY = 'pocket';
export const readPocket = () => Promise.resolve(sessionStorage.getItem(KEY));
export const writePocket = (text: string) => {
  sessionStorage.setItem(KEY, text);
  return Promise.resolve();
};
export const emptyPocket = () => {
  sessionStorage.removeItem(KEY);
  return Promise.resolve();
};
