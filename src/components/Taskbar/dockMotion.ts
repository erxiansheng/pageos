// Cosine magnification adapted from ThanasOS (MIT), commit 5a430db1.
// See /code-licenses/THANASOS-MIT.txt.
export function dockInfluence(distance: number, radius: number) {
  const theta = Math.PI * Math.min(1, Math.abs(distance) / radius);
  return (1 + Math.cos(theta)) / 2;
}
