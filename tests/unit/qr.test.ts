import { describe, expect, it } from 'vitest';
import { renderQrPng, renderQrSvg } from '../../src/links/qr.js';

const URL_A = 'https://repoint.example/acme-demo';
const URL_B = 'https://repoint.example/other-demo';

describe('QR encoding', () => {
  it('renders an SVG document rooted at <svg>', async () => {
    const svg = await renderQrSvg(URL_A);
    expect(svg.trimStart().startsWith('<svg')).toBe(true);
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
  });

  it('renders PNG bytes with the PNG signature', async () => {
    const png = await renderQrPng(URL_A);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });

  it('encodes the input, not a fixed symbol', async () => {
    const [first, second] = await Promise.all([renderQrSvg(URL_A), renderQrSvg(URL_B)]);
    expect(first).not.toBe(second);
  });
});
