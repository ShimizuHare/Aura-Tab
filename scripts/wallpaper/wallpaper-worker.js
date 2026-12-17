// One local upload per dedicated worker. Unsupported inputs keep their original bytes.
async function canEncode(file) {
  const bytes = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  if (file.type === 'image/jpeg') {
    if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) return false;
    // Preserve embedded colour profiles, multi-picture files and HDR gain maps.
    const header = new TextDecoder('latin1').decode(bytes);
    return !/ICC_PROFILE|MPF\x00|hdrgm:|GainMap/.test(header);
  }
  if (file.type !== 'image/png' || bytes.length < 33) return false;
  const view = new DataView(bytes.buffer);
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
      view.getUint32(12) !== 0x49484452 || bytes[24] > 8) return false;
  // APNG declares acTL before the first IDAT. Stop at the header budget if unsure.
  for (let i = 8; i + 8 <= bytes.length; i += 12 + view.getUint32(i)) {
    const tag = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    if (tag === 'IDAT') return true;
    if (['acTL', 'iCCP', 'cICP', 'mDCV', 'cLLI'].includes(tag)) return false;
  }
  return false;
}

async function encode(file) {
  if (!await canEncode(file)) return null;
  const image = await createImageBitmap(file);
  let canvas;
  try {
    if (!image.width || !image.height || image.width > 16383 || image.height > 16383) return null;
    canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext('2d').drawImage(image, 0, 0);
  } finally {
    image.close();
  }
  const result = await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 });
  return result.type === 'image/webp' && result.size > 0 && result.size < file.size ? result : null;
}

self.onmessage = async ({ data }) => {
  try { self.postMessage(await encode(data)); }
  catch { self.postMessage(null); }
};
