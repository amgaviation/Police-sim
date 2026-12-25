export function shareFile(name: string, text: string, type = 'text/csv'): Promise<void> {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
  return Promise.resolve();
}
export const dropShared = () => undefined;
