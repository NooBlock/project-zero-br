import * as THREE from 'three';

const texCache = new Map<string, THREE.Texture>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalizeTexture(canvas: HTMLCanvasElement, rx = 1, ry = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBiomeGroundTexture(biome: 'emerald_isle' | 'crimson_mesa' | 'aurora_tundra' | 'training_range'): THREE.Texture {
  const key = `ground_hi_${biome}`;
  const cached = texCache.get(key);
  if (cached) return cached;

  const repeat = biome === 'training_range' ? 30 : 110;
  const fileMap: Record<string, string> = {
    emerald_isle: '/textures/grass_ground.jpg',
    crimson_mesa: '/textures/desert_sand.jpg',
    aurora_tundra: '/textures/tundra_snow.jpg',
    training_range: '/textures/concrete_tarmac.jpg'
  };

  if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
    const loader = new THREE.TextureLoader();
    const tex = loader.load(fileMap[biome]);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    texCache.set(key, tex);
    return tex;
  }

  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = biome === 'training_range' ? '#5c6670' : biome === 'crimson_mesa' ? '#d19a6a' : biome === 'aurora_tundra' ? '#eef4f8' : '#6c9150';
  ctx.fillRect(0, 0, 512, 512);
  const tex = finalizeTexture(c, repeat, repeat);
  texCache.set(key, tex);
  return tex;
}

export function createBuildingWallTexture(baseHex: string, trimHex = '#4b5563'): THREE.Texture {
  const key = `wall_${baseHex}_${trimHex}`;
  const cached = texCache.get(key);
  if (cached) return cached;

  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2500; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.045)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  ctx.fillStyle = trimHex;
  ctx.globalAlpha = 0.28;
  ctx.fillRect(0, 212, 256, 44);
  ctx.globalAlpha = 0.14;
  for (let y = 0; y < 256; y += 32) {
    ctx.fillRect(0, y, 256, 2);
  }
  ctx.globalAlpha = 1;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(0,0,0,0.08)');
  grad.addColorStop(0.25, 'rgba(0,0,0,0)');
  grad.addColorStop(0.8, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = finalizeTexture(c, 2, 1);
  texCache.set(key, tex);
  return tex;
}

export function createContainerTexture(baseHex: string): THREE.Texture {
  const key = `cont_${baseHex}`;
  const cached = texCache.get(key);
  if (cached) return cached;

  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 12) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, 0, 5, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(x + 5, 0, 3, 128);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 120);

  const tex = finalizeTexture(c, 1, 1);
  texCache.set(key, tex);
  return tex;
}

export function createHexShieldTexture(): THREE.Texture {
  const key = 'hex_shield';
  const cached = texCache.get(key);
  if (cached) return cached;

  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.9)';
  ctx.lineWidth = 2.5;
  const r = 20;
  const h = r * Math.sqrt(3);
  for (let row = -1; row < 12; row++) {
    for (let col = -1; col < 12; col++) {
      const cx = col * r * 1.5;
      const cy = row * h + (col % 2 === 0 ? 0 : h / 2);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i;
        const px = cx + r * Math.cos(ang);
        const py = cy + r * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = finalizeTexture(c, 1, 1);
  texCache.set(key, tex);
  return tex;
}

export function createSignboardTexture(title: string, subtitle: string, accent = '#fbbf24'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = 'rgba(15,23,42,0.95)';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);
  ctx.fillStyle = accent;
  ctx.font = 'bold 42px system-ui, "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 48);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 22px system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillText(subtitle, 256, 92);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createGridDetailTexture(baseHex: string, _lineHex: string, _size = 128, _step = 16): THREE.Texture {
  return createBuildingWallTexture(baseHex);
}
