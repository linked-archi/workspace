import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function downloadImage(page, work, name, extension) {
  const pending = page.waitForEvent('download');
  await work.getByRole('button', { name: 'Download ' + extension.toUpperCase(), exact: true }).press('Enter');
  const file = await pending;
  assert.equal(file.suggestedFilename(), name + '.' + extension);
  return readFile(await file.path());
}

export async function checkReportSvg(page, work, name) {
  const text = (await downloadImage(page, work, name, 'svg')).toString('utf8');
  const result = await page.evaluate(source => {
    const svg = new DOMParser().parseFromString(source, 'image/svg+xml');
    if (svg.querySelector('parsererror')) throw new Error('The report export contains invalid SVG.');
    const root = svg.documentElement;
    return {
      namespace: root.namespaceURI,
      evidence: JSON.parse(root.querySelector('metadata')?.textContent ?? '{}'),
      labels: [...root.querySelectorAll('text')].map(element => element.textContent).join(' '),
      circles: [...root.querySelectorAll('circle')].map(element => ['cx', 'cy', 'fill'].map(name => element.getAttribute(name))),
      bands: root.querySelectorAll('svg[viewBox="0 0 100 14"]').length,
      external: !!root.querySelector('script, foreignObject, style, image, a, [href], [onclick]'),
      width: Number(root.getAttribute('width')),
      height: Number(root.getAttribute('height')),
    };
  }, text);
  assert.equal(result.namespace, 'http://www.w3.org/2000/svg');
  assert.equal(result.external, false);
  assert.match(result.evidence.base, /.+/);
  assert.match(result.evidence.assetDigest, /^[\da-f]{64}$/i);
  assert.ok(result.width > 0 && result.height > 0);
  return result;
}

export async function checkReportImages(page, work, name) {
  const svg = await checkReportSvg(page, work, name);
  const bytes = await downloadImage(page, work, name, 'png');
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  assert.ok(width > 0 && height > 0 && width * height <= 16_000_000);
  assert.ok(Math.abs(width / height - svg.width / svg.height) < 0.05);
  const painted = await page.evaluate(async base64 => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 80;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, 80, 80);
    const pixels = context.getImageData(0, 0, 80, 80).data;
    return pixels.some((channel, index) => index % 4 !== 3 && channel < 220);
  }, bytes.toString('base64'));
  assert.ok(painted, 'The PNG contains visible report artwork');
  return svg;
}
