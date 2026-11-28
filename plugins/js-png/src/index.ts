import { PNG, PNGOptions as PNGJSOptions } from "pngjs";
import { Bitmap, Format } from "@jimp/types";
import { PNGFilterType, PNGColorType } from "./constants.js";
import {
  CommentOptions,
  CommentValue,
  insertTextChunk,
  readTextChunks,
  resolveComment,
} from "./comment.js";
export type { PNGOptions as PNGJSOptions } from "pngjs";
export type { CommentInput, CommentValue } from "./comment.js";
export { readComment, readTextChunks } from "./comment.js";
export type PNGOptions = Omit<
  PNGJSOptions,
  "filterType" | "colorType" | "inputColorType"
> & {
  filterType?: PNGFilterType;
  colorType?: PNGColorType;
  inputColorType?: PNGColorType;
  /**
   * Text to store in a tEXt chunk, e.g. a print ticket number. Written with
   * the "Comment" keyword, as Latin-1 bytes exactly as given. Leaving it out
   * keeps the encoded file unchanged.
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
  /** Metadata object form, e.g. `{ text: [{ keyword: "Comment" }] }` */
  metadata?: CommentOptions["metadata"];
};

export interface DecodePngOptions {
  checkCRC?: boolean | undefined;
  skipRescale?: boolean | undefined;
}

export * from "./constants.js";

export default function png() {
  return {
    mime: "image/png",
    hasAlpha: true,
    encode: (
      bitmap: Bitmap,
      options: PNGOptions | CommentValue = {}
    ): ReturnType<typeof PNG.sync.write> => {
      // Passing the comment itself is shorthand for `{ comment }`
      const normalized: PNGOptions =
        typeof options === "object" &&
        options !== null &&
        !Array.isArray(options) &&
        !(options instanceof Uint8Array)
          ? (options as PNGOptions)
          : { comment: options };

      const {
        deflateLevel = 9,
        deflateStrategy = 3,
        filterType = PNGFilterType.AUTO,
        colorType,
        inputHasAlpha = true,
        comment,
        comments,
        text,
        ticket,
        ticketNumber,
        metadata,
        ...pngOptions
      } = normalized;

      const png = new PNG({
        width: bitmap.width,
        height: bitmap.height,
      });

      png.data = bitmap.data;

      const encoded = PNG.sync.write(png, {
        ...pngOptions,
        deflateLevel,
        deflateStrategy,
        filterType,
        colorType:
          typeof colorType !== "undefined"
            ? colorType
            : inputHasAlpha
              ? PNGColorType.COLOR_ALPHA
              : PNGColorType.COLOR,
        inputHasAlpha,
      });

      const commentBytes = resolveComment({
        comment,
        comments,
        text,
        ticket,
        ticketNumber,
        metadata,
      });

      return commentBytes
        ? insertTextChunk(encoded, "Comment", commentBytes)
        : encoded;
    },
    decode: (data, options?: DecodePngOptions) => {
      const result = PNG.sync.read(data, options);

      return {
        data: result.data,
        width: result.width,
        height: result.height,
        // Text chunks that were in the file, e.g. the "Comment" ticket
        comments: readTextChunks(data).map(({ text }) => text),
      };
    },
  } satisfies Format<"image/png">;
}
