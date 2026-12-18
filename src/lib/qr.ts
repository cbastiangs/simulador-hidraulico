/**
 * Zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1–10).
 * Used offline by the Projector + Phone Classroom QR Drill Mode (Act III.3).
 */

export type QrMatrix = {
  version: number;
  size: number;
  modules: boolean[][];
};

type VersionSpec = {
  version: number;
  totalData: number;
  ecPerBlock: number;
  blocks: readonly number[];
  align: readonly number[];
};

// ISO/IEC 18004 Table 9 (Level L) + Annex E alignment center positions.
const VERSIONS: readonly VersionSpec[] = [
  { version: 1, totalData: 19, ecPerBlock: 7, blocks: [19], align: [] },
  { version: 2, totalData: 34, ecPerBlock: 10, blocks: [34], align: [6, 18] },
  { version: 3, totalData: 55, ecPerBlock: 15, blocks: [55], align: [6, 22] },
  { version: 4, totalData: 80, ecPerBlock: 20, blocks: [80], align: [6, 26] },
  { version: 5, totalData: 108, ecPerBlock: 26, blocks: [108], align: [6, 30] },
  { version: 6, totalData: 136, ecPerBlock: 18, blocks: [68, 68], align: [6, 34] },
  { version: 7, totalData: 156, ecPerBlock: 20, blocks: [78, 78], align: [6, 22, 38] },
  { version: 8, totalData: 194, ecPerBlock: 24, blocks: [97, 97], align: [6, 24, 42] },
  { version: 9, totalData: 232, ecPerBlock: 30, blocks: [116, 116], align: [6, 26, 46] },
  { version: 10, totalData: 274, ecPerBlock: 18, blocks: [68, 68, 69, 69], align: [6, 28, 50] },
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsCompute(data: readonly number[], ecLen: number): number[] {
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], factor);
    }
    gen = next;
  }
  const rem = new Array<number>(ecLen).fill(0);
  for (const byte of data) {
    const coef = byte ^ rem.shift()!;
    rem.push(0);
    if (coef !== 0) {
      for (let i = 0; i < ecLen; i++) {
        rem[i] ^= gfMul(gen[i + 1], coef);
      }
    }
  }
  return rem;
}

function formatBits(mask: number): number {
  // Level L = 01 (binary)
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

function maskCond(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penaltyScore(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  // Rule 1: runs of 5+ same color
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (m[r][c] === m[r][c - 1]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else run = 1;
    }
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (m[r][c] === m[r - 1][c]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else run = 1;
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
  }
  return score;
}

/**
 * Encodes a UTF-8 string into an ISO/IEC 18004 QR matrix (Level L, versions 1–10).
 * Returns null if the text exceeds Version 10-L capacity (~271 UTF-8 bytes).
 */
export function encodeQr(text: string): QrMatrix | null {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSIONS.find((v) => {
    const countBits = v.version <= 9 ? 8 : 16;
    const totalBits = 4 + countBits + bytes.length * 8;
    return totalBits <= v.totalData * 8;
  });
  if (!spec) return null;

  // Build data bit stream: Mode 0100 (Byte), length, bytes, terminator, pad bytes
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const capBits = spec.totalData * 8;
  pushBits(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataBytes.push(byte);
  }
  let padToggle = 0;
  while (dataBytes.length < spec.totalData) {
    dataBytes.push(padToggle % 2 === 0 ? 0xec : 0x11);
    padToggle++;
  }

  // Split into RS blocks and interleave
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (const len of spec.blocks) {
    const block = dataBytes.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    ecBlocks.push(rsCompute(block, spec.ecPerBlock));
  }

  const codewords: number[] = [];
  const maxDataLen = Math.max(...spec.blocks);
  for (let i = 0; i < maxDataLen; i++) {
    for (const b of dataBlocks) if (i < b.length) codewords.push(b[i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) codewords.push(ec[i]);
  }

  const size = 17 + 4 * spec.version;
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const base = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    fixed[r][c] = true;
    base[r][c] = dark;
  };

  // Finder patterns + separators
  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFn(r0 + dr, c0 + dc, inOuter && (onRing || inCore));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const r of spec.align) {
    for (const c of spec.align) {
      if (fixed[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Dark module & reserve format info areas
  setFn(4 * spec.version + 9, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (!fixed[8][i]) fixed[8][i] = true;
    if (!fixed[i][8]) fixed[i][8] = true;
  }
  for (let i = size - 8; i < size; i++) {
    fixed[8][i] = true;
    fixed[i][8] = true;
  }

  // Version info for V7+
  if (spec.version >= 7) {
    const vb = versionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vb >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  // Place codeword bits in zigzag order
  const bitStream: boolean[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) bitStream.push(((cw >> i) & 1) === 1);
  }
  let bi = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let k = 0; k < 2; k++) {
        const c = right - k;
        if (!fixed[r][c]) {
          base[r][c] = bi < bitStream.length ? bitStream[bi++] : false;
        }
      }
    }
    upward = !upward;
  }

  // Pick optimal mask (lowest penalty)
  let bestModules: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = base.map((row, r) =>
      row.map((val, c) => (fixed[r][c] ? val : maskCond(mask, r, c) ? !val : val)),
    );
    // Write format info
    const fb = formatBits(mask);
    for (let i = 0; i <= 5; i++) m[8][i] = ((fb >> (14 - i)) & 1) === 1;
    m[8][7] = ((fb >> 8) & 1) === 1;
    m[8][8] = ((fb >> 7) & 1) === 1;
    m[7][8] = ((fb >> 6) & 1) === 1;
    for (let i = 9; i < 15; i++) m[14 - i][8] = ((fb >> (14 - i)) & 1) === 1;
    for (let i = 0; i < 8; i++) m[8][size - 1 - i] = ((fb >> i) & 1) === 1;
    for (let i = 8; i < 15; i++) m[size - 15 + i][8] = ((fb >> i) & 1) === 1;

    const score = penaltyScore(m);
    if (score < bestScore) {
      bestScore = score;
      bestModules = m;
    }
  }

  return { version: spec.version, size, modules: bestModules! };
}
