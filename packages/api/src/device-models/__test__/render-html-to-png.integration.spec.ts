import type { Logger } from '@nestjs/common'
import type { AddressInfo } from 'node:net'
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { makeDeviceModel, makePalette } from '../../test/fixtures.js'
import { asService } from '../../test/mockService.js'
import { isPrivateAddress } from '../../utils/ssrfGuard.js'
import { renderHtmlToPng } from '../render-html-to-png.js'
import { closeSharedBrowser, setRenderRequestPolicy } from '../shared-browser.js'

const execFileAsync = promisify(execFile)

function magickAvailable(): boolean {
  try {
    execFileSync('magick', ['--version'])
    return true
  }
  catch {
    return false
  }
}

/** One of this host's own private, non-loopback IPv4 addresses, if it has one: a render page never reaches loopback. */
const OWN_PRIVATE_ADDRESS = Object.values(os.networkInterfaces()).flat().find(entry => entry && entry.family === 'IPv4' && !entry.internal && isPrivateAddress(entry.address))?.address

const TARGET = {
  model: makeDeviceModel({ width: 800, height: 480 }),
  palette: makePalette({ id: 'bw', grays: 2, colors: null, frameworkClass: 'screen--1bit' }),
}

describe.runIf(OWN_PRIVATE_ADDRESS && magickAvailable())('a page that draws after load (real Chrome and magick)', () => {
  let tmpDir: string
  let server: http.Server
  const logger = asService<Logger>({ log: () => {}, error: () => {} })

  beforeAll(async () => {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'kuroshiro-render-'))
    // Slow enough that a screenshot taken at `load` misses it.
    server = http.createServer((_request, response) => {
      setTimeout(() => {
        response.writeHead(200, { 'content-type': 'image/svg+xml' })
        response.end('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480"><rect width="800" height="480"/></svg>')
      }, 300)
    })
    await new Promise<void>(resolve => server.listen(0, '0.0.0.0', resolve))
    setRenderRequestPolicy({ demoMode: false, apiPort: 3000, apiUrl: 'http://localhost:3000', allowedPrivateHosts: [OWN_PRIVATE_ADDRESS!] })
  })

  afterAll(async () => {
    await closeSharedBrowser()
    await new Promise(resolve => server.close(resolve))
    await fs.promises.rm(tmpDir, { recursive: true, force: true })
  })

  it('shows an image its script adds once the page has loaded', async () => {
    const output = path.join(tmpDir, 'late-image.png')
    const { port } = server.address() as AddressInfo
    const html = `<html><body style="margin:0"><script>
      addEventListener('load', () => setTimeout(() => { const image = new Image(); image.src = 'http://${OWN_PRIVATE_ADDRESS}:${port}/'; document.body.append(image) }))
    </script></body></html>`

    await renderHtmlToPng(html, TARGET, output, logger)

    const { stdout } = await execFileAsync('magick', [output, '-colorspace', 'Gray', '-format', '%[fx:mean]', 'info:'])
    expect(Number(stdout)).toBeLessThan(0.1)
  }, 60_000)
})
