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

/** A comment in the shape the decoder's `comments` output uses */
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
  /** Text stored in a COM segment, e.g. a ticket number */
  comment?: CommentValue;
  /** Alias for `comment`, matching the `comments` decode output */
  comments?: CommentValue;
  /** Alias for `comment` */
  text?: CommentValue;
  /** Alias for `comment` */
  ticket?: CommentValue;
  /** Alias for `comment`, e.g. a print ticket number */
  ticketNumber?: CommentValue;
  /** Metadata object form, e.g. `{ comment: "POST" }` */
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

/** The COM marker, `FFFE` */
export const COMMENT_MARKER = 0xfffe;

function isStandaloneMarker(marker: number) {
  return (
    marker === 0xd8 || // SOI
    marker === 0xd9 || // EOI
    (marker >= 0xd0 && marker <= 0xd7) // RSTn
  );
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

function readUInt16(bytes: Uint8Array, offset: number) {
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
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
 * Inserts a COM segment after the leading APP0 (JFIF) segment, so the header
 * stays in the order readers expect. The payload is written as given: a 0xff
 * byte is not stuffed to `ff00` inside a marker segment.
 *
 * With "POST" the segment is `fffe 0006 504f5354`.
 */
export function insertCommentSegment<T extends Uint8Array>(
  jpeg: T,
  comment: Uint8Array
): T {
  const length = comment.length + 2;

  if (length > 0xffff) {
    throw new Error(
      `JPEG comments can be at most ${0xffff - 2} bytes, got ${comment.length}`
    );
  }

  const header = new Uint8Array(4);
  header[0] = 0xff;
  header[1] = 0xfe;
  header[2] = (length >> 8) & 0xff;
  header[3] = length & 0xff;

  // Start after SOI and insert after APP0 when it is the first segment
  let insertAt = 2;

  if (jpeg.length >= 5 && jpeg[0] === 0xff && jpeg[1] === 0xd8) {
    const marker = jpeg[2] === 0xff ? jpeg[3] : -1;

    if (marker === 0xe0) {
      insertAt = 2 + 2 + readUInt16(jpeg, 4);
    }
  }

  return copyLike(
    jpeg,
    concatBytes([
      jpeg.subarray(0, insertAt),
      header,
      comment,
      jpeg.subarray(insertAt),
    ])
  );
}

/**
 * Reads the bytes of every COM segment in a JPEG. Used so the comment written
 * by this encoder can be read back from the encoded file.
 */
export function readCommentSegments(jpeg: Uint8Array) {
  const comments: Uint8Array[] = [];

  if (jpeg.length < 4) {
    return comments;
  }

  let offset = 2;

  while (offset + 4 <= jpeg.length) {
    if (jpeg[offset] !== 0xff) {
      break;
    }

    const marker = jpeg[offset + 1]!;

    if (marker === 0xff) {
      // Fill byte
      offset += 1;
      continue;
    }

    if (marker === 0xd9) {
      break;
    }

    if (isStandaloneMarker(marker)) {
      offset += 2;
      continue;
    }

    const length = readUInt16(jpeg, offset + 2);

    if (length < 2 || offset + 2 + length > jpeg.length) {
      break;
    }

    if (marker === 0xfe) {
      comments.push(jpeg.subarray(offset + 4, offset + 2 + length));
    }

    // Stop at the start of scan; entropy data is not a segment list
    if (marker === 0xda) {
      break;
    }

    offset += 2 + length;
  }

  return comments;
}

/**
 * The comment text stored in the file. Bytes are decoded as Latin-1 so the
 * text matches the bytes that were written, without escaping.
 */
export function readComment(jpeg: Uint8Array) {
  const [first] = readCommentSegments(jpeg);

  if (!first) {
    return undefined;
  }

  let text = "";

  for (const byte of first) {
    text += String.fromCharCode(byte);
  }

  return text;
}
