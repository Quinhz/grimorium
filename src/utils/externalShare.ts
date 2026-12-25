export function extractMimeFromDataUrl(dataUrl: string): string {
  const semiIdx = dataUrl.indexOf(';');
  const commaIdx = dataUrl.indexOf(',');
  const end = semiIdx !== -1 && semiIdx < commaIdx ? semiIdx : commaIdx;
  if (end <= 5) return 'application/octet-stream';
  return dataUrl.slice(5, end).trim().toLowerCase() || 'application/octet-stream';
}

export function getExtensionForMime(mime: string, fallback: string): string {
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (clean === 'image/png') return 'png';
  if (clean === 'image/jpeg' || clean === 'image/jpg') return 'jpg';
  if (clean === 'image/webp') return 'webp';
  if (clean === 'image/gif') return 'gif';
  if (clean === 'audio/mpeg' || clean === 'audio/mp3') return 'mp3';
  if (clean === 'audio/ogg' || clean === 'audio/opus') return 'ogg';
  if (clean === 'audio/wav' || clean === 'audio/x-wav') return 'wav';
  if (clean === 'audio/mp4' || clean === 'audio/m4a' || clean === 'audio/x-m4a') return 'm4a';
  if (clean === 'audio/webm') return 'webm';
  if (clean === 'audio/aac') return 'aac';
  if (clean === 'audio/flac') return 'flac';
  return fallback;
}

export function sanitizeFilename(raw: string, fallback: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function dataUrlToBlob(dataUrl: string): { blob: Blob; mime: string } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Arquivo inválido.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mime = extractMimeFromDataUrl(dataUrl);
  const isBase64 = header.includes(';base64');
  if (!isBase64) {
    return { blob: new Blob([decodeURIComponent(body)], { type: mime }), mime };
  }
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mime }), mime };
}

export function buildShareFileFromDataUrl(
  dataUrl: string,
  baseName: string,
  fallbackExt: string
): File {
  const { blob, mime } = dataUrlToBlob(dataUrl);
  const ext = getExtensionForMime(mime, fallbackExt);
  return new File([blob], `${sanitizeFilename(baseName, 'arquivo')}.${ext}`, {
    type: mime,
  });
}

export function downloadDataUrl(
  dataUrl: string,
  baseName: string,
  fallbackExt: string
): void {
  const { blob, mime } = dataUrlToBlob(dataUrl);
  const ext = getExtensionForMime(mime, fallbackExt);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(baseName, 'arquivo')}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
