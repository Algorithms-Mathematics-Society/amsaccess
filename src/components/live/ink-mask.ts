// An ink blot with an uneven edge and a few stray drops, as a CSS mask.
function blot(): string {
  const wave = (angle: number) =>
    1 + 0.055 * Math.sin(angle * 3 + 0.6) + 0.036 * Math.sin(angle * 7 + 2.1) + 0.022 * Math.sin(angle * 15 + 4) +
    0.014 * Math.sin(angle * 31 + 1.2) + 0.008 * Math.sin(angle * 67 + 5) + 0.005 * Math.sin(angle * 131 + 2);
  const points = Array.from({ length: 900 }, (_, i) => {
    const angle = (i / 900) * Math.PI * 2, radius = 360 * wave(angle);
    return `${(500 + Math.cos(angle) * radius).toFixed(1)} ${(500 + Math.sin(angle) * radius).toFixed(1)}`;
  });
  const drops = Array.from({ length: 26 }, (_, i) => {
    const angle = i * 2.39996, distance = 412 + ((i * 37) % 46), size = 2 + ((i * 13) % 7);
    return `<circle cx="${(500 + Math.cos(angle) * distance).toFixed(1)}" cy="${(500 + Math.sin(angle) * distance).toFixed(1)}" r="${size}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M${points.join("L")}Z"/>${drops.join("")}</svg>`;
}

export function inkMask(): string {
  return `url("data:image/svg+xml,${encodeURIComponent(blot())}")`;
}
