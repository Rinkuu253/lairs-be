import type { AppConfig } from './config/env'
import type { Database } from './infrastructure/db/client'
import { BunPasswordHasher } from './infrastructure/security/password-hasher'
import { Pbkdf2PinHasher } from './infrastructure/security/pin-hasher'
import { JoseAccessTokenService, Sha256OpaqueTokenService } from './infrastructure/security/tokens'
import { LocalFileStorage } from './infrastructure/storage/local-file-storage'
import { SystemClock, UuidV7Generator } from './infrastructure/system'
import { AuthService } from './modules/auth/application/auth.service'
import { DrizzleAuthRepository } from './modules/auth/infrastructure/drizzle-auth.repository'
import { DashboardService } from './modules/dashboard/application/dashboard.service'
import { SqlDashboardQueries } from './modules/dashboard/infrastructure/sql-dashboard.queries'
import { DevicesService } from './modules/devices/application/devices.service'
import { DrizzleDeviceRepository } from './modules/devices/infrastructure/drizzle-device.repository'
import { EmployeeSessionsService } from './modules/employee-sessions/application/employee-sessions.service'
import { DrizzleEmployeeSessionRepository } from './modules/employee-sessions/infrastructure/drizzle-employee-session.repository'
import { EmployeesService } from './modules/employees/application/employees.service'
import { DrizzleEmployeeRepository } from './modules/employees/infrastructure/drizzle-employee.repository'
import { MenuService } from './modules/menu/application/menu.service'
import { DiscountsService } from './modules/discounts/application/discounts.service'
import { DrizzleDiscountRepository } from './modules/discounts/infrastructure/drizzle-discount.repository'
import {
  DrizzleAddonGroupRepository,
  DrizzleAddonRepository,
  DrizzleCategoryRepository,
  DrizzleMenuItemRepository,
} from './modules/menu/infrastructure/drizzle-menu.repository'
import { MembersService } from './modules/members/application/members.service'
import { DrizzleMemberRepository, DrizzleMemberSettingsRepository } from './modules/members/infrastructure/drizzle-member.repository'
import { OrdersService } from './modules/orders/application/orders.service'
import { DrizzleOrderQueryRepository } from './modules/orders/infrastructure/drizzle-order-query.repository'
import { SettingsService } from './modules/settings/application/settings.service'
import { DrizzleReceiptSettingsRepository } from './modules/settings/infrastructure/drizzle-receipt-settings.repository'
import { DrizzleOutletProfileRepository } from './modules/settings/infrastructure/drizzle-outlet-profile.repository'
import { DrizzlePaymentSettingsRepository } from './modules/settings/infrastructure/drizzle-payment-settings.repository'
import { TablesService } from './modules/tables/application/tables.service'
import { DrizzleTableRepository } from './modules/tables/infrastructure/drizzle-table.repository'
import { SyncService } from './modules/sync/application/sync.service'
import { DrizzleSyncRepository } from './modules/sync/infrastructure/drizzle-sync.repository'
import type { Clock } from './shared/application/ports'
import type { BusinessDayContext } from './shared/domain/business-day'
import { AttendanceService } from './modules/attendance/application/attendance.service'
import { DrizzleAttendanceRepository } from './modules/attendance/infrastructure/drizzle-attendance.repository'
import { CashService } from './modules/cash/application/cash.service'
import { DrizzleCashRepository } from './modules/cash/infrastructure/drizzle-cash.repository'
import { BillsService } from './modules/bills/application/bills.service'
import { DrizzleBillRepository } from './modules/bills/infrastructure/drizzle-bill.repository'
import { SavedOrdersService } from './modules/saved-orders/application/saved-orders.service'
import { DrizzleSavedOrderRepository } from './modules/saved-orders/infrastructure/drizzle-saved-order.repository'
import { OnboardingService } from './modules/onboarding/application/onboarding.service'
import { DrizzleOnboardingRepository } from './modules/onboarding/infrastructure/drizzle-onboarding.repository'
import { InvitationsService } from './modules/invitations/application/invitations.service'
import { DrizzleInvitationRepository } from './modules/invitations/infrastructure/drizzle-invitation.repository'
import { NoopMailer, ResendMailer } from './infrastructure/mail/mailer'
import { ReportsService } from './modules/reports/application/reports.service'
import { SqlReportQueries } from './modules/reports/infrastructure/sql-report.queries'
import { TaxesService } from './modules/taxes/application/taxes.service'
import { DrizzleTaxRuleRepository } from './modules/taxes/infrastructure/drizzle-tax-rule.repository'

/** Composition root: satu-satunya tempat yang merangkai implementasi konkret. */
export const buildContainer = (config: AppConfig, db: Database, overrides: { clock?: Clock } = {}) => {
  const ids = new UuidV7Generator()
  const clock = overrides.clock ?? new SystemClock()
  const opaque = new Sha256OpaqueTokenService()
  const accessTokens = new JoseAccessTokenService(config.jwtSecret, config.accessTokenTtlSeconds)

  const authRepo = new DrizzleAuthRepository(db)
  const deviceRepo = new DrizzleDeviceRepository(db)
  const employeeRepo = new DrizzleEmployeeRepository(db)
  const categoryRepo = new DrizzleCategoryRepository(db)
  const menuItemRepo = new DrizzleMenuItemRepository(db)
  const receiptRepo = new DrizzleReceiptSettingsRepository(db)
  const syncRepo = new DrizzleSyncRepository(db)
  const tableRepo = new DrizzleTableRepository(db)
  const paymentRepo = new DrizzlePaymentSettingsRepository(db)
  const addonRepo = new DrizzleAddonRepository(db)
  const addonGroupRepo = new DrizzleAddonGroupRepository(db)
  const discountRepo = new DrizzleDiscountRepository(db)
  const profileRepo = new DrizzleOutletProfileRepository(db)
  const memberRepo = new DrizzleMemberRepository(db)
  const members = new MembersService(memberRepo, new DrizzleMemberSettingsRepository(db), ids, clock)
  const businessDay = async (tenantId: string): Promise<BusinessDayContext> => {
    const t = await authRepo.findTenantById(tenantId)
    return { timezone: t?.timezone ?? 'Asia/Jakarta', cutoffMinutes: t?.businessDayCutoffMinutes ?? 240 }
  }
  const taxes = new TaxesService(new DrizzleTaxRuleRepository(db), ids, clock, businessDay)
  const attendance = new AttendanceService(new DrizzleAttendanceRepository(db), employeeRepo, businessDay)
  const cash = new CashService(new DrizzleCashRepository(db), businessDay)
  const bills = new BillsService(new DrizzleBillRepository(db), clock)
  const savedOrders = new SavedOrdersService(new DrizzleSavedOrderRepository(db), clock)

  const auth = new AuthService(
    authRepo,
    new BunPasswordHasher(),
    accessTokens,
    opaque,
    ids,
    clock,
    config.refreshTokenTtlDays,
    { allowRegister: config.allowRegister, platformAdminEmails: config.platformAdminEmails },
  )
  const mailer = config.resendApiKey ? new ResendMailer(config.resendApiKey, config.mailFrom) : new NoopMailer()

  return {
    config,
    accessTokens,
    auth,
    invitations: new InvitationsService(new DrizzleInvitationRepository(db), authRepo, auth, opaque, mailer, ids, clock, {
      appUrl: config.appUrl,
      ttlDays: config.invitationTtlDays,
    }),
    devices: new DevicesService(deviceRepo, opaque, ids, clock),
    employees: new EmployeesService(employeeRepo, new Pbkdf2PinHasher(), ids, clock),
    employeeSessions: new EmployeeSessionsService(new DrizzleEmployeeSessionRepository(db), employeeRepo, ids, clock),
    onboarding: new OnboardingService(new DrizzleOnboardingRepository(db), employeeRepo, new Pbkdf2PinHasher(), ids, clock),
    menu: new MenuService(categoryRepo, menuItemRepo, ids, clock, addonRepo, addonGroupRepo),
    discounts: new DiscountsService(discountRepo, ids, clock),
    members,
    settings: new SettingsService(
      receiptRepo,
      new LocalFileStorage(config.uploadDir, config.publicBaseUrl),
      ids,
      clock,
      paymentRepo,
      profileRepo,
      async (tenantId) => (await authRepo.findTenantById(tenantId))?.name ?? '',
    ),
    tables: new TablesService(tableRepo, ids, clock),
    sync: new SyncService(syncRepo, authRepo, employeeRepo, categoryRepo, menuItemRepo, receiptRepo, clock, tableRepo, paymentRepo, {
      addons: addonRepo,
      addonGroups: addonGroupRepo,
      discounts: discountRepo,
      profiles: profileRepo,
      members: memberRepo,
      memberService: members,
    }, { taxes, attendance, cash, savedOrders, bills }),
    taxes,
    attendance,
    cash,
    savedOrders,
    bills,
    orders: new OrdersService(new DrizzleOrderQueryRepository(db), authRepo, syncRepo, employeeRepo, ids, clock),
    reports: new ReportsService(new SqlReportQueries(db), businessDay),
    dashboard: new DashboardService(new SqlDashboardQueries(db), authRepo, clock),
  }
}

export type Container = ReturnType<typeof buildContainer>
