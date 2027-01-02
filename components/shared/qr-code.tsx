const SIZE = 21;
const DATA_CODEWORDS = 19;
const ERROR_CODEWORDS = 7;

function multiplyGf(a: number, b: number) {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product;
}

function createErrorCorrection(data: number[]) {
  let generator = [1];
  let root = 1;

  for (let index = 0; index < ERROR_CODEWORDS; index += 1) {
    const next = new Array<number>(generator.length + 1).fill(0);
    for (let coefficient = 0; coefficient < generator.length; coefficient += 1) {
      next[coefficient] ^= generator[coefficient];
      next[coefficient + 1] ^= multiplyGf(generator[coefficient], root);
    }
    generator = next;
    root = multiplyGf(root, 2);
  }

  const remainder = new Array<number>(ERROR_CODEWORDS).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder.shift()!;
    remainder.push(0);
    for (let index = 0; index < ERROR_CODEWORDS; index += 1) {
      remainder[index] ^= multiplyGf(generator[index + 1], factor);
    }
  }
  return remainder;
}

function encodeData(value: string) {
  const bytes = Array.from(new TextEncoder().encode(value));
  if (bytes.length > 17) {
    throw new Error("Ticket QR payload exceeds Version 1-L capacity.");
  }

  const bits: number[] = [];
  const appendBits = (number: number, length: number) => {
    for (let index = length - 1; index >= 0; index -= 1) {
      bits.push((number >>> index) & 1);
    }
  };

  appendBits(0b0100, 4);
  appendBits(bytes.length, 8);
  for (const byte of bytes) appendBits(byte, 8);
  for (let index = 0; index < Math.min(4, DATA_CODEWORDS * 8 - bits.length); index += 1) {
    bits.push(0);
  }
  while (bits.length % 8 !== 0) bits.push(0);

  const data = Array.from({ length: bits.length / 8 }, (_, index) => {
    return bits.slice(index * 8, index * 8 + 8).reduce((byte, bit) => (byte << 1) | bit, 0);
  });
  let padByte = 0xec;
  while (data.length < DATA_CODEWORDS) {
    data.push(padByte);
    padByte ^= 0xec ^ 0x11;
  }

  return [...data, ...createErrorCorrection(data)].flatMap((byte) =>
    Array.from({ length: 8 }, (_, index) => (byte >>> (7 - index)) & 1),
  );
}

export function createQrMatrix(value: string) {
  const matrix = Array.from({ length: SIZE }, () => new Array<boolean>(SIZE).fill(false));
  const reserved = Array.from({ length: SIZE }, () => new Array<boolean>(SIZE).fill(false));

  const setFunctionModule = (x: number, y: number, dark: boolean) => {
    if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) {
      matrix[y][x] = dark;
      reserved[y][x] = true;
    }
  };

  const drawFinder = (left: number, top: number) => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const distance = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
        setFunctionModule(left + dx, top + dy, dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 && distance !== 2);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(SIZE - 7, 0);
  drawFinder(0, SIZE - 7);

  for (let index = 8; index < SIZE - 8; index += 1) {
    setFunctionModule(index, 6, index % 2 === 0);
    setFunctionModule(6, index, index % 2 === 0);
  }

  const formatData = 0b01000;
  let formatRemainder = formatData << 10;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if (((formatRemainder >>> bit) & 1) !== 0) {
      formatRemainder ^= 0x537 << (bit - 10);
    }
  }
  const formatBits = ((formatData << 10) | formatRemainder) ^ 0x5412;
  const formatBit = (index: number) => ((formatBits >>> index) & 1) !== 0;

  for (let index = 0; index <= 5; index += 1) setFunctionModule(8, index, formatBit(index));
  setFunctionModule(8, 7, formatBit(6));
  setFunctionModule(8, 8, formatBit(7));
  setFunctionModule(7, 8, formatBit(8));
  for (let index = 9; index < 15; index += 1) {
    setFunctionModule(14 - index, 8, formatBit(index));
  }
  for (let index = 0; index < 8; index += 1) {
    setFunctionModule(SIZE - 1 - index, 8, formatBit(index));
  }
  for (let index = 8; index < 15; index += 1) {
    setFunctionModule(8, SIZE - 15 + index, formatBit(index));
  }
  setFunctionModule(8, SIZE - 8, true);

  const bits = encodeData(value);
  let bitIndex = 0;
  let upward = true;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < SIZE; vertical += 1) {
      const y = upward ? SIZE - 1 - vertical : vertical;
      for (let offset = 0; offset < 2; offset += 1) {
        const x = right - offset;
        if (reserved[y][x]) continue;
        const bit = bitIndex < bits.length ? bits[bitIndex] : 0;
        matrix[y][x] = (bit === 1) !== ((x + y) % 2 === 0);
        bitIndex += 1;
      }
    }
    upward = !upward;
  }

  return matrix;
}

export function QrCode({ value, className = "" }: { value: string; className?: string }) {
  const matrix = createQrMatrix(value);
  const path = matrix.flatMap((row, y) =>
    row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])),
  );

  return (
    <svg
      className={`qr-code ${className}`.trim()}
      viewBox={`-4 -4 ${SIZE + 8} ${SIZE + 8}`}
      role="img"
      aria-label={`QR code for ticket ${value}`}
      shapeRendering="crispEdges"
    >
      <rect x="-4" y="-4" width={SIZE + 8} height={SIZE + 8} fill="#fff" />
      <path d={path.join("")} fill="var(--color-ink)" />
    </svg>
  );
}
