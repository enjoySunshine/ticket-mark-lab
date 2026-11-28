import JPEG from "jpeg-js";
import { Bitmap, Format } from "@jimp/types";
import {
  CommentOptions,
  CommentValue,
  insertCommentSegment,
  readComment,
  resolveComment,
} from "./comment.js";

export type { CommentInput, CommentValue } from "./comment.js";
export { readComment, readCommentSegments } from "./comment.js";

export interface JPEGOptions {
  quality?: number;
  /**
   * Text to store in a COM segment, e.g. a print ticket number. Written as
   * Latin-1 bytes exactly as given. Leaving it out keeps the encoded file
   * unchanged.
   */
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
  metadata?: CommentOptions["metadata"];
}

export interface DecodeJpegOptions {
  useTArray?: false;
  colorTransform?: boolean;
  formatAsRGBA?: boolean;
  tolerantDecoding?: boolean;
  maxResolutionInMP?: number;
  maxMemoryUsageInMB?: number;
}

export default function jpeg() {
  return {
    mime: "image/jpeg",
    encode: (
      bitmap: Bitmap,
      options: JPEGOptions | CommentValue = {}
    ): ReturnType<typeof JPEG.encode>["data"] => {
      // Passing the comment itself is shorthand for `{ comment }`
      const normalized: JPEGOptions =
        typeof options === "object" &&
        options !== null &&
        !Array.isArray(options) &&
        !(options instanceof Uint8Array)
          ? (options as JPEGOptions)
          : { comment: options };

      const {
        quality = 100,
        comment,
        comments,
        text,
        ticket,
        ticketNumber,
        metadata,
      } = normalized;

      const encoded = JPEG.encode(bitmap, quality).data;
      const commentBytes = resolveComment({
        comment,
        comments,
        text,
        ticket,
        ticketNumber,
        metadata,
      });

      return commentBytes
        ? insertCommentSegment(encoded, commentBytes)
        : encoded;
    },
    decode: (data, options?: DecodeJpegOptions) => {
      const image = JPEG.decode(data, options);
      const comment = readComment(data);

      return comment === undefined ? image : { ...image, comment };
    },
  } satisfies Format<"image/jpeg">;
}
