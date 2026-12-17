import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cropMockupArtwork, focusDemoArtwork} from './mockup-artwork';

function fixture(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  function pixel(x: number, y: number, color: [number, number, number, number]) {
    data.set(color, (y * width + x) * 4);
  }
  return {width, height, data, pixel, alpha: (x: number, y: number) => data[(y * width + x) * 4 + 3]};
}

test('removes cream paper inside a transparent frame while retaining white inside the drawing', () => {
  const image = fixture(30, 30);
  for (let y = 3; y < 27; y++) for (let x = 4; x < 26; x++) {
    const edge = x === 4 || x === 25 || y === 3 || y === 26;
    image.pixel(x, y, [252, 248, 234, edge ? 123 : 255]);
  }
  for (let y = 10; y <= 19; y++) {
    for (let x = 10; x <= 19; x++) {
      const ink = x === 10 || y === 10 || x === 19 || y === 19;
      image.pixel(x, y, ink ? [108, 76, 149, 255] : [255, 255, 255, 255]);
    }
  }

  assert.deepEqual(cropMockupArtwork(image), {left: 10, right: 19, top: 10, bottom: 19});
  assert.equal(image.alpha(7, 7), 0);
  assert.equal(image.alpha(14, 14), 255);
});

test('trims transparent margins without altering an existing cutout', () => {
  const image = fixture(12, 12);
  image.pixel(5, 3, [253, 251, 244, 255]);
  image.pixel(6, 4, [128, 28, 25, 144]);
  const original = image.data.slice();
  assert.deepEqual(cropMockupArtwork(image), {left: 5, top: 3, right: 6, bottom: 4});
  assert.deepEqual(image.data, original);
});

test('keeps a solid light design visible if there is no separate foreground', () => {
  const image = fixture(10, 10);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) image.pixel(x, y, [255, 249, 236, 255]);
  assert.deepEqual(cropMockupArtwork(image), {left: 0, top: 0, right: 9, bottom: 9});
  assert.equal(image.alpha(0, 0), 255);
});

test('extracts ink from tinted paper with uneven lighting, including inside closed marks', () => {
  const image = fixture(210, 160);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    const red = 174 - Math.floor(y / 10) + Math.floor(x / 60);
    image.pixel(x, y, [red, red + 32, red + 51, 255]);
  }
  for (let y = 50; y <= 91; y++) for (let x = 50; x <= 92; x++) {
    if (y === 50 || y === 91 || x === 50 || x === 92) image.pixel(x, y, [209, 82, 25, 255]);
  }
  image.pixel(170, 105, [22, 53, 74, 255]);
  image.pixel(5, 77, [130, 161, 179, 255]);
  for (let y = 0; y < 37; y++) image.pixel(0, y, [115, 90, 62, 255]);

  assert.deepEqual(cropMockupArtwork(image), {left: 50, top: 50, right: 170, bottom: 105});
  assert.equal(image.alpha(60, 60), 0, 'paper enclosed by an outline is transparent');
  assert.equal(image.alpha(5, 77), 0, 'the paper shadow is transparent');
  assert.equal(image.alpha(0, 20), 0, 'the straight paper edge is transparent');
  assert.equal(image.alpha(50, 60), 255, 'the colored outline is intact');
  assert.equal(image.alpha(170, 105), 255, 'the detached dark mark is intact');
});

test('photo demo drops peripheral flecks while preserving facial details and a second subject', () => {
  const image = fixture(150, 100);
  const ink = [157, 70, 35, 255] as [number, number, number, number];
  for (let y = 20; y < 80; y++) for (let x = 25; x < 85; x++) {
    if (x < 30 || y < 25 || x >= 80 || y >= 75) image.pixel(x, y, ink);
    image.pixel(x + 65, y, ink);
  }
  image.pixel(40, 45, ink);
  image.pixel(10, 7, ink);
  const bounds = focusDemoArtwork(image, {left: 10, top: 7, right: 149, bottom: 79});
  assert.deepEqual(bounds, {left: 25, top: 20, right: 149, bottom: 79});
  assert.equal(image.alpha(10, 7), 0);
  assert.equal(image.alpha(40, 45), 255);
  assert.equal(image.alpha(105, 45), 255);
});
