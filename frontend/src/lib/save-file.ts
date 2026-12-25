/** Lets the browser save a file that was made or loaded by the app. */
export function saveFile(content: Blob, name: string): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers start the download a moment later.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}
