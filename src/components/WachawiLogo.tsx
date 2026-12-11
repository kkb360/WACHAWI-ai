import React, { useEffect, useState } from 'react';

export const WACHAWI_LOGO_SRC = '/assets/aistudio/wachawi_logo_d9c3fd50.png';

// Module-level cache so the transparency matte is computed only once per session
let cachedCleanLogoUrl: string | null = null;
let pendingLogoPromise: Promise<string> | null = null;

/**
 * Loads the attached WACHAWI PNG directly and removes its baked-in neutral
 * gray/white checkerboard background via border + interior gray-tile flood fill,
 * preserving the neon W tubes, white hot-cores, metallic edges, and WACHAWI text.
 */
function buildTransparentWachawiLogo(): Promise<string> {
  if (cachedCleanLogoUrl) return Promise.resolve(cachedCleanLogoUrl);
  if (pendingLogoPromise) return pendingLogoPromise;

  pendingLogoPromise = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || 992;
        const srcH = img.naturalHeight || 992;

        // Crop tightly around the neon W + WACHAWI + ワチャウィ artwork bounds
        const sx = Math.round(srcW * 0.125);
        const sy = Math.round(srcH * 0.175);
        const sw = Math.round(srcW * 0.75);
        const sh = Math.round(srcH * 0.72);

        // Downscale to crisp 2x display resolution (~480px) for fast processing
        const outW = 480;
        const outH = Math.round((sh / sw) * outW);

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(WACHAWI_LOGO_SRC);
          return;
        }

        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
        const imageData = ctx.getImageData(0, 0, outW, outH);
        const data = imageData.data;
        const total = outW * outH;

        const isNeutralBg = new Uint8Array(total);
        const isDarkStroke = new Uint8Array(total);
        const visited = new Uint8Array(total);

        for (let p = 0; p < total; p++) {
          const i = p * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const chroma = maxC - minC;
          const avg = (r + g + b) / 3;

          if (chroma <= 22 && minC >= 148) {
            isNeutralBg[p] = 1;
          }
          if (avg < 138) {
            isDarkStroke[p] = 1;
          }
        }

        // BFS flood fill seeded from all neutral border pixels AND enclosed neutral gray checkerboard tiles
        const queue = new Int32Array(total);
        let head = 0;
        let tail = 0;

        const enqueue = (p: number) => {
          if (visited[p] || !isNeutralBg[p]) return;
          visited[p] = 1;
          queue[tail++] = p;
        };

        // 1. Seed outer borders
        for (let x = 0; x < outW; x++) {
          enqueue(x);
          enqueue((outH - 1) * outW + x);
        }
        for (let y = 0; y < outH; y++) {
          enqueue(y * outW);
          enqueue(y * outW + (outW - 1));
        }

        // 2. Seed enclosed neutral gray checkerboard squares (strictly gray, away from dark strokes)
        for (let y = 3; y < outH - 3; y++) {
          for (let x = 3; x < outW - 3; x++) {
            const p = y * outW + x;
            if (visited[p] || !isNeutralBg[p]) continue;
            const i = p * 4;
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const chroma = Math.max(r, g, b) - Math.min(r, g, b);
            const avg = (r + g + b) / 3;
            // Checkerboard gray squares fall cleanly between 175 and 222 with near-zero chroma,
            // unlike white neon tube cores which sit above 238.
            if (chroma <= 12 && avg >= 176 && avg <= 222) {
              let nearDark = false;
              for (let dy = -2; dy <= 2 && !nearDark; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                  if (isDarkStroke[(y + dy) * outW + (x + dx)]) {
                    nearDark = true;
                    break;
                  }
                }
              }
              if (!nearDark) {
                enqueue(p);
              }
            }
          }
        }

        // Flood through connected neutral checkerboard pixels
        while (head < tail) {
          const p = queue[head++];
          const x = p % outW;
          const y = (p - x) / outW;
          if (x > 0) enqueue(p - 1);
          if (x < outW - 1) enqueue(p + 1);
          if (y > 0) enqueue(p - outW);
          if (y < outH - 1) enqueue(p + outW);
        }

        // Apply transparency to flooded background & soft-feather outer neon glow edges
        for (let p = 0; p < total; p++) {
          const i = p * 4;
          if (visited[p]) {
            data[i + 3] = 0;
            continue;
          }

          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const chroma = maxC - minC;

          // If adjacent to removed background and very pale/low-chroma, feather alpha smoothly
          // so the neon glow blends cleanly on dark surfaces with no white/gray halo fringe.
          if (minC >= 165 && chroma < 55) {
            const x = p % outW;
            const y = (p - x) / outW;
            let touchesBg = false;
            for (let dy = -2; dy <= 2 && !touchesBg; dy++) {
              const ny = y + dy;
              if (ny < 0 || ny >= outH) continue;
              for (let dx = -2; dx <= 2; dx++) {
                const nx = x + dx;
                if (nx < 0 || nx >= outW) continue;
                if (visited[ny * outW + nx]) {
                  touchesBg = true;
                  break;
                }
              }
            }
            if (touchesBg) {
              const alphaRatio = Math.max(0, Math.min(1, chroma / 55));
              data[i + 3] = Math.round(alphaRatio * 255);
              // Boost color slightly to remove pale white-matte desaturation
              if (alphaRatio > 0.08) {
                const bgEst = 225;
                data[i] = Math.max(0, Math.min(255, Math.round((r - bgEst * (1 - alphaRatio)) / alphaRatio)));
                data[i + 1] = Math.max(0, Math.min(255, Math.round((g - bgEst * (1 - alphaRatio)) / alphaRatio)));
                data[i + 2] = Math.max(0, Math.min(255, Math.round((b - bgEst * (1 - alphaRatio)) / alphaRatio)));
              }
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);
        const resultUrl = canvas.toDataURL('image/png');
        cachedCleanLogoUrl = resultUrl;
        resolve(resultUrl);
      } catch {
        resolve(WACHAWI_LOGO_SRC);
      }
    };
    img.onerror = () => resolve(WACHAWI_LOGO_SRC);
    img.src = WACHAWI_LOGO_SRC;
  });

  return pendingLogoPromise;
}

interface WachawiLogoProps {
  className?: string;
  isRefreshing?: boolean;
}

export const WachawiLogo: React.FC<WachawiLogoProps> = ({
  className = 'h-12 w-auto',
  isRefreshing = false,
}) => {
  const [src, setSrc] = useState<string>(cachedCleanLogoUrl ?? WACHAWI_LOGO_SRC);

  useEffect(() => {
    if (cachedCleanLogoUrl) {
      setSrc(cachedCleanLogoUrl);
      return;
    }
    let mounted = true;
    void buildTransparentWachawiLogo().then((url) => {
      if (mounted) setSrc(url);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <img
      src={src}
      alt="WACHAWI"
      draggable={false}
      className={`${className} object-contain select-none transition-all duration-300 drop-shadow-[0_0_10px_rgba(56,242,255,0.35)] ${
        isRefreshing ? 'scale-95 opacity-70 animate-pulse' : 'hover:drop-shadow-[0_0_14px_rgba(255,77,166,0.55)]'
      }`}
    />
  );
};
