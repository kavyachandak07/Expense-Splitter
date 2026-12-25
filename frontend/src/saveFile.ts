/** Saves data as a file, by clicking an invisible download link. Browsers have no direct way. */
export function saveFile(data: Blob, name: string): void {
  const url = URL.createObjectURL(data); // a temporary address for data in the browser's memory
  const link = document.createElement("a");
  link.href = url;
  link.download = name.replace(/[\\/:*?"<>|]/g, "-"); // not allowed in file names on Windows
  link.click();
  // Not at once: some browsers only start reading the address after this function has ended.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
