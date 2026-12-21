import type { DecodeHintType } from '@zxing/library';

const MAX_EDGE = 2400;
const MAX_FILE_BYTES = 30 * 1024 * 1024;

async function drawSource(file: File): Promise<HTMLCanvasElement> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Choose a photo file, such as a JPEG or PNG.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('That photo is larger than 30 MB. Pick a smaller image.');
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('empty image');
    }

    // Capping the long edge keeps the four rotation passes affordable on phones
    // while leaving barcode bars well above one pixel wide.
    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('canvas unavailable');

    // Transparent PNGs would otherwise turn black and swallow dark bars.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    throw new Error('That image could not be opened. Try a JPEG or PNG photo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function rotateCanvas(source: HTMLCanvasElement, quarterTurns: number): HTMLCanvasElement {
  if (quarterTurns === 0) return source;
  const swap = quarterTurns % 2 === 1;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? source.height : source.width;
  canvas.height = swap ? source.width : source.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available in this browser.');
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((quarterTurns * Math.PI) / 2);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

function grayscale(canvas: HTMLCanvasElement): Uint8ClampedArray {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is not available in this browser.');
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const luminances = new Uint8ClampedArray(canvas.width * canvas.height);
  for (let pixel = 0, offset = 0; offset < data.length; pixel += 1, offset += 4) {
    const red = data[offset] ?? 0;
    const green = data[offset + 1] ?? 0;
    const blue = data[offset + 2] ?? 0;
    luminances[pixel] = (red * 77 + green * 150 + blue * 29) >> 8;
  }
  return luminances;
}

export async function decodeBarcodeFromPhoto(file: File): Promise<string | null> {
  const source = await drawSource(file);
  const library = await import('@zxing/library');

  const hints = new Map<DecodeHintType, unknown>();
  hints.set(library.DecodeHintType.POSSIBLE_FORMATS, [
    library.BarcodeFormat.EAN_13,
    library.BarcodeFormat.EAN_8,
    library.BarcodeFormat.UPC_A,
    library.BarcodeFormat.UPC_E,
    library.BarcodeFormat.CODE_128,
    library.BarcodeFormat.DATA_MATRIX,
    library.BarcodeFormat.QR_CODE,
    library.BarcodeFormat.RSS_14,
    library.BarcodeFormat.RSS_EXPANDED,
  ]);
  hints.set(library.DecodeHintType.ASSUME_GS1, true);
  hints.set(library.DecodeHintType.TRY_HARDER, true);

  const reader = new library.MultiFormatReader();
  const binarizers = [library.HybridBinarizer, library.GlobalHistogramBinarizer];

  // Photos can land in any orientation, and packages mix high-contrast ink
  // with glossy, uneven lighting. Try the four quarter turns with both
  // binarizers before deciding the photo has no readable code.
  for (const turns of [0, 1, 2, 3]) {
    const canvas = rotateCanvas(source, turns);
    const luminances = grayscale(canvas);
    for (const Binarizer of binarizers) {
      try {
        const luminanceSource = new library.RGBLuminanceSource(luminances, canvas.width, canvas.height);
        const bitmap = new library.BinaryBitmap(new Binarizer(luminanceSource));
        const result = reader.decode(bitmap, hints);
        const text = result.getText().trim();
        if (text) return text;
      } catch {
        // ZXing signals not-found, checksum and format misses by throwing; each
        // miss simply advances to the next orientation or binarizer.
      }
    }
  }
  return null;
}
