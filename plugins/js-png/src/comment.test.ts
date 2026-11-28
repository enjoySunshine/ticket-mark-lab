import { expect, test, describe } from "vitest";
import { createJimp } from "@jimp/core";

import png from "./index.js";
import { readComment, readTextChunks } from "./comment.js";

const jimp = createJimp({ formats: [png] });

// Array form: core's `fromBitmap` copies a Buffer's whole backing pool
const redBitmap = { width: 1, height: 1, data: [0xff0000ff] };

describe("PNG comments", () => {
  test("no comment keeps the encoded bytes unchanged", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const buffer = await image.getBuffer("image/png");

    expect(buffer.length).toBe(70);
    expect(buffer.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(buffer.includes(Buffer.from("tEXt", "latin1"))).toBe(false);
    expect(readTextChunks(buffer)).toEqual([]);
  });

  test("writes a Comment tEXt chunk", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const buffer = await image.getBuffer("image/png", { comment: "POST" });

    // tEXt chunk: length 0000000c, type 74455874, "Comment" 00 "POST", CRC
    expect(buffer.toString("hex")).toContain(
      "0000000c74455874436f6d6d656e7400504f5354"
    );
    expect(readTextChunks(buffer)).toEqual([
      { keyword: "Comment", text: "POST" },
    ]);
    expect(readComment(buffer)).toBe("POST");
    expect(png().decode(buffer).comments).toEqual(["POST"]);
  });

  test("writes bytes exactly, without escaping 0xff", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const buffer = await image.getBuffer("image/png", {
      comment: [0x41, 0xff, 0x42],
    });

    // Length 0000000b: 7 keyword bytes + NUL + 3 comment bytes
    expect(buffer.toString('hex')).toContain(
      "0000000b74455874436f6d6d656e740041ff42"
    );
    expect(readTextChunks(buffer)).toEqual([
      { keyword: "Comment", text: "AÿB" },
    ]);
    expect(png().decode(buffer).comments).toEqual(["AÿB"]);
  });

  test("accepts every documented way to pass the comment", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const options = [
      { comment: "POST" },
      { comments: "POST" },
      { text: "POST" },
      { ticket: "POST" },
      { ticketNumber: "POST" },
      { metadata: { text: [{ keyword: "Comment", text: "POST" }] } },
      "POST",
      Buffer.from("POST", "latin1"),
    ];

    for (const option of options) {
      const buffer = await image.getBuffer("image/png", option);
      expect(readComment(buffer)).toBe("POST");
    }
  });

  test("only the tEXt chunk is added, the rest of the file is untouched", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const plain = await image.getBuffer("image/png");
    const withComment = await image.getBuffer("image/png", {
      comment: "POST",
    });

    // Splice the chunk out again: IHDR is 25 bytes after the signature
    const chunkStart = 8 + 25;
    // 4 length + 4 type + 12 data + 4 CRC
    const tEXtChunk = withComment.subarray(chunkStart, chunkStart + 24);
    expect(withComment.subarray(chunkStart + 24)).toEqual(
      plain.subarray(chunkStart)
    );
    expect(tEXtChunk.toString("hex")).toBe(
      "0000000c74455874436f6d6d656e7400504f5354e301d4dc"
    );
    expect(withComment.subarray(0, chunkStart)).toEqual(
      plain.subarray(0, chunkStart)
    );
  });

  test("the pixel is unchanged", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const buffer = await image.getBuffer("image/png", { comment: "POST" });
    const decoded = await jimp.fromBuffer(buffer);

    expect(decoded.getPixelColor(0, 0)).toBe(0xff0000ff);
  });

  test("changing the ticket changes the text that reads back", async () => {
    const image = jimp.fromBitmap(redBitmap);

    for (const ticket of ["POST", "ABCD", "XY"]) {
      const buffer = await image.getBuffer("image/png", { comment: ticket });
      expect(readComment(buffer)).toBe(ticket);
      expect(readTextChunks(buffer)).toEqual([
        { keyword: "Comment", text: ticket },
      ]);
    }
  });
});
