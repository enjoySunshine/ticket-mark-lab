import { expect, test, describe } from "vitest";
import { createJimp } from "@jimp/core";

import jpeg from "./index.js";
import { readComment, readCommentSegments } from "./comment.js";

const jimp = createJimp({ formats: [jpeg] });

// Array form: core's `fromBitmap` copies a Buffer's whole backing pool
const redBitmap = { width: 1, height: 1, data: [0xff0000ff] };

describe("JPEG comments", () => {
  test("no comment keeps the encoded bytes unchanged", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const buffer = await image.getBuffer("image/jpeg");

    expect(buffer.length).toBe(618);
    expect(buffer.subarray(0, 4).toString("hex")).toBe("ffd8ffe0");
    expect(buffer.includes(Buffer.from([0xff, 0xfe]))).toBe(false);
    expect(readCommentSegments(buffer)).toEqual([]);
  });

  test("writes a COM segment with a 0006 length", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const buffer = await image.getBuffer("image/jpeg", { comment: "POST" });

    expect(buffer.includes(Buffer.from("fffe0006504f5354", "hex"))).toBe(true);
    expect(readCommentSegments(buffer)).toEqual([Buffer.from("POST")]);
    expect(readComment(buffer)).toBe("POST");
    expect(jpeg().decode(buffer).comments).toEqual(["POST"]);
  });

  test("writes 0xff as a single byte, without stuffing", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const buffer = await image.getBuffer("image/jpeg", {
      comment: [0x41, 0xff, 0x42],
    });

    // Length 0005 covers the two length bytes plus 41 ff 42
    expect(buffer.includes(Buffer.from("fffe000541ff42", "hex"))).toBe(true);
    expect(buffer.includes(Buffer.from("fffe000641ff0042", "hex"))).toBe(
      false
    );
    expect(readCommentSegments(buffer)).toEqual([
      Buffer.from([0x41, 0xff, 0x42]),
    ]);
    expect(readComment(buffer)).toBe("AÿB");
  });

  test("accepts every documented way to pass the comment", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const options = [
      { comment: "POST" },
      { comments: "POST" },
      { text: "POST" },
      { ticket: "POST" },
      { ticketNumber: "POST" },
      { metadata: { comment: "POST" } },
      "POST",
      Buffer.from("POST", "latin1"),
    ];

    for (const option of options) {
      const buffer = await image.getBuffer("image/jpeg", option);
      expect(readComment(buffer)).toBe("POST");
    }
  });

  test("changing the ticket changes the text that reads back", async () => {
    const image = jimp.fromBitmap(redBitmap);

    for (const ticket of ["POST", "ABCD", "XY"]) {
      const buffer = await image.getBuffer("image/jpeg", { comment: ticket });
      expect(readCommentSegments(buffer)).toEqual([Buffer.from(ticket)]);
      expect(readComment(buffer)).toBe(ticket);
      expect(jpeg().decode(buffer).comments).toEqual([ticket]);
    }
  });

  test("only the COM segment is added, the rest of the file is untouched", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const plain = await image.getBuffer("image/jpeg");
    const withComment = await image.getBuffer("image/jpeg", {
      comment: "POST",
    });

    // APP0 is 18 bytes: SOI, APP0, then the COM segment, then the rest
    expect(withComment.subarray(0, 20)).toEqual(plain.subarray(0, 20));
    expect(withComment.subarray(28)).toEqual(plain.subarray(20));
  });

  test("the pixel is unchanged", async () => {
    const image = jimp.fromBitmap(redBitmap);
    const buffer = await image.getBuffer("image/jpeg", { comment: "POST" });
    const decoded = await jimp.fromBuffer(buffer);

    expect(decoded.getPixelColor(0, 0)).toBe(0xfe0000ff);
  });
});
