/**
 * The minimaps are drawn on a black square. This finds the black that touches the border of the
 * picture and returns a soft mask that hides it, so the map sits on the backdrop without a box.
 */
export function edgeMask(img: HTMLImageElement): HTMLCanvasElement {
  const N = 512;
  const cv = document.createElement("canvas");
  cv.width = cv.height = N;
  const c = cv.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(img, 0, 0, N, N);
  const px = c.getImageData(0, 0, N, N);
  const d = px.data;
  const dark = (i: number) => d[i * 4] < 14 && d[i * 4 + 1] < 14 && d[i * 4 + 2] < 14;
  const out = new Uint8Array(N * N);
  const stack: number[] = [];
  const push = (i: number) => {
    if (!out[i] && dark(i)) {
      out[i] = 1;
      stack.push(i);
    }
  };
  for (let i = 0; i < N; i++) {
    push(i);
    push((N - 1) * N + i);
    push(i * N);
    push(i * N + N - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % N;
    if (x > 0) push(i - 1);
    if (x < N - 1) push(i + 1);
    if (i >= N) push(i - N);
    if (i < N * (N - 1)) push(i + N);
  }
  // soften: average over a small window, then keep only the inner half so no black rim is left
  const R = 3;
  const tmp = new Float32Array(N * N),
    soft = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let a = 0;
      for (let k = -R; k <= R; k++) {
        const xx = Math.min(N - 1, Math.max(0, x + k));
        a += out[y * N + xx] ? 0 : 1;
      }
      tmp[y * N + x] = a / (2 * R + 1);
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let a = 0;
      for (let k = -R; k <= R; k++) {
        const yy = Math.min(N - 1, Math.max(0, y + k));
        a += tmp[yy * N + x];
      }
      soft[y * N + x] = a / (2 * R + 1);
    }
  for (let i = 0; i < N * N; i++) {
    const t = Math.min(1, Math.max(0, (soft[i] - 0.5) * 2));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    d[i * 4 + 3] = t * t * (3 - 2 * t) * 255;
  }
  c.putImageData(px, 0, 0);
  return cv;
}
