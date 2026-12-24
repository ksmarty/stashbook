import { prepareZXingModule, readBarcodes, type ReadInputBarcodeFormat, type ReaderOptions } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

const MAX_EDGE = 3000;
const MAX_FILE_BYTES = 30 * 1024 * 1024;

const PHOTO_FORMATS: ReadInputBarcodeFormat[] = [
  'DataBarExp',
  'DataBar',
  'DataBarLtd',
  'DataBarExpStk',
  'EAN13',
  'EAN8',
  'UPCA',
  'UPCE',
  'Code128',
  'DataMatrix',
  'QRCode',
];

let decoderReady: Promise<unknown> | null = null;

function ensureDecoder(): Promise<unknown> {
  if (!decoderReady) {
    decoderReady = prepareZXingModule({
      // Serve the WASM from the app bundle so photo scanning also works offline.
      overrides: {
        locateFile: (path: string) => (path.endsWith('.wasm') ? wasmUrl : path),
      },
      fireImmediately: true,
    }).catch((error: unknown) => {
      decoderReady = null;
      throw error;
    });
  }
  return decoderReady;
}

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

function imageDataFor(canvas: HTMLCanvasElement): ImageData {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is not available in this browser.');
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function firstValidText(results: Awaited<ReturnType<typeof readBarcodes>>): string | null {
  for (const result of results) {
    if (!result.isValid) continue;
    const text = result.text.trim();
    if (text) return text;
  }
  return null;
}

function cropImageData(
  source: ImageData,
  x: number,
  y: number,
  width: number,
  height: number,
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const start = ((y + row) * source.width + x) * 4;
    data.set(source.data.subarray(start, start + width * 4), row * width * 4);
  }
  return new ImageData(data, width, height);
}

export async function decodeBarcodeFromPhoto(file: File): Promise<string | null> {
  const canvas = await drawSource(file);
  const image = imageDataFor(canvas);
  await ensureDecoder();

  const fullImageOptions: ReaderOptions[] = [
    {
      formats: PHOTO_FORMATS,
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      tryDownscale: false,
      binarizer: 'LocalAverage',
      textMode: 'HRI',
    },
    {
      formats: PHOTO_FORMATS,
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      tryDownscale: false,
      binarizer: 'GlobalHistogram',
      textMode: 'HRI',
    },
    {
      formats: PHOTO_FORMATS,
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      tryDownscale: false,
      binarizer: 'FixedThreshold',
      textMode: 'HRI',
    },
  ];

  for (const options of fullImageOptions) {
    const text = firstValidText(await readBarcodes(image, options));
    if (text) return text;
  }

  // Small or off-centre barcodes can disappear in the full-frame scan, so also
  // check overlapping horizontal and vertical bands.
  const croppedOptions: ReaderOptions = {
    formats: PHOTO_FORMATS,
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    tryDownscale: false,
    binarizer: 'LocalAverage',
    textMode: 'HRI',
  };
  const thirdWidth = Math.ceil(image.width / 3);
  const thirdHeight = Math.ceil(image.height / 3);
  const stepX = Math.max(1, Math.floor(thirdWidth * 0.1));
  const stepY = Math.max(1, Math.floor(thirdHeight * 0.1));

  const crops: Array<[number, number, number, number]> = [];
  for (let band = 0; band < 3; band += 1) {
    const y = Math.min(image.height - thirdHeight, band * thirdHeight);
    crops.push([0, Math.max(0, y), image.width, Math.min(image.height - y, thirdHeight + stepY)]);
    const x = Math.min(image.width - thirdWidth, band * thirdWidth);
    crops.push([Math.max(0, x), 0, Math.min(image.width - x, thirdWidth + stepX), image.height]);
  }

  for (const [x, y, width, height] of crops) {
    if (width <= 0 || height <= 0) continue;
    const cropped = cropImageData(image, x, y, width, height);
    const text = firstValidText(await readBarcodes(cropped, croppedOptions));
    if (text) return text;
  }

  return null;
}

const frameOptions: ReaderOptions[] = [
  {
    formats: PHOTO_FORMATS,
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    tryDownscale: true,
    tryDenoise: true,
    binarizer: 'LocalAverage',
    textMode: 'HRI',
    maxNumberOfSymbols: 1,
  },
  {
    formats: PHOTO_FORMATS,
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    tryDownscale: true,
    tryDenoise: true,
    binarizer: 'GlobalHistogram',
    textMode: 'HRI',
    maxNumberOfSymbols: 1,
  },
];

/**
 * Decodes one camera frame. Live scanning runs the same zxing-wasm engine as
 * photo upload, so QR codes and dense GS1 DataMatrix labels (the square
 * "QR-style" codes on OCS packages) decode here too — the previous
 * @zxing/browser path missed many of those package codes.
 */
export async function decodeBarcodeFromFrame(image: ImageData): Promise<string | null> {
  if (image.width < 32 || image.height < 32) return null;
  await ensureDecoder();
  for (const options of frameOptions) {
    const text = firstValidText(await readBarcodes(image, options));
    if (text) return text;
  }

  // A code held close to the centre can be too small for a full-frame pass on
  // a wide camera feed. Retry the middle of the frame at its native pixels.
  const cropWidth = Math.max(32, Math.round(image.width * 0.6));
  const cropHeight = Math.max(32, Math.round(image.height * 0.6));
  const cropX = Math.floor((image.width - cropWidth) / 2);
  const cropY = Math.floor((image.height - cropHeight) / 2);
  const centre = cropImageData(image, cropX, cropY, cropWidth, cropHeight);
  for (const options of frameOptions) {
    const text = firstValidText(await readBarcodes(centre, options));
    if (text) return text;
  }
  return null;
}
