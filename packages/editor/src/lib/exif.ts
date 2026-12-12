// Reads the capture time from a JPEG's EXIF data. No runtime imports.

const DATE_TIME = 0x0132
const EXIF_IFD = 0x8769
const DATE_TIME_ORIGINAL = 0x9003

/** "YYYY:MM:DD HH:MM:SS", or undefined if the file doesn't say. */
export async function readCaptureTime(file: Blob): Promise<string | undefined> {
  try {
    // EXIF sits at the start of the file
    return parseCaptureTime(new DataView(await file.slice(0, 256 * 1024).arrayBuffer()))
  } catch {
    return undefined // Truncated or malformed metadata
  }
}

function parseCaptureTime(view: DataView): string | undefined {
  if (view.getUint16(0) !== 0xffd8) return undefined

  let offset = 2
  while (offset + 10 < view.byteLength) {
    const marker = view.getUint16(offset)
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return undefined
    // APP1 segment starting with "Exif"
    if (marker === 0xffe1 && view.getUint32(offset + 4) === 0x45786966) {
      return parseTiff(view, offset + 10)
    }
    offset += 2 + view.getUint16(offset + 2)
  }
  return undefined
}

function parseTiff(view: DataView, start: number): string | undefined {
  const little = view.getUint16(start) === 0x4949
  const u16 = (at: number) => view.getUint16(start + at, little)
  const u32 = (at: number) => view.getUint32(start + at, little)

  const findEntry = (ifd: number, tag: number) => {
    const count = u16(ifd)
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12
      if (u16(entry) === tag) return entry
    }
    return undefined
  }

  const readDate = (entry: number | undefined) => {
    if (entry === undefined) return undefined
    const at = start + u32(entry + 8)
    let text = ''
    for (let i = 0; i < 19; i++) text += String.fromCharCode(view.getUint8(at + i))
    return /^[1-9]\d{3}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(text) ? text : undefined
  }

  const root = u32(4)
  const pointer = findEntry(root, EXIF_IFD)
  const original =
    pointer === undefined ? undefined : readDate(findEntry(u32(pointer + 8), DATE_TIME_ORIGINAL))
  return original ?? readDate(findEntry(root, DATE_TIME))
}
