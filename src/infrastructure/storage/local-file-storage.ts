import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { FileStorage } from '../../shared/application/ports'

/** Penyimpanan file lokal, disajikan di /uploads/*. Ganti ke S3/R2 untuk produksi. */
export class LocalFileStorage implements FileStorage {
  constructor(
    private readonly dir: string,
    private readonly publicBaseUrl: string,
  ) {}

  async save(key: string, data: ArrayBuffer) {
    const path = join(this.dir, key)
    await mkdir(join(path, '..'), { recursive: true })
    await Bun.write(path, data)
    return `${this.publicBaseUrl.replace(/\/$/, '')}/uploads/${key}`
  }
}
