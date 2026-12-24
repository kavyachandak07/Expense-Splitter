const LONGEST_SIDE = 1600; // pixels. Small print on a bill is still readable
const JPEG_QUALITY = 0.85;

/**
 * A smaller copy of a photo: about 300 KB instead of 5 MB, which matters on hostel WiFi.
 *
 * Drawing it again also leaves out what phones hide in a photo, such as where it was taken.
 */
export async function shrinkPhoto(photo: File): Promise<Blob> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(photo);
  } catch {
    throw new Error("This file can't be opened as a photo. Try a JPEG or PNG.");
  }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "white"; // JPEG has no transparency; without this it would turn black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", JPEG_QUALITY));
  if (small === null) throw new Error("This photo is too large for your browser. Try a smaller one.");
  return small;
}
