const invalid = 'Không đọc được mã QR: ảnh hỏng hoặc định dạng không hỗ trợ.';
export const maxImageBytes = 10 * 1024 * 1024;
export function checkDimensions(width: number, height: number) {
  if (!width || !height) throw new Error(invalid);
  if (width > 8192 || height > 8192 || width * height > 24_000_000)
    throw new Error('Độ phân giải quá lớn. Cắt ảnh quanh mã QR (tối đa 24 megapixel, 8192 px mỗi chiều).');
}

// Inspect dimensions before asking the browser to allocate a decoded bitmap.
export function inspectHeader(bytes: Uint8Array, mime: string) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number, n: number) => String.fromCharCode(...bytes.subarray(at, at + n));
  let width = 0, height = 0, type = '';
  if (bytes.length >= 24 && d.getUint32(0) === 0x89504e47 && d.getUint32(4) === 0x0d0a1a0a && tag(12,4) === 'IHDR') {
    type = 'image/png'; width = d.getUint32(16); height = d.getUint32(20);
  } else if (bytes.length >= 30 && tag(0,4) === 'RIFF' && tag(8,4) === 'WEBP') {
    type = 'image/webp';
    switch (tag(12,4)) {
      case 'VP8X':
        if (bytes[20]! & 2) throw new Error('Hãy chọn ảnh WebP tĩnh.');
        width = 1 + (d.getUint32(23,true) >>> 8); height = 1 + (d.getUint32(26,true) >>> 8); break;
      case 'VP8L': {
        if (bytes[20] !== 0x2f) throw new Error(invalid);
        const bits = d.getUint32(21,true);
        width = 1 + (bits & 0x3fff); height = 1 + ((bits >>> 14) & 0x3fff); break;
      }
      case 'VP8 ':
        if (tag(23,3) !== '\x9d\x01\x2a') throw new Error(invalid);
        width = d.getUint16(26,true) & 0x3fff; height = d.getUint16(28,true) & 0x3fff; break;
    }
  } else if (bytes.length >= 4 && d.getUint16(0) === 0xffd8) {
    type = 'image/jpeg';
    let i = 2;
    while (i + 4 <= bytes.length && bytes[i] === 255) {
      while (bytes[i] === 255) i++;
      if (i + 3 > bytes.length) break;
      const marker = bytes[i++]!, length = d.getUint16(i);
      if (length < 2 || i + length > bytes.length || marker === 0xda) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4,0xc8,0xcc].includes(marker) && length >= 8) {
        height = d.getUint16(i+3); width = d.getUint16(i+5); break;
      }
      i += length;
    }
  }
  if (!type || (mime && mime !== type)) throw new Error(invalid);
  checkDimensions(width,height);
}

async function decodeAlignedQr(canvas: HTMLCanvasElement, signal: AbortSignal) {
  // html5-qrcode bundles these ZXing exports, but its type declarations only cover its own wrapper.
  const zxing = await import('html5-qrcode/third_party/zxing-js.umd') as unknown as {
    DecodeHintType: { PURE_BARCODE: number };
    HTMLCanvasElementLuminanceSource: new (canvas: HTMLCanvasElement) => object;
    HybridBinarizer: new (source: object) => object;
    BinaryBitmap: new (binarizer: object) => object;
    QRCodeReader: new () => { decode(image: object, hints: Map<number, boolean>): { getText(): string } };
  };
  signal.throwIfAborted();
  const source = new zxing.HTMLCanvasElementLuminanceSource(canvas);
  const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(source));
  return new zxing.QRCodeReader().decode(bitmap, new Map([[zxing.DecodeHintType.PURE_BARCODE, true]])).getText();
}

export async function decodeQrImage(file: File, signal: AbortSignal) {
  if (!file.size) throw new Error('Không đọc được mã QR: tệp rỗng.');
  if (file.size > maxImageBytes) throw new Error('Ảnh quá lớn. Dung lượng tối đa là 10 MiB.');
  inspectHeader(new Uint8Array(await file.arrayBuffer()), file.type);
  signal.throwIfAborted();
  const [{ Html5QrcodeShim }, { Html5QrcodeSupportedFormats, BaseLoggger }] = await Promise.all([
    import('html5-qrcode/esm/code-decoder'), import('html5-qrcode/esm/core')
  ]);
  signal.throwIfAborted();
  const image = new Image(), url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    image.src = url;
    try { await image.decode(); } catch { throw new Error(invalid); }
    signal.throwIfAborted();
    checkDimensions(image.naturalWidth,image.naturalHeight);
    const scale = Math.min(1, 2400 / Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d')!;
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const decoder = new Html5QrcodeShim([Html5QrcodeSupportedFormats.QR_CODE],true,false,new BaseLoggger(false));
    try { return (await decoder.decodeRobustlyAsync(canvas)).text; }
    catch {
      signal.throwIfAborted();
      // An exported QR is already aligned on a plain background and can be read without locating its corners again.
      try { return await decodeAlignedQr(canvas, signal); }
      catch { signal.throwIfAborted(); }
      // A second scale and orientation give the alignment search an independent sample grid.
      const angle = Math.PI / 18;
      const w = canvas.width, h = canvas.height;
      const rotatedWidth = w * Math.cos(angle) + h * Math.sin(angle);
      const rotatedHeight = w * Math.sin(angle) + h * Math.cos(angle);
      const fit = Math.min(1, 800 / Math.max(rotatedWidth, rotatedHeight));
      canvas.width = Math.ceil(rotatedWidth * fit) + 16;
      canvas.height = Math.ceil(rotatedHeight * fit) + 16;
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate(angle);
      context.drawImage(image, -w * fit / 2, -h * fit / 2, w * fit, h * fit);
      try { return (await decoder.decodeRobustlyAsync(canvas)).text; }
      catch { throw new Error('Không tìm thấy mã QR. Chọn ảnh rõ nét có đủ bốn góc mã.'); }
    }
  } finally { URL.revokeObjectURL(url); canvas.width = canvas.height = 0; }
}
