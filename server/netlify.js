import { Readable } from 'node:stream'

// Stream the Fetch body so the shared handler applies its size limit before buffering.
export function netlifyHandler(handler) {
  return async function handle(request) {
    const req = request.body ? Readable.fromWeb(request.body) : Readable.from([])
    req.method = request.method
    req.headers = Object.fromEntries(request.headers)

    const headers = new Headers()
    let response
    const res = {
      setHeader(name, value) { headers.set(name, value) },
      end(body) { response = new Response(body, { status: this.statusCode, headers }) },
    }
    try {
      await handler(req, res)
      return response
    } finally {
      req.destroy()
    }
  }
}
