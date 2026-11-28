<div align="center">
  <img width="200" height="200"
    src="https://s3.amazonaws.com/pix.iemoji.com/images/emoji/apple/ios-11/256/crayon.png">
  <h1>@jimp/jpeg</h1>
  <p>Default Jimp jpeg encoder/decoder.</p>
</div>

## Comments and ticket numbers

Pass `comment` (or one of its aliases `comments`, `text`, `ticket`,
`ticketNumber`) to store text in a `COM` segment (`FFFE`), placed after
APP0. The text is written as the bytes given (Latin-1, no escaping):
a `0xff` byte stays a single `ff` inside the segment, since marker
segments don't use byte stuffing.

```js
const buffer = await image.getBuffer(JimpMime.jpeg, { comment: "POST" });
```

For `"POST"` the segment is `fffe 0006 504f5354`: the length counts the
two length bytes plus the four comment bytes. A `[0x41, 0xff, 0x42]` comment
is `fffe 0005 41ff42`.

Leaving `comment` out keeps the encoded file byte for byte what it was.
Read the text back with `readComment(buffer)` or `readCommentSegments(buffer)`,
or from `decode(buffer).comment` and `decode(buffer).comments`.
