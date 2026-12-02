import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, ok } from '../../../presentation/http/response'
import type { DevicesService } from '../../devices/application/devices.service'
import type { PushResult as PushResultT, SyncService } from '../application/sync.service'
import { Discount } from '../../discounts/presentation/discounts.routes'
import { Member, MemberSettings } from '../../members/presentation/members.routes'
import { Category, MenuItem, SharedAddon } from '../../menu/presentation/menu.routes'
import { OutletProfile, PaymentSettings, ReceiptSettings } from '../../settings/presentation/settings.routes'
import { DiningTable } from '../../tables/presentation/tables.routes'
import { payloadErrors, PushBody, PushResult } from './sync.schemas'

const PullResponse = t.Object({
  cursor: t.String(),
  serverTime: t.String(),
  tenant: t.Object({ id: t.String(), name: t.String() }),
  device: t.Object({ id: t.String(), code: t.String(), name: t.String() }),
  categories: t.Array(Category),
  menuItems: t.Array(MenuItem),
  employees: t.Array(
    t.Object({
      id: t.String(),
      name: t.String(),
      role: t.String(),
      pinHash: t.String(),
      pinSalt: t.String(),
      active: t.Boolean(),
    }),
  ),
  receiptSettings: ReceiptSettings,
  outletProfile: OutletProfile,
  addons: t.Array(SharedAddon),
  discounts: t.Array(Discount),
  tables: t.Array(DiningTable),
  paymentSettings: PaymentSettings,
  members: t.Array(Member),
  memberSettings: MemberSettings,
})

export const syncRoutes = (auth: ReturnType<typeof authPlugin>, svc: SyncService, devices: DevicesService) =>
  new Elysia({ prefix: '/sync', tags: ['Sinkronisasi'] })
    .use(auth)
    .get('/pull', async ({ device, query }) => {
      const since = query.since ? new Date(query.since) : null
      const data = await svc.pull(device, since && !Number.isNaN(since.getTime()) ? since : null)
      await devices.touchSync(device.id)
      return ok(data)
    }, {
      device: true,
      query: t.Object({ since: t.Optional(t.String({ description: 'cursor dari pull sebelumnya; kosong = semua' })) }),
      response: { 200: Envelope(PullResponse) },
      detail: { summary: 'Tarik menu, karyawan (dengan hash PIN), dan pengaturan struk yang berubah' },
    })
    .post('/push', async ({ device, body }) => {
      const results: PushResultT[] = new Array(body.entries.length)
      const valid: { idx: number; entry: (typeof body.entries)[number] }[] = []
      body.entries.forEach((entry, idx) => {
        const err = payloadErrors(entry.type, entry.payload)
        if (err) results[idx] = { id: entry.id, status: 'rejected', reason: err }
        else valid.push({ idx, entry })
      })
      const applied = await svc.push(device, valid.map((v) => v.entry))
      valid.forEach((v, i) => (results[v.idx] = applied[i]!))
      await devices.touchSync(device.id)
      return ok({ results })
    }, {
      device: true,
      body: PushBody,
      response: { 200: Envelope(t.Object({ results: t.Array(PushResult) })) },
      detail: { summary: 'Kirim antrean outbox; idempoten per entries[].id' },
    })
