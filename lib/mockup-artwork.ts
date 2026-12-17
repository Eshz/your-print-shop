export type MockupArtwork = {flat: string; curved: string};

function visibleBounds(pixels: Uint8ClampedArray, width: number, height: number, minimumAlpha = 12) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] <= minimumAlpha) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? null : {left, top, right, bottom};
}

type RGB = [number, number, number];
type Bounds = NonNullable<ReturnType<typeof visibleBounds>>;

function chromaDistance(r: number, g: number, b: number, [red, green, blue]: RGB) {
  return Math.max(Math.abs(r - g - (red - green)), Math.abs(b - g - (blue - green)));
}

function removePhotoEdge(data: Uint8ClampedArray, length: number, depth: number, alphaIndex: (along: number, inset: number) => number) {
  let start = 0;
  for (let end = 0; end <= length; end++) {
    if (end < length && data[alphaIndex(end, 0)] > 12) continue;
    // A thin, isolated straight run against the frame is the exposed edge of the page.
    if (end - start >= length * .15 && end - start < length * .8) {
      let connected = 0;
      for (let n = start; n < end; n++) if (data[alphaIndex(n, depth)] > 12) connected++;
      if (connected <= (end - start) * .15) {
        for (let n = start; n < end; n++) {
          if (data[alphaIndex(n, depth)] > 12) continue;
          for (let inset = 0; inset < depth; inset++) data[alphaIndex(n, inset)] = 0;
        }
      }
    }
    start = end + 1;
  }
}

function removeTintedPaper(data: Uint8ClampedArray, width: number, source: Bounds, solid: Bounds) {
  const {left, right, top, bottom} = solid;
  const edges: RGB[][] = [[], [], [], []];
  const sample = (edge: RGB[], x: number, y: number) => {
    const i = (y * width + x) * 4;
    const rgb: RGB = [data[i], data[i + 1], data[i + 2]];
    if (data[i + 3] >= 220 && Math.min(...rgb) >= 125 && Math.max(...rgb) >= 170 &&
        Math.max(...rgb) - Math.min(...rgb) <= 85) edge.push(rgb);
  };
  for (let x = left; x <= right; x++) {
    sample(edges[0], x, top);
    sample(edges[1], x, bottom);
  }
  for (let y = top; y <= bottom; y++) {
    sample(edges[2], left, y);
    sample(edges[3], right, y);
  }
  const samples = edges.flat();
  if (!samples.length) return source;
  const paper = [0, 1, 2].map(channel => {
    const ordered = samples.map(rgb => rgb[channel]).sort((a, b) => a - b);
    return ordered[Math.floor(ordered.length / 2)];
  }) as RGB;
  // Limit this pass to a bright and consistently tinted sheet along all four edges.
  if (Math.max(...paper) - Math.min(...paper) < 27 || edges.some((edge, i) =>
    edge.filter(([r, g, b]) => chromaDistance(r, g, b, paper) <= 20).length <
      (i < 2 ? right - left + 1 : bottom - top + 1) * .55)) return source;

  const columns = Math.ceil((right - left + 1) / 90);
  const rows = Math.ceil((bottom - top + 1) / 90);
  const stepX = (right - left + 1) / columns;
  const stepY = (bottom - top + 1) / rows;
  const grid = Array.from({length: rows}, (_, row) => Array.from({length: columns}, (_, col): RGB => {
    let red = 0, green = 0, blue = 0, count = 0;
    const x0 = Math.floor(left + col * stepX);
    const y0 = Math.floor(top + row * stepY);
    for (let y = y0; y < top + (row + 1) * stepY && y <= bottom; y += 3) {
      for (let x = x0; x < left + (col + 1) * stepX && x <= right; x += 3) {
        const i = (y * width + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (data[i + 3] < 220 || g < paper[1] - 30 || chromaDistance(r, g, b, paper) > 19) continue;
        red += r;
        green += g;
        blue += b;
        count++;
      }
    }
    return count >= 8 ? [red / count, green / count, blue / count] : paper;
  }));

  const cutout = data.slice();
  let removed = 0, kept = 0;
  for (let y = source.top; y <= source.bottom; y++) {
    const row = Math.max(0, Math.min(rows - 1, (y - top + .5) / stepY - .5));
    const row0 = Math.floor(row), row1 = Math.min(row0 + 1, rows - 1);
    const verticalWeight = row - row0;
    for (let x = source.left; x <= source.right; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] <= 12) continue;
      const col = Math.max(0, Math.min(columns - 1, (x - left + .5) / stepX - .5));
      const col0 = Math.floor(col), col1 = Math.min(col0 + 1, columns - 1);
      const horizontalWeight = col - col0;
      const backing = paper.map((_, channel) => {
        const topColor = grid[row0][col0][channel] * (1 - horizontalWeight) + grid[row0][col1][channel] * horizontalWeight;
        const bottomColor = grid[row1][col0][channel] * (1 - horizontalWeight) + grid[row1][col1][channel] * horizontalWeight;
        return topColor * (1 - verticalWeight) + bottomColor * verticalWeight;
      }) as RGB;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const chroma = chromaDistance(r, g, b, backing);
      const shadowTolerance = chroma <= 12 ? 52 : 28;
      const contrast = Math.max(chroma - 13, (backing[1] - g - shadowTolerance) * .8);
      const ink = Math.max(0, Math.min(1, contrast / 26));
      if (ink <= .05) {
        cutout[i + 3] = 0;
        removed++;
        continue;
      }
      kept++;
      cutout[i + 3] = data[i + 3] * ink;
      // Subtract the paper contribution from soft edges and correct its color cast.
      for (let channel = 0; channel < 3; channel++) {
        const paperChannel = backing[channel];
        const pigment = (data[i + channel] - paperChannel * (1 - ink)) / ink;
        cutout[i + channel] = pigment * backing[1] / paperChannel;
      }
    }
  }
  if (kept < 3 || removed < (removed + kept) * .2) return source;
  const height = data.length / (width * 4);
  const edgeDepth = Math.max(1, Math.round(Math.min(width, height) * .005));
  removePhotoEdge(cutout, height, edgeDepth, (y, inset) => (y * width + inset) * 4 + 3);
  removePhotoEdge(cutout, height, edgeDepth, (y, inset) => (y * width + width - 1 - inset) * 4 + 3);
  removePhotoEdge(cutout, width, edgeDepth, (x, inset) => (inset * width + x) * 4 + 3);
  removePhotoEdge(cutout, width, edgeDepth, (x, inset) => ((height - 1 - inset) * width + x) * 4 + 3);
  const bounds = visibleBounds(cutout, width, height);
  if (!bounds) return source;
  data.set(cutout);
  return bounds;
}

function paperColor(pixels: Uint8ClampedArray, width: number, bounds: Bounds) {
  const {left, right, top, bottom} = bounds;
  const edges: number[][] = [[], [], [], []];
  for (let x = left; x <= right; x++) {
    edges[0].push(top * width + x);
    edges[1].push(bottom * width + x);
  }
  for (let y = top; y <= bottom; y++) {
    edges[2].push(y * width + left);
    edges[3].push(y * width + right);
  }

  const samples: RGB[] = [];
  for (const edge of edges) {
    const pale: RGB[] = [];
    for (const index of edge) {
      const i = index * 4;
      const rgb: RGB = [pixels[i], pixels[i + 1], pixels[i + 2]];
      const lightest = Math.max(...rgb);
      const darkest = Math.min(...rgb);
      if (pixels[i + 3] >= 220 && darkest >= 172 && lightest - darkest <= 45) pale.push(rgb);
    }
    // Genuine transparent artwork rarely has four continuous, pale sides.
    if (pale.length < edge.length * .75) return null;
    samples.push(...pale);
  }

  const average: RGB = [0, 0, 0];
  for (const [r, g, b] of samples) {
    average[0] += r / samples.length;
    average[1] += g / samples.length;
    average[2] += b / samples.length;
  }
  const variation = samples.map(([r, g, b]) =>
    Math.max(Math.abs(r - average[0]), Math.abs(g - average[1]), Math.abs(b - average[2]))).sort((a, b) => a - b);
  const spread = variation[Math.floor(variation.length * .9)];
  if (spread > 35) return null;
  return {average, tolerance: Math.max(13, spread + 7), edges};
}

export function cropMockupArtwork(image: {data: Uint8ClampedArray; width: number; height: number}) {
  const {data, width, height} = image;
  const source = visibleBounds(data, width, height);
  if (!source) return null;
  // Scaling a padded PNG can leave a translucent fringe around an opaque page.
  const solid = visibleBounds(data, width, height, 219);
  if (!solid || solid.right - solid.left < 4 || solid.bottom - solid.top < 4 ||
      solid.right - solid.left < (source.right - source.left) * .8 ||
      solid.bottom - solid.top < (source.bottom - source.top) * .8) return source;
  const paper = paperColor(data, width, solid);
  if (!paper) return removeTintedPaper(data, width, source, solid);

  const {average, tolerance, edges} = paper;
  const {left, right, top, bottom} = source;
  const removed = new Uint8Array(width * height);
  const frontier = new Uint32Array(width * height);
  let length = 0;
  function visit(index: number) {
    if (removed[index]) return;
    const i = index * 4;
    const distance = Math.max(
      Math.abs(data[i] - average[0]), Math.abs(data[i + 1] - average[1]), Math.abs(data[i + 2] - average[2]),
    );
    if (data[i + 3] > 12 && distance > tolerance) return;
    removed[index] = 1;
    frontier[length++] = index;
  }

  for (const edge of edges) for (const index of edge) visit(index);
  for (let cursor = 0; cursor < length; cursor++) {
    const index = frontier[cursor];
    const x = index % width;
    const y = Math.floor(index / width);
    if (x > left) visit(index - 1);
    if (x < right) visit(index + 1);
    if (y > top) visit(index - width);
    if (y < bottom) visit(index + width);
  }

  // A blank page or an inconclusive read should still have a visible preview.
  if (length === (right - left + 1) * (bottom - top + 1)) return source;
  for (let i = 0; i < length; i++) data[frontier[i] * 4 + 3] = 0;
  return visibleBounds(data, width, height) ?? source;
}

// For photo demos, only remove isolated marks when there is a clear dominant subject.
export function focusDemoArtwork({data, width, height}: Pick<ImageData, 'data'|'width'|'height'>, bounds: Bounds) {
  const seen = new Uint8Array(width * height);
  const queue = new Uint32Array(width * height);
  let end = 0;
  function visit(index: number) {
    if (seen[index] || data[index * 4 + 3] <= 12) return;
    seen[index] = 1;
    queue[end++] = index;
  }
  const marks = [];
  for (let pixel = 0; pixel < seen.length; pixel++) {
    const start = end;
    visit(pixel);
    if (start === end) continue;
    let left = width, right = 0, top = height, bottom = 0;
    for (let cursor = start; cursor < end; cursor++) {
      const index = queue[cursor];
      const x = index % width, y = Math.floor(index / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x > 0) visit(index - 1);
      if (x < width - 1) visit(index + 1);
      if (y > 0) visit(index - width);
      if (y < height - 1) visit(index + width);
    }
    marks.push({start, end, left, right, top, bottom, area: end - start});
    if (marks.length > 10000) return bounds;
  }
  marks.sort((a, b) => b.area - a.area);
  const main = marks[0];
  if (!main || main.area < end * .25 || main.area < 500 || end > width * height * .8) return bounds;
  // Protect small details inside a larger shape (eyes, lettering, etc.) by looking
  // for substantial strokes on all four sides. Keep independent subjects intact.
  const rowLeft = new Int32Array(height).fill(width), rowRight = new Int32Array(height).fill(-1);
  const colTop = new Int32Array(width).fill(height), colBottom = new Int32Array(width).fill(-1);
  for (const mark of marks) {
    if (mark.area < main.area * .025) break;
    for (let i = mark.start; i < mark.end; i++) {
      const x = queue[i] % width, y = Math.floor(queue[i] / width);
      rowLeft[y] = Math.min(rowLeft[y], x);
      rowRight[y] = Math.max(rowRight[y], x);
      colTop[x] = Math.min(colTop[x], y);
      colBottom[x] = Math.max(colBottom[x], y);
    }
  }
  for (const mark of marks) {
    const x = Math.floor((mark.left + mark.right) / 2);
    const y = Math.floor((mark.top + mark.bottom) / 2);
    const enclosed = x > rowLeft[y] && x < rowRight[y] && y > colTop[x] && y < colBottom[x];
    const nearbyAccent = x >= main.left && x <= main.right && y >= main.top && y <= main.bottom;
    if (enclosed || mark.area >= main.area * (nearbyAccent ? .005 : .025)) continue;
    for (let i = mark.start; i < mark.end; i++) data[queue[i] * 4 + 3] = 0;
  }
  return visibleBounds(data, width, height) ?? bounds;
}

function canvas2d(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Artwork preview is unavailable.');
  return {canvas, ctx};
}

// Map the flat ink onto the visible front of a cylinder. Columns compress towards its edges.
function wrapPrint(flat: HTMLCanvasElement) {
  const {width, height} = flat;
  const bow = Math.round(width * .072);
  const {canvas, ctx} = canvas2d(width, height + bow);
  const angle = .95;
  const radius = Math.sin(angle);
  const unproject = (x: number) => (Math.asin((2 * x / width - 1) * radius) / angle + 1) * width / 2;
  for (let x = 0; x < width; x++) {
    const start = unproject(x);
    const end = unproject(x + 1);
    const arc = 2 * (x + .5) / width - 1;
    ctx.drawImage(flat, start, 0, end - start, height, x, bow * (1 - arc * arc), 1, height);
  }
  return canvas;
}

export async function prepareMockupArtwork(url: string, signal: AbortSignal, demo = true): Promise<MockupArtwork> {
  const response = await fetch(url, {signal});
  if (!response.ok) throw new Error('Your preview could not be loaded. Please try again.');
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    signal.throwIfAborted();
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const {canvas, ctx} = canvas2d(width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height);
    const photo = demo && (blob.type === 'image/jpeg' ||
      !pixels.data.some((value, index) => index % 4 === 3 && value < 255));
    let bounds = photo ? cropMockupArtwork(pixels) : visibleBounds(pixels.data, width, height);
    if (!bounds) throw new Error('Your preview has no visible artwork.');
    if (photo) {
      bounds = focusDemoArtwork(pixels, bounds);
      ctx.putImageData(pixels, 0, 0);
    }

    const cropWidth = bounds.right - bounds.left + 1;
    const cropHeight = bounds.bottom - bounds.top + 1;
    const margin = Math.max(1, Math.ceil(Math.max(cropWidth, cropHeight) * .025));
    const flat = canvas2d(cropWidth + margin * 2, cropHeight + margin * 2);
    flat.ctx.drawImage(canvas, bounds.left, bounds.top, cropWidth, cropHeight, margin, margin, cropWidth, cropHeight);
    return {flat: flat.canvas.toDataURL('image/png'), curved: wrapPrint(flat.canvas).toDataURL('image/png')};
  } finally {
    bitmap.close();
  }
}
