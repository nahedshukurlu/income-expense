/**
 * Generates the PWA / favicon PNGs into public/icons and src/app (run: pnpm icons).
 * Uses Next's ImageResponse, so no extra image tooling is needed.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

const BRAND = '#047857';
const BRAND_LIGHT = '#10B981';

/** Wallet with a coin. `inset` = fraction of padding (maskable icons need a safe zone). */
function Icon({ size, inset, rounded }: { size: number; inset: number; rounded: boolean }) {
  const s = (n: number) => Math.round(n * size * (1 - inset * 2));
  return (
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: `linear-gradient(145deg, ${BRAND_LIGHT}, ${BRAND})`,
        borderRadius: rounded ? size * 0.22 : 0,
      }}
    >
      <div style={{ position: 'relative', width: s(0.62), height: s(0.5), display: 'flex' }}>
        {/* card peeking out */}
        <div
          style={{
            position: 'absolute',
            left: s(0.06),
            top: 0,
            width: s(0.44),
            height: s(0.2),
            background: '#A7F3D0',
            borderRadius: s(0.04),
            transform: 'rotate(-8deg)',
          }}
        />
        {/* wallet body */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: s(0.1),
            width: s(0.62),
            height: s(0.4),
            background: '#FFFFFF',
            borderRadius: s(0.07),
            display: 'flex',
          }}
        />
        {/* clasp with coin */}
        <div
          style={{
            position: 'absolute',
            right: -s(0.02),
            top: s(0.21),
            width: s(0.22),
            height: s(0.18),
            background: '#D1FAE5',
            borderRadius: s(0.05),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{ width: s(0.08), height: s(0.08), borderRadius: s(0.08), background: BRAND }}
          />
        </div>
      </div>
    </div>
  );
}

async function render(file: string, size: number, inset: number, rounded: boolean) {
  const res = new ImageResponse(<Icon size={size} inset={inset} rounded={rounded} />, {
    width: size,
    height: size,
  });
  const path = join(__dirname, file);
  await writeFile(path, Buffer.from(await res.arrayBuffer()));
  console.log('✔', file.replace('../', 'apps/web/'));
}

async function main() {
  await render('../public/icons/icon-192.png', 192, 0.12, true);
  await render('../public/icons/icon-512.png', 512, 0.12, true);
  await render('../public/icons/maskable-512.png', 512, 0.2, false);
  await render('../src/app/apple-icon.png', 180, 0.14, false);
  await render('../src/app/icon.png', 64, 0.08, true);
}

void main();
