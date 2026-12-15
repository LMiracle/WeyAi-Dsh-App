/** Generated pictures, videos and sounds of tool cards, and pictures of user messages: downloaded once each with this phone's credentials. */

import { currentApi } from './store'

const cache = new Map<string, Promise<string>>()

/** A local file (App, mini program) or blob URL (H5) of a computer file listed in `ToolPart.media`. */
export function mediaSource(path: string): Promise<string> {
  return download('media', path, api => api.mediaRequest(path))
}

/** The same for a picture of a user message (`ImagePart.ref`). */
export function imageSource(ref: string): Promise<string> {
  return download('image', ref, api => api.imageRequest(ref))
}

type Api = ReturnType<typeof currentApi>

function download(kind: string, id: string, request: (api: Api) => { url: string; headers: Record<string, string> }): Promise<string> {
  const api = currentApi()
  const key = `${api.baseUrl}\n${kind}\n${id}`
  let pending = cache.get(key)
  if (pending === undefined) {
    const { url, headers } = request(api)
    pending = new Promise<string>((resolve, reject) => {
      uni.downloadFile({
        url,
        header: headers,
        success: result => {
          if (result.statusCode === 200) resolve(result.tempFilePath)
          else reject(new Error(result.statusCode === 404 ? '文件已不在电脑上' : `下载失败（${result.statusCode}）`))
        },
        fail: error => reject(new Error(error.errMsg ?? '下载失败')),
      })
    })
    cache.set(key, pending)
    // A failure may be passing (offline): let the next look try again.
    pending.catch(() => cache.delete(key))
  }
  return pending
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}
