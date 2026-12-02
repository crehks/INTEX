const MAX_PHOTO_BYTES = 150000;
const JPEG_ERROR = 'Choose a valid JPEG photo.';

// Check the JPEG structure and discard metadata that can carry GPS, names, or a
// second, unreviewed thumbnail. A plain JFIF header has no thumbnail or private data.
function cleanJpeg(bytes) {
  if (bytes.length < 4 || bytes.length > MAX_PHOTO_BYTES || bytes.readUInt16BE(0) !== 0xffd8) return null;
  const image = [];
  let copyFrom = 0;
  let offset = 2;
  let components = 0;
  let hasScan = false;
  let scanning = false;
  let scanHasData = false;
  let hasQuantization = false;
  let hasHuffman = false;
  while (offset < bytes.length) {
    const start = offset;
    if (bytes[offset++] !== 0xff) {
      if (!scanning) return null;
      scanHasData = true;
      continue;
    }
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (scanning && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) {
      if (marker === 0) scanHasData = true;
      continue;
    }
    if (scanning && !scanHasData) return null;
    scanning = false;
    if (marker === 0xd9) {
      if (!hasScan || offset !== bytes.length) return null;
      image.push(bytes.subarray(copyFrom));
      return Buffer.concat(image);
    }
    if (marker <= 0x01 || (marker >= 0xd0 && marker <= 0xd8) || offset + 2 > bytes.length) return null;

    const length = bytes.readUInt16BE(offset);
    const end = offset + length;
    if (length < 2 || end > bytes.length) return null;
    const plainJfif = marker === 0xe0 && length === 16 &&
      bytes.toString('ascii', offset + 2, offset + 7) === 'JFIF\0' &&
      bytes[end - 2] === 0 && bytes[end - 1] === 0;
    if (!plainJfif && ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe)) {
      image.push(bytes.subarray(copyFrom, start));
      copyFrom = end;
    }
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (components || length < 11 || bytes[offset + 2] !== 8) return null;
      components = bytes[offset + 7];
      if (!components || length !== 8 + 3 * components ||
          !bytes.readUInt16BE(offset + 3) || !bytes.readUInt16BE(offset + 5)) return null;
    } else if (marker === 0xdb) {
      if (length < 67) return null;
      hasQuantization = true;
    } else if (marker === 0xc4) {
      if (length < 20) return null;
      hasHuffman = true;
    } else if (marker === 0xda) {
      const scanComponents = bytes[offset + 2];
      if (!hasQuantization || !hasHuffman || !scanComponents ||
          scanComponents > components || length !== 6 + 2 * scanComponents) return null;
      scanning = true;
      scanHasData = false;
      hasScan = true;
    }
    offset = end;
  }
  return null;
}

function readPhoto(photo) {
  if (!photo || photo.type !== 'image/jpeg' || typeof photo.data !== 'string') return { error: JPEG_ERROR };
  if (photo.data.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4) {
    return { error: 'The JPEG must be 150 KB or smaller.' };
  }
  if (photo.data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo.data)) return { error: JPEG_ERROR };
  const bytes = cleanJpeg(Buffer.from(photo.data, 'base64'));
  return bytes ? { bytes } : { error: JPEG_ERROR };
}

module.exports = { readPhoto, cleanJpeg };
