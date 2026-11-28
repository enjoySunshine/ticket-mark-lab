<div align="center">
  <img width="200" height="200"
    src="https://s3.amazonaws.com/pix.iemoji.com/images/emoji/apple/ios-11/256/crayon.png">
  <h1>@jimp/png</h1>
  <p>Default Jimp png encoder/decoder.</p>
</div>

## Available Methods

### Jimp.deflateLevel

Sets the deflate level used when saving as PNG format (default is 9)

### Jimp.deflateStrategy

Sets the deflate strategy used when saving as PNG format (default is 3)

### Jimp.filterType

Sets the filter type used when saving as PNG format (default is automatic filters)

### Jimp.colorType

Sets the color type used when saving as PNG format (one of 0, 2, 4, 6)

### Filter Types

```js
Jimp.PNG_FILTER_AUTO;
Jimp.PNG_FILTER_NONE;
Jimp.PNG_FILTER_SUB;
Jimp.PNG_FILTER_UP;
Jimp.PNG_FILTER_AVERAGE;
Jimp.PNG_FILTER_PATH;
```

### Comments and ticket numbers

Pass `comment` (or one of its aliases `comments`, `text`, `ticket`,
`ticketNumber`) to store text in the file. The text is written as a `tEXt`
chunk right after `IHDR`, with the `Comment` keyword and the bytes exactly as
given (Latin-1, no escaping, no padding):

```js
const buffer = await image.getBuffer(JimpMime.png, { comment: "POST" });
```

The chunk for `"POST"` is `0000000c 74455874 436f6d6d656e74 00 504f5354 crc`:
length `0000000c` covers the 7-byte keyword, the NUL separator and the 4
comment bytes. Byte arrays such as `[0x41, 0xff, 0x42]` are written
unchanged, so that comment is length `0000000b` and contains a single `ff`.

Leaving `comment` out keeps the encoded file byte for byte what it was.
Read the text back with `readComment(buffer)` or `readTextChunks(buffer)`, or
from `decode(buffer).comments`.
