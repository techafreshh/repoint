import QRCode from 'qrcode';

// A quiet zone of two modules keeps the symbol scannable when pasted on a
// slide or printed; the PNG uses an integer module scale so it stays crisp.
const MARGIN = 2;
const PNG_SCALE = 8;

/** SVG document for one short URL. Transport and headers belong to the route. */
export function renderQrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: 'svg', margin: MARGIN });
}

/** PNG bytes for one short URL. */
export function renderQrPng(text: string): Promise<Buffer> {
  return QRCode.toBuffer(text, { type: 'png', margin: MARGIN, scale: PNG_SCALE });
}
