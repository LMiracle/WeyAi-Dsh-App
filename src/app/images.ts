/**
 * Images to send with a message: picked (all platforms), or pasted and dropped (H5 / web edition). Read as base64
 * for the mobile API (`ImageInput`), with a local preview URL.
 */
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGES, type ImageInput } from '@/core/api/types'

export type PickedImage = ImageInput & { preview: string; size: number }

export class ImageError extends Error {}

const BY_EXTENSION: Record<string, ImageInput['mediaType']> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }

function mediaTypeOf(name: string, type?: string): ImageInput['mediaType'] | undefined {
  if (type !== undefined && (IMAGE_TYPES as readonly string[]).includes(type)) return type as ImageInput['mediaType']
  const extension = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(name)?.[1]?.toLowerCase()
  return extension === undefined ? undefined : BY_EXTENSION[extension]
}

function check(size: number, mediaType: ImageInput['mediaType'] | undefined): ImageInput['mediaType'] {
  if (mediaType === undefined) throw new ImageError('只能发送 PNG、JPG、WebP 或 GIF 图片。')
  if (size > MAX_IMAGE_BYTES) throw new ImageError('图片太大，每张不能超过 8 MB。')
  return mediaType
}

/** H5: browser files (picked, pasted or dropped). Files that are not images are skipped. */
export async function fromFiles(files: ArrayLike<File>, room: number): Promise<PickedImage[]> {
  const images: PickedImage[] = []
  for (const file of Array.from(files)) {
    if (!file.type.startsWith('image/')) continue
    if (images.length >= room) break
    const mediaType = check(file.size, mediaTypeOf(file.name, file.type))
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new ImageError('读取图片失败。'))
      reader.readAsDataURL(file)
    })
    images.push({ mediaType, data: dataUrl.slice(dataUrl.indexOf(',') + 1), name: file.name || 'image', preview: URL.createObjectURL(file), size: file.size })
  }
  return images
}

type FileSystem = { readFile(options: { filePath: string; encoding: string; success(result: { data: string | ArrayBuffer }): void; fail(error: unknown): void }): void }
type PlusIo = { io?: { resolveLocalFileSystemURL(url: string, ok: (entry: { file(ok: (file: unknown) => void, fail: () => void): void }) => void, fail: () => void): void; FileReader: new () => { onloadend: ((event: { target: { result: string } }) => void) | null; onerror: (() => void) | null; readAsDataURL(file: unknown): void } } }

/** App and mini program: a picked file's bytes as base64. */
function readPath(path: string): Promise<string> {
  const fs = (uni as unknown as { getFileSystemManager?: () => FileSystem }).getFileSystemManager?.()
  if (fs !== undefined) {
    return new Promise((resolve, reject) => fs.readFile({
      filePath: path,
      encoding: 'base64',
      success: result => resolve(typeof result.data === 'string' ? result.data : ''),
      fail: () => reject(new ImageError('读取图片失败。')),
    }))
  }
  // App runtimes without the file system manager: the HTML5+ file API.
  const io = (globalThis as { plus?: PlusIo }).plus?.io
  if (io === undefined) return Promise.reject(new ImageError('这个版本不能读取图片。'))
  return new Promise((resolve, reject) => {
    io.resolveLocalFileSystemURL(path, entry => entry.file(file => {
      const reader = new io.FileReader()
      reader.onloadend = event => { const url = event.target.result; resolve(url.slice(url.indexOf(',') + 1)) }
      reader.onerror = () => reject(new ImageError('读取图片失败。'))
      reader.readAsDataURL(file)
    }, () => reject(new ImageError('读取图片失败。'))), () => reject(new ImageError('读取图片失败。')))
  })
}

/** Pick up to `room` images from the album or camera. Resolves `[]` when the user cancels. */
export function pickImages(room: number): Promise<PickedImage[]> {
  return new Promise((resolve, reject) => {
    uni.chooseImage({
      count: Math.max(1, Math.min(room, MAX_IMAGES)),
      sizeType: ['compressed'],
      success: async result => {
        try {
          // #ifdef H5
          const files = (result.tempFiles as unknown as File[]).filter(file => typeof file === 'object' && 'type' in file)
          resolve(await fromFiles(files, room))
          return
          // #endif
          const picked: PickedImage[] = []
          const entries = Array.isArray(result.tempFiles) ? result.tempFiles as { path: string; size: number }[] : []
          for (const entry of entries.slice(0, room)) {
            const mediaType = check(entry.size, mediaTypeOf(entry.path))
            picked.push({ mediaType, data: await readPath(entry.path), name: entry.path.split('/').pop() ?? 'image', preview: entry.path, size: entry.size })
          }
          resolve(picked)
        } catch (error) {
          reject(error)
        }
      },
      fail: () => resolve([]),
    })
  })
}

/** Strip preview fields before sending. */
export const toInputs = (images: PickedImage[]): ImageInput[] => images.map(({ mediaType, data, name }) => ({ mediaType, data, ...(name === undefined ? {} : { name }) }))
