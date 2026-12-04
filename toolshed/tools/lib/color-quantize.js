// Dominant-color extraction by median cut (pure, no DOM).

/**
 * Find up to `k` dominant colors in RGBA pixel data (e.g. ImageData.data).
 * Pixels with alpha below `minAlpha` are ignored. Returns [{ r, g, b, count, share }] sorted by
 * count, descending; fewer than k entries when the image has fewer distinct colors.
 */
export function dominantColors(data, k = 5, { minAlpha = 128, step = 1 } = {}) {
  const px = [];
  for (let i = 0; i < data.length; i += 4 * step) if (data[i + 3] >= minAlpha) px.push([data[i], data[i + 1], data[i + 2]]);
  if (!px.length) return [];
  const boxes = [describe(px)];
  while (boxes.length < k) {
    // Split the box with the largest spread weighted by population.
    let best = -1, score = 0;
    boxes.forEach((b, i) => { const s = b.range * b.px.length; if (b.range > 0 && s > score) { score = s; best = i; } });
    if (best < 0) break;
    const { px: list, channel } = boxes[best];
    list.sort((a, b) => a[channel] - b[channel]);
    // Cut at the median, moved off a run of equal values so both halves are non-empty and distinct.
    let cut = list.length >> 1;
    const v = list[cut][channel];
    let lo = cut; while (lo > 0 && list[lo - 1][channel] === v) lo--;
    let hi = cut; while (hi < list.length && list[hi][channel] === v) hi++;
    cut = lo > 0 && (cut - lo <= hi - cut || hi >= list.length) ? lo : hi;
    boxes.splice(best, 1, describe(list.slice(0, cut)), describe(list.slice(cut)));
  }
  const total = px.length;
  return boxes.map(b => {
    const n = b.px.length, sum = [0, 0, 0];
    for (const p of b.px) { sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2]; }
    return { r: Math.round(sum[0] / n), g: Math.round(sum[1] / n), b: Math.round(sum[2] / n), count: n, share: n / total };
  }).sort((a, b) => b.count - a.count);
}

function describe(px) {
  const min = [255, 255, 255], max = [0, 0, 0];
  for (const p of px) for (let c = 0; c < 3; c++) { if (p[c] < min[c]) min[c] = p[c]; if (p[c] > max[c]) max[c] = p[c]; }
  const spans = max.map((m, c) => m - min[c]);
  const channel = spans.indexOf(Math.max(...spans));
  return { px, channel, range: spans[channel] };
}
