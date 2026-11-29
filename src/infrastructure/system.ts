import type { Clock, IdGenerator } from '../shared/application/ports'

export class UuidV7Generator implements IdGenerator {
  next() {
    return Bun.randomUUIDv7()
  }
}

export class SystemClock implements Clock {
  now() {
    return new Date()
  }
}
