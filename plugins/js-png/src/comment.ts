/**
 * The ways a comment (for example a print ticket number) can be passed to an
 * encoder. Strings are stored as Latin-1, which keeps byte values 0x00-0xff
 * exactly as written, while typed arrays and plain arrays are used byte for
 * byte.
 *
 * Bytes are handled as `Uint8Array` so this module doesn't need Node types;
 * a `Buffer` is a `Uint8Array`, so callers can still pass one.
 */
export type CommentInput = string | Uint8Array | readonly number[];

/** A text chunk in the shape PNG metadata is usually described with */
export interface TextChunkLike {
  keyword?: string;
  text?: string;
  [key: string]: unknown;
}

export type CommentValue =
  | CommentInput
  | TextChunkLike
  | readonly (CommentInput | TextChunkLike)[];

export interface CommentOptions {
  /** Text stored in a tEXt chunk, e.g. a ticket number */
  comment?: CommentValue;
  /** Alias for `comment`, matching the `comments` decode output */
  comments?: CommentValue;
  /** Alias for `comment`, named after PNG's text metadata */
  text?: CommentValue;
  /** Alias for `comment` */
  ticket?: CommentValue;
  /** Alias for `comment`, e.g. a print ticket number */
  ticketNumber?: CommentValue;
  /** Metadata object, e.g. `{ text: [{ keyword: "Comment", text: "POST" }] }` */
  metadata?: {
    comment?: CommentValue;
    comments?: CommentValue;
    text?: CommentValue;
    ticket?: CommentValue;
    ticketNumber?: CommentValue;
  };
}

function stringToBytes(text: string) {
  const bytes = new Uint8Array(text.length);

  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }

  return bytes;
}

function inputToBytes(value: unknown): Uint8Array | undefined {
  if (typeof value === "string") {
    return value.length > 0 ? stringToBytes(value) : undefined;
  }

  if (value instanceof Uint8Array) {
    return value.length > 0
      ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      : undefined;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return undefined;
    }

    // An array of strings (or byte arrays) is a list of comments, not bytes
    if (!value.every((entry) => typeof entry === "number")) {
      return undefined;
    }

    return Uint8Array.from(value as number[]);
  }

  return undefined;
}

/**
 * Pulls the text out of the shapes a comment can be passed in: bytes, a
 * string, a `{ keyword, text }` chunk, or a list of any of those.
 */
function valueToBytes(value: unknown): Uint8Array | undefined {
  const bytes = inputToBytes(value);

  if (bytes) {
    return bytes;
  }

  if (Array.isArray(value)) {
    const preferred = value.find(
      (entry) =>
        typeof entry === "object" &&
        entry !== null &&
        String((entry as TextChunkLike).keyword).toLowerCase() === "comment"
    );

    return valueToBytes(preferred ?? value[0]);
  }

  if (typeof value === "object" && value !== null) {
    const record = value as TextChunkLike & {
      comment?: unknown;
      comments?: unknown;
      value?: unknown;
      data?: unknown;
    };

    return (
      valueToBytes(record.text) ??
      valueToBytes(record.comment) ??
      valueToBytes(record.comments) ??
      valueToBytes(record.value) ??
      valueToBytes(record.data)
    );
  }

  return undefined;
}

/**
 * Picks the comment out of the supported option aliases. Returns `undefined`
 * when no comment was given, so the encoded file stays byte for byte the
 * same as before.
 */
export function resolveComment(
  options: CommentOptions
): Uint8Array | undefined {
  const { comment, comments, text, ticket, ticketNumber, metadata } = options;

  return (
    valueToBytes(comment) ??
    valueToBytes(comments) ??
    valueToBytes(text) ??
    valueToBytes(ticket) ??
    valueToBytes(ticketNumber) ??
    valueToBytes(metadata?.comment) ??
    valueToBytes(metadata?.comments) ??
    valueToBytes(metadata?.text) ??
    valueToBytes(metadata?.ticket) ??
    valueToBytes(metadata?.ticketNumber)
  );
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);

  for (let n = 0; n < 256; n++) {
    let c = n;

    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }

    table[n] = c >>> 0;
  }

  return table;
})();

function crc32(data: Uint8Array) {
  let crc = 0xffffffff;

  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function latin1ToBytes(text: string) {
  return stringToBytes(text);
}

function concatBytes(parts: Uint8Array[]) {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const result = new Uint8Array(length);

  let offset = 0;

  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }

  return result;
}

/**
 * Copies the bytes into the same kind of buffer as `sample`, so a `Buffer`
 * input gives a `Buffer` back (with its methods) without this module having
 * to name the Node type.
 */
function copyLike<T extends Uint8Array>(sample: T, bytes: Uint8Array): T {
  const Ctor = sample.constructor as {
    from?: (source: Uint8Array) => Uint8Array;
  };

  if (typeof Ctor.from === "function") {
    return Ctor.from(bytes) as T;
  }

  return bytes as T;
}

function readUInt32(bytes: Uint8Array, offset: number) {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function makeChunk(type: string, data: Uint8Array) {
  const length = new Uint8Array(4);
  const lengthValue = data.length;

  length[0] = (lengthValue >>> 24) & 0xff;
  length[1] = (lengthValue >>> 16) & 0xff;
  length[2] = (lengthValue >>> 8) & 0xff;
  length[3] = lengthValue & 0xff;

  const typeBytes = latin1ToBytes(type);
  const crc = crc32(concatBytes([typeBytes, data]));
  const crcBytes = new Uint8Array(4);
  crcBytes[0] = (crc >>> 24) & 0xff;
  crcBytes[1] = (crc >>> 16) & 0xff;
  crcBytes[2] = (crc >>> 8) & 0xff;
  crcBytes[3] = crc & 0xff;

  return concatBytes([length, typeBytes, data, crcBytes]);
}

function bytesToLatin1(bytes: Uint8Array) {
  let text = "";

  for (let i = 0; i < bytes.length; i++) {
    text += String.fromCharCode(bytes[i]!);
  }

  return text;
}

/**
 * Inserts a tEXt chunk right after IHDR. With the "Comment" keyword and a
 * NUL separator, "POST" is stored as:
 *
 *   length 0000000c, type 74455874, data 436f6d6d656e7400504f5354, CRC
 *
 * The bytes after the NUL are written as given: no escaping and no extra
 * padding bytes.
 */
export function insertTextChunk<T extends Uint8Array>(
  png: T,
  keyword: string,
  text: Uint8Array,
  type = "tEXt"
): T {
  const data = concatBytes([
    latin1ToBytes(keyword),
    Uint8Array.of(0),
    text,
  ]);
  const chunk = makeChunk(type, data);

  // PNG signature (8 bytes) + IHDR (4 length + 4 type + 13 data + 4 CRC)
  let offset = 8;
  let insertAt = 8 + 25;

  while (offset + 12 <= png.length) {
    const length = readUInt32(png, offset);
    const chunkType = bytesToLatin1(png.subarray(offset + 4, offset + 8));

    if (chunkType === "IHDR") {
      insertAt = offset + 12 + length;
      break;
    }

    offset += 12 + length;
  }

  return copyLike(
    png,
    concatBytes([png.subarray(0, insertAt), chunk, png.subarray(insertAt)])
  );
}

/**
 * Reads the text of every tEXt chunk in a PNG. Used so the comment written by
 * this encoder can be read back from the encoded file.
 */
export function readTextChunks(png: Uint8Array) {
  const chunks: { keyword: string; text: string }[] = [];

  if (png.length < 8) {
    return chunks;
  }

  let offset = 8;

  while (offset + 12 <= png.length) {
    const length = readUInt32(png, offset);
    const type = bytesToLatin1(png.subarray(offset + 4, offset + 8));

    if (type === "tEXt") {
      const data = png.subarray(offset + 8, offset + 8 + length);
      const separator = data.indexOf(0);

      if (separator > 0) {
        chunks.push({
          keyword: bytesToLatin1(data.subarray(0, separator)),
          text: bytesToLatin1(data.subarray(separator + 1)),
        });
      }
    }

    if (type === "IEND") {
      break;
    }

    offset += 12 + length;
  }

  return chunks;
}

/** The text stored under the "Comment" keyword, if there is any */
export function readComment(png: Uint8Array) {
  const chunk = readTextChunks(png).find(
    ({ keyword }) => keyword.toLowerCase() === "comment"
  );

  return chunk?.text;
}
