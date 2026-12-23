// Fastest Phone Normalizer: one byte pass, no regex, no per-line strings.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

// Table packed as [trunkFlag, lengthMask] where bit L set means length L ok.
// Two-digit codes indexed by code; three-digit codes in a Map keyed by code.
const M = (...lens) => lens.reduce((a, l) => a | (1 << l), 0);
const two = new Int32Array(100).fill(-1);
const def2 = (code, trunk, mask) => { two[code] = (trunk << 16) | mask; };
def2(20, 1, M(8, 9, 10)); def2(27, 1, M(9)); def2(30, 0, M(10));
def2(31, 1, M(9)); def2(32, 1, M(8, 9)); def2(33, 1, M(9));
def2(34, 0, M(9)); def2(39, 0, M(6, 7, 8, 9, 10, 11)); def2(40, 1, M(9));
def2(41, 1, M(9)); def2(44, 1, M(9, 10)); def2(45, 0, M(8));
def2(46, 1, M(7, 8, 9)); def2(47, 0, M(8)); def2(48, 0, M(9));
def2(49, 1, M(6, 7, 8, 9, 10, 11)); def2(51, 1, M(8, 9));
def2(52, 0, M(10)); def2(55, 1, M(10, 11)); def2(56, 0, M(9));
def2(60, 1, M(8, 9, 10)); def2(61, 1, M(9)); def2(64, 1, M(8, 9, 10));
def2(65, 0, M(8)); def2(66, 1, M(8, 9)); def2(81, 1, M(9, 10));
def2(82, 1, M(8, 9, 10)); def2(84, 1, M(9, 10)); def2(86, 1, M(10, 11));
def2(90, 1, M(10)); def2(91, 1, M(10)); def2(92, 1, M(9, 10));
def2(94, 1, M(9));
const three = new Map();
const def3 = (code, trunk, mask) => three.set(code, (trunk << 16) | mask);
def3(212, 1, M(9)); def3(234, 1, M(8, 10)); def3(254, 1, M(9));
def3(351, 0, M(9)); def3(353, 1, M(7, 8, 9)); def3(380, 1, M(9));
def3(420, 0, M(9)); def3(852, 0, M(8)); def3(886, 1, M(8, 9));
def3(966, 1, M(9)); def3(971, 1, M(8, 9)); def3(972, 1, M(8, 9));

const inDir = process.argv[2] || "/input";
const outDir = process.argv[3] || "/output";
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + "/" + name);
const out = Buffer.allocUnsafe(buf.length + 1024);
let op = 0;
const digits = new Uint8Array(80);
const INVALID = [73, 78, 86, 65, 76, 73, 68, 10];

function writeInvalid() {
  for (let i = 0; i < 8; i++) out[op++] = INVALID[i];
}

// Validate extension tail buf[s..e). Returns true if well formed.
function validTail(s, e) {
  let i = s;
  const c = buf[i] | 32;
  if (buf[i] === 35) { // #
    i++;
  } else if (c === 120) { // x
    i++;
  } else if (c === 101) { // e: ext, ext., extension
    // extension
    const word = "extension";
    let j = 0;
    while (j < 9 && i + j < e && (buf[i + j] | 32) === word.charCodeAt(j)) j++;
    if (j === 9) {
      i += 9;
    } else if (j >= 3) {
      i += 3;
      if (i < e && buf[i] === 46) i++; // ext.
    } else {
      return false;
    }
  } else {
    return false;
  }
  while (i < e && (buf[i] === 32 || buf[i] === 9)) i++;
  let count = 0;
  while (i < e && buf[i] >= 48 && buf[i] <= 57) { i++; count++; }
  if (count < 1 || count > 6) return false;
  while (i < e && (buf[i] === 32 || buf[i] === 9)) i++;
  return i === e;
}

let pos = 0;
const len = buf.length;
while (pos < len) {
  let eol = buf.indexOf(10, pos);
  if (eol === -1) eol = len;
  let end = eol;
  if (end > pos && buf[end - 1] === 13) end--;
  let n = 0;
  let plus = false;
  let bad = false;
  for (let i = pos; i < end; i++) {
    const b = buf[i];
    if (b >= 48 && b <= 57) {
      if (n < 80) digits[n] = b - 48;
      n++;
    } else if (b === 43) { // +
      if (plus || n > 0) { bad = true; break; }
      plus = true;
    } else if (b === 32 || b === 9 || b === 45 || b === 46 || b === 47 || b === 40 || b === 41) {
      // noise
    } else if ((b >= 65 && b <= 90) || (b >= 97 && b <= 122) || b === 35) {
      if (!validTail(i, end)) bad = true;
      break;
    } else {
      bad = true;
      break;
    }
  }
  pos = eol + 1;
  if (bad || n === 0 || n > 24) { writeInvalid(); continue; }
  let start = 0;
  if (!plus) {
    if (digits[0] === 0 && digits[1] === 0 && n >= 2) start = 2;
    else if (digits[0] === 0 && digits[1] === 1 && digits[2] === 1 && n >= 3) start = 3;
    else if (digits[0] === 0) { writeInvalid(); continue; }
    else if (n === 10 && digits[0] >= 2) {
      out[op++] = 43; out[op++] = 49;
      for (let i = 0; i < 10; i++) out[op++] = 48 + digits[i];
      out[op++] = 10;
      continue;
    }
  }
  const rem = n - start;
  let codeLen = 0;
  let packed = -1;
  let code = 0;
  if (rem >= 1 && digits[start] === 1) {
    codeLen = 1; code = 1; packed = M(10); // trunk none
  } else if (rem >= 2) {
    code = digits[start] * 10 + digits[start + 1];
    packed = two[code];
    if (packed !== -1) {
      codeLen = 2;
    } else if (rem >= 3) {
      code = code * 10 + digits[start + 2];
      const p3 = three.get(code);
      if (p3 !== undefined) { packed = p3; codeLen = 3; }
    }
  }
  if (codeLen === 0) { writeInvalid(); continue; }
  let natStart = start + codeLen;
  if ((packed >> 16) === 1 && natStart < n && digits[natStart] === 0) natStart++;
  const natLen = n - natStart;
  if (natLen < 0 || natLen > 20 || ((packed & 0xffff) >> natLen & 1) === 0) {
    writeInvalid(); continue;
  }
  const first = digits[natStart];
  if (code === 1) {
    if (first < 2) { writeInvalid(); continue; }
  } else if (code !== 39 && first === 0) {
    writeInvalid(); continue;
  }
  out[op++] = 43;
  for (let i = start; i < start + codeLen; i++) out[op++] = 48 + digits[i];
  for (let i = natStart; i < n; i++) out[op++] = 48 + digits[i];
  out[op++] = 10;
}

mkdirSync(outDir, { recursive: true });
const outName = name.replace(/\.in$/, ".out");
writeFileSync(outDir + "/" + outName, out.subarray(0, op));
