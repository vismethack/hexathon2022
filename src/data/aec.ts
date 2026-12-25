/**
 * Decoder for CCSDS 121.0-B lossless compression (the format libaec writes), which ECMWF uses inside its GRIB2 files.
 * Plain TypeScript, no DOM: the same code runs in the site's worker and in the script that prepares the data.
 *
 * Samples come in blocks; `rsi` blocks form a reference interval, whose first sample is stored as it is. Every other
 * number is a small, folded difference from the sample before it.
 */
export interface AecSettings {
  /** Bits per sample, 1 to 16 here. */
  bits: number;
  /** Samples per block. */
  block: number;
  /** Blocks per reference sample interval. */
  rsi: number;
  /** The CCSDS flags of GRIB2 template 5.42. */
  flags: number;
}

const SIGNED = 1, PREPROCESS = 8, RESTRICTED = 16, PAD_RSI = 32;
/** A run of zero blocks with this code goes on to the end of its segment of 64 blocks. */
const REST_OF_SEGMENT = 5;

export function decodeAec(src: Uint8Array, count: number, s: AecSettings): Uint16Array {
  const { bits, block, rsi, flags } = s;
  if (bits < 1 || bits > 16) throw new Error(`CCSDS: ${bits} bits per sample is not supported`);
  if (flags & (SIGNED | RESTRICTED | PAD_RSI)) throw new Error(`CCSDS: flags ${flags} are not supported`);
  const pre = (flags & PREPROCESS) !== 0;
  const idBits = bits > 8 ? 4 : 3;
  const plain = (1 << idBits) - 1;
  const max = 2 ** bits - 1;
  const out = new Uint16Array(count);
  const size = src.length;

  // The bit reader: `have` unread bits at the low end of `acc`.
  let pos = 0, acc = 0, have = 0;
  const get = (n: number): number => {
    if (!n) return 0;
    while (have < n) {
      if (pos >= size) throw new Error('CCSDS: the data ends too early');
      acc = ((acc & 0xffff) << 8) | src[pos++]!;
      have += 8;
    }
    have -= n;
    return (acc >>> have) & ((1 << n) - 1);
  };
  /** Zeros up to the next one. */
  const run = (): number => {
    let n = 0;
    for (;;) {
      if (!have) {
        if (pos >= size) throw new Error('CCSDS: the data ends too early');
        acc = src[pos++]!;
        have = 8;
      }
      const rest = acc & ((1 << have) - 1);
      if (rest) {
        const top = 31 - Math.clz32(rest);
        n += have - 1 - top;
        have = top;
        return n;
      }
      n += have;
      have = 0;
    }
  };

  const buf = new Uint16Array(block * rsi);
  let done = 0;
  while (done < count) {
    // One reference sample interval into buf.
    const want = Math.min(block * rsi, count - done);
    let b = 0;
    while (b * block < want) {
      const at = b * block;
      const ref = pre && b === 0 ? 1 : 0;
      const id = get(idBits);
      if (id === 0) {
        const pairs = get(1);
        if (ref) buf[at] = get(bits);
        if (pairs) {
          let i = ref;
          while (i < block) {
            const m = run();
            const sum = Math.floor((Math.sqrt(8 * m + 1) - 1) / 2);
            const second = m - (sum * (sum + 1)) / 2;
            if ((i & 1) === 0) buf[at + i++] = sum - second;
            buf[at + i++] = second;
          }
          b++;
        } else {
          let zeros = run() + 1;
          if (zeros === REST_OF_SEGMENT) zeros = Math.min(rsi - b, 64 - (b % 64));
          else if (zeros > REST_OF_SEGMENT) zeros--;
          if (b + zeros > rsi) throw new Error('CCSDS: a run of zero blocks is too long');
          buf.fill(0, at + ref, at + zeros * block);
          b += zeros;
        }
        continue;
      }
      if (ref) buf[at] = get(bits);
      if (id === plain) for (let i = ref; i < block; i++) buf[at + i] = get(bits);
      else {
        const k = id - 1;
        for (let i = ref; i < block; i++) buf[at + i] = run() << k;
        if (k) for (let i = ref; i < block; i++) buf[at + i]! += get(k);
      }
      b++;
    }
    if (pre) {
      let x = buf[0]!;
      out[done] = x;
      for (let i = 1; i < want; i++) {
        const d = buf[i]!;
        const room = Math.min(x, max - x);
        if (d <= 2 * room) x += d & 1 ? -((d + 1) >> 1) : d >> 1;
        else x = room === x ? d : max - d;
        out[done + i] = x;
      }
    } else out.set(buf.subarray(0, want), done);
    done += want;
  }
  return out;
}
