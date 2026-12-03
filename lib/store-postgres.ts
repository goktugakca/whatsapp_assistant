import { randomUUID } from "node:crypto";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import type {
  InstagramAccount,
  PhotoQuoteEval,
  NewStyleExample,
  StyleExample,
  Appointment,
  AppointmentFlag,
  Media,
  NewAppointment,
  NewPriceExample,
  PriceExample,
  PanelUser,
  Conversation,
  ConversationKey,
  NewCustomerHistory,
  Store,
  WaitlistEntry,
} from "./store";
import type { Business } from "./business";
import { appointmentFits, conversationLockKey, movedBusy, type BookingRules, type RescheduleChange } from "./store";

// Store'un ihtiyaç duyduğu en küçük veritabanı arayüzü. Üretimde node-postgres,
// testlerde gömülü PGlite ile karşılanır.
export interface Database {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  // Aynı anahtar için tüm sunucular arasında karşılıklı dışlama (advisory lock).
  withLock<T>(key: string, fn: () => Promise<T>): Promise<T>;
}

// Neon adresleri sslmode=require ile gelir; pg bunu zaten verify-full gibi uygular ama her
// bağlantıda uyarı basar. Aynı davranışı açıkça istemek uyarıyı susturur.
export function withExplicitSslMode(url: string): string {
  return url.replace(/([?&])sslmode=(prefer|require|verify-ca)(?=&|$)/, "$1sslmode=verify-full");
}

export function createPgDatabase(url: string): Database {
  const connectionString = withExplicitSslMode(url);
  // Sunucusuz ortamda her örnek kendi havuzunu açar; Neon'un havuzlanmış (-pooler)
  // adresini (DATABASE_URL) kullanın.
  // Sorgular için havuz; bağlantı 10 sn içinde alınamazsa hata (sonsuza kadar beklemek yerine).
  const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 10_000 });
  // Konuşma kilitleri ayrı havuzda: kilit, asistan turu boyunca (model çağrıları dahil) bir
  // bağlantıyı açık işlemde tutar. Aynı havuzdan olsaydı aynı anda 5 konuşma tüm bağlantıları
  // kilitte tutar, sorgular bağlantı bulamaz ve her şey asılı kalırdı.
  const lockPool = new Pool({ connectionString, max: 20, connectionTimeoutMillis: 10_000 });
  // Vercel Fluid compute'ta boşta kalan bağlantıların fonksiyon askıya alınmadan önce
  // düzgün kapanmasını sağlar; Vercel dışında etkisizdir.
  attachDatabasePool(pool);
  attachDatabasePool(lockPool);
  return {
    async query<T>(text: string, params?: unknown[]) {
      const result = await pool.query(text, params);
      return result.rows as T[];
    },
    async withLock<T>(key: string, fn: () => Promise<T>) {
      // İşlem (transaction) seviyesinde kilit: PgBouncer'ın transaction modunda da tek bir
      // sunucu bağlantısında kalır ve işlem bitince kendiliğinden bırakılır. fn çalışırken
      // bu bağlantı açık bir işlemde bekler; fn'in sorguları havuzdaki diğer bağlantıları kullanır.
      const client = await lockPool.connect();
      let ok = false;
      try {
        await client.query("begin");
        // Kilit en fazla 50 sn beklenir (önceki tur takılı kaldıysa sonsuza kadar beklemesin).
        await client.query("set local lock_timeout = '50s'");
        await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [key]);
        const result = await fn();
        ok = true;
        return result;
      } finally {
        await client.query(ok ? "commit" : "rollback").catch(() => {});
        client.release();
      }
    },
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Record<string, unknown>;

const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value));
const opt = (value: unknown) => (value === null || value === undefined ? undefined : String(value));

function toConversation(r: Row): Conversation {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    channel: r.channel as Conversation["channel"],
    contact: String(r.contact),
    contactName: opt(r.contact_name),
    status: r.status as Conversation["status"],
    handoffReason: opt(r.handoff_reason),
    lead: (r.lead as Conversation["lead"]) ?? undefined,
    history: r.history as Conversation["history"],
    transcript: r.transcript as Conversation["transcript"],
    marketingConsent: (opt(r.marketing_consent) as Conversation["marketingConsent"]) ?? undefined,
    marketingConsentAt: r.marketing_consent_at ? iso(r.marketing_consent_at) : undefined,
    followUpAt: r.follow_up_at ? iso(r.follow_up_at) : undefined,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

// Sütun adı sabit listeden gelir (kullanıcı girdisi değil).
const FLAG_COLUMN: Record<AppointmentFlag, string> = { review: "review_sent_at", late: "late_notice_at" };

function toAppointment(r: Row): Appointment {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    conversationId: opt(r.conversation_id),
    source: (r.source as Appointment["source"]) ?? "assistant",
    channel: (opt(r.channel) as Appointment["channel"]) ?? undefined,
    customerName: String(r.customer_name),
    contact: String(r.contact),
    serviceId: String(r.service_id),
    staffId: opt(r.staff_id),
    start: iso(r.start_at),
    end: iso(r.end_at),
    createdAt: iso(r.created_at),
    cancelledAt: r.cancelled_at ? iso(r.cancelled_at) : undefined,
    reminderSentAt: r.reminder_sent_at ? iso(r.reminder_sent_at) : undefined,
    reviewSentAt: r.review_sent_at ? iso(r.review_sent_at) : undefined,
    lateNoticeAt: r.late_notice_at ? iso(r.late_notice_at) : undefined,
    quotedPrice: opt(r.quoted_price),
    busy: (r.busy as Appointment["busy"]) ?? undefined,
    profile: r.profile === null || r.profile === undefined ? undefined : Number(r.profile),
    extraServiceIds: (r.extra_service_ids as string[] | null) ?? undefined,
    note: opt(r.note),
    externalRef: opt(r.external_ref),
    paidAmount: r.paid_amount === null || r.paid_amount === undefined ? undefined : Number(r.paid_amount),
  };
}

function toPanelUser(r: Row): PanelUser {
  return {
    id: String(r.id),
    username: String(r.username),
    passwordHash: String(r.password_hash),
    businessId: String(r.business_id),
    createdAt: iso(r.created_at),
    passwordChangedAt: r.password_changed_at ? iso(r.password_changed_at) : undefined,
  };
}

function toWaitlistEntry(r: Row): WaitlistEntry {
  return {
    id: String(r.id),
    businessName: String(r.business_name),
    businessType: opt(r.business_type),
    contactName: String(r.contact_name),
    phone: String(r.phone),
    city: opt(r.city),
    createdAt: iso(r.created_at),
  };
}

export class PostgresStore implements Store {
  constructor(private db: Database) {}

  // Bağlantıyı ve şemanın kurulu olduğunu doğrular (/api/health).
  async ping() {
    await this.db.query("select 1 from conversations limit 1");
  }

  async findOrCreateConversation(input: ConversationKey & { contactName?: string }) {
    const [row] = await this.db.query<Row>(
      `insert into conversations (id, business_id, channel, contact, contact_name)
       values ($1, $2, $3, $4, $5)
       on conflict (business_id, channel, contact)
       do update set contact_name = coalesce(conversations.contact_name, excluded.contact_name)
       returning *`,
      [randomUUID(), input.businessId, input.channel, input.contact, input.contactName ?? null],
    );
    return toConversation(row);
  }

  async addCustomerHistory(businessId: string, items: NewCustomerHistory[]) {
    let added = 0;
    for (const item of items) {
      const rows = await this.db.query(
        `insert into customer_history (id, business_id, contact, customer_name, visit_date, visit_time, service, status, external_ref)
         values ($1, $2, $3, $4, $5::date, $6, $7, $8, $9)
         on conflict (business_id, external_ref) do nothing returning id`,
        [randomUUID(), businessId, item.contact, item.customerName ?? null, item.date, item.time ?? null, item.service ?? null, item.status ?? null, item.externalRef],
      );
      added += rows.length;
    }
    return { added, duplicates: items.length - added };
  }

  async listCustomerHistory(businessId: string, contact: string) {
    const rows = await this.db.query<Row>(
      `select *, to_char(visit_date, 'YYYY-MM-DD') as visit_day from customer_history
       where business_id = $1 and contact = $2 order by visit_date desc, visit_time desc nulls last limit 50`,
      [businessId, contact],
    );
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      contact: String(r.contact),
      customerName: opt(r.customer_name),
      date: String(r.visit_day),
      time: opt(r.visit_time),
      service: opt(r.service),
      status: opt(r.status),
      externalRef: String(r.external_ref),
    }));
  }

  async findConversation(key: ConversationKey) {
    const [row] = await this.db.query<Row>(
      "select * from conversations where business_id = $1 and channel = $2 and contact = $3",
      [key.businessId, key.channel, key.contact],
    );
    return row ? toConversation(row) : undefined;
  }

  async getConversation(id: string) {
    const [row] = await this.db.query<Row>("select * from conversations where id = $1", [id]);
    return row ? toConversation(row) : undefined;
  }

  async saveConversation(c: Conversation) {
    c.updatedAt = new Date().toISOString();
    await this.db.query(
      `update conversations set
         contact_name = $2, status = $3, handoff_reason = $4, lead = $5,
         history = $6, transcript = $7, updated_at = $8,
         marketing_consent = $9, marketing_consent_at = $10, follow_up_at = $11
       where id = $1`,
      [
        c.id,
        c.contactName ?? null,
        c.status,
        c.handoffReason ?? null,
        c.lead ? JSON.stringify(c.lead) : null,
        JSON.stringify(c.history),
        JSON.stringify(c.transcript),
        c.updatedAt,
        c.marketingConsent ?? null,
        c.marketingConsentAt ?? null,
        c.followUpAt ?? null,
      ],
    );
  }

  async listConversations(businessId: string, opts?: { since?: string; limit?: number }) {
    // history (araç çağrıları, görsel işaretleri) listede gerekmez ve en büyük sütundur.
    const rows = await this.db.query<Row>(
      `select id, business_id, channel, contact, contact_name, status, handoff_reason, lead,
              '[]'::jsonb as history, transcript, created_at, updated_at,
              marketing_consent, marketing_consent_at, follow_up_at
       from conversations where business_id = $1 and ($2::timestamptz is null or updated_at >= $2)
       order by updated_at desc limit $3`,
      [businessId, opts?.since ?? null, opts?.limit ?? 200],
    );
    return rows.map(toConversation);
  }

  async listAppointments(businessId: string, range?: { from: string; to: string }) {
    const rows = await this.db.query<Row>(
      `select * from appointments where business_id = $1 and cancelled_at is null
         and ($2::timestamptz is null or (end_at > $2 and start_at < $3))
       order by start_at`,
      [businessId, range?.from ?? null, range?.to ?? null],
    );
    return rows.map(toAppointment);
  }

  async listAppointmentsCreatedBetween(businessId: string, from: string, to: string) {
    const rows = await this.db.query<Row>(
      "select * from appointments where business_id = $1 and created_at >= $2 and created_at < $3 order by created_at",
      [businessId, from, to],
    );
    return rows.map(toAppointment);
  }

  async getAppointment(id: string) {
    if (!UUID_RE.test(id)) return undefined;
    const [row] = await this.db.query<Row>("select * from appointments where id = $1", [id]);
    return row ? toAppointment(row) : undefined;
  }

  async cancelAppointment(businessId: string, id: string) {
    if (!UUID_RE.test(id)) return false;
    const rows = await this.db.query(
      `update appointments set cancelled_at = now()
       where id = $1 and business_id = $2 and cancelled_at is null returning id`,
      [id, businessId],
    );
    return rows.length === 1;
  }

  async setAppointmentPaid(businessId: string, id: string, amount: number | undefined) {
    if (!UUID_RE.test(id)) return false;
    const rows = await this.db.query(
      "update appointments set paid_amount = $3 where id = $1 and business_id = $2 returning id",
      [id, businessId, amount ?? null],
    );
    return rows.length === 1;
  }

  async listAppointmentsForReminder(from: string, to: string) {
    const rows = await this.db.query<Row>(
      `select * from appointments
       where cancelled_at is null and reminder_sent_at is null and start_at >= $1 and start_at < $2
       order by start_at`,
      [from, to],
    );
    return rows.map(toAppointment);
  }

  async claimReminder(id: string) {
    const rows = await this.db.query(
      `update appointments set reminder_sent_at = now()
       where id = $1 and reminder_sent_at is null and cancelled_at is null returning id`,
      [id],
    );
    return rows.length === 1;
  }

  async releaseReminder(id: string) {
    await this.db.query("update appointments set reminder_sent_at = null where id = $1", [id]);
  }

  async listAppointmentsForReview(from: string, to: string) {
    const rows = await this.db.query<Row>(
      `select * from appointments
       where cancelled_at is null and review_sent_at is null and start_at >= $1 and start_at < $2
       order by start_at`,
      [from, to],
    );
    return rows.map(toAppointment);
  }

  async claimAppointmentFlag(id: string, flag: AppointmentFlag) {
    if (!UUID_RE.test(id)) return false;
    const column = FLAG_COLUMN[flag];
    const rows = await this.db.query(
      `update appointments set ${column} = now()
       where id = $1 and ${column} is null and cancelled_at is null returning id`,
      [id],
    );
    return rows.length === 1;
  }

  async releaseAppointmentFlag(id: string, flag: AppointmentFlag) {
    if (!UUID_RE.test(id)) return;
    await this.db.query(`update appointments set ${FLAG_COLUMN[flag]} = null where id = $1`, [id]);
  }

  // Aralığa değen, iptal edilmemiş randevular (çakışma ve kapasite denetimi için).
  private async overlapping(businessId: string, start: string, end: string, exceptId?: string) {
    const rows = await this.db.query<Row>(
      `select * from appointments
       where business_id = $1 and cancelled_at is null and start_at < $3::timestamptz and end_at > $2::timestamptz
         and ($4::uuid is null or id <> $4::uuid)`,
      [businessId, start, end, exceptId ?? null],
    );
    return rows.map(toAppointment);
  }

  async addAppointmentIfFree(input: NewAppointment, rules?: BookingRules) {
    // Aynı işletmenin eklemeleri sırayla: denetim ile kayıt arasında başka randevu giremez.
    return this.db.withLock(`booking:${input.businessId}`, async () => {
      const existing = await this.overlapping(input.businessId, input.start, input.end);
      if (!appointmentFits(existing, input, rules)) return null;
      const [row] = await this.db.query<Row>(
        `insert into appointments
           (id, business_id, conversation_id, customer_name, contact, service_id, staff_id, start_at, end_at,
            source, channel, quoted_price, busy, profile, extra_service_ids, note, external_ref)
         values ($1, $2, $3::uuid, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10, $11, $12, $13::jsonb, $14, $15, $16, $17)
         returning *`,
        [
          randomUUID(),
          input.businessId,
          input.conversationId ?? null,
          input.customerName,
          input.contact,
          input.serviceId,
          input.staffId ?? null,
          input.start,
          input.end,
          input.source,
          input.channel ?? null,
          input.quotedPrice ?? null,
          input.busy ? JSON.stringify(input.busy) : null,
          input.profile ?? null,
          input.extraServiceIds ?? null,
          input.note ?? null,
          input.externalRef ?? null,
        ],
      );
      return toAppointment(row);
    });
  }

  async rescheduleAppointment(businessId: string, id: string, change: RescheduleChange, rules?: BookingRules) {
    if (!UUID_RE.test(id)) return undefined;
    return this.db.withLock(`booking:${businessId}`, async () => {
      const [current] = await this.db.query<Row>(
        "select * from appointments where id = $1 and business_id = $2 and cancelled_at is null",
        [id, businessId],
      );
      if (!current) return undefined;
      const busy = movedBusy(toAppointment(current), change);
      const existing = await this.overlapping(businessId, change.start, change.end, id);
      if (!appointmentFits(existing, { ...change, busy }, rules)) return null;
      const [row] = await this.db.query<Row>(
        `update appointments set start_at = $3::timestamptz, end_at = $4::timestamptz, staff_id = $5, busy = $6::jsonb,
           profile = coalesce($7, profile), extra_service_ids = coalesce($8, extra_service_ids)
         where id = $1 and business_id = $2 and cancelled_at is null returning *`,
        [id, businessId, change.start, change.end, change.staffId ?? null, busy ? JSON.stringify(busy) : null, change.profile ?? null, change.extraServiceIds ?? null],
      );
      return row ? toAppointment(row) : undefined;
    });
  }

  async forgetMessagesBefore(iso: string) {
    await this.db.query("delete from processed_messages where created_at < $1", [iso]);
  }

  async forgetMessage(messageId: string) {
    await this.db.query("delete from processed_messages where id = $1", [messageId]);
  }

  async markMessageSeen(messageId: string) {
    const rows = await this.db.query(
      "insert into processed_messages (id) values ($1) on conflict do nothing returning id",
      [messageId],
    );
    return rows.length === 1;
  }

  async addWaitlistEntry(input: Omit<WaitlistEntry, "id" | "createdAt">) {
    const [row] = await this.db.query<Row>(
      `insert into waitlist (id, business_name, business_type, contact_name, phone, city)
       values ($1, $2, $3, $4, $5, $6) returning *`,
      [randomUUID(), input.businessName, input.businessType ?? null, input.contactName, input.phone, input.city ?? null],
    );
    return toWaitlistEntry(row);
  }

  async listWaitlist() {
    const rows = await this.db.query<Row>("select * from waitlist order by created_at desc limit 200");
    return rows.map(toWaitlistEntry);
  }

  withConversationLock<T>(key: ConversationKey, fn: () => Promise<T>): Promise<T> {
    return this.db.withLock(`conversation:${conversationLockKey(key)}`, fn);
  }

  async createPanelUser(input: Omit<PanelUser, "id" | "createdAt">) {
    const rows = await this.db.query<Row>(
      `insert into panel_users (id, username, password_hash, business_id) values ($1, $2, $3, $4)
       on conflict (username) do nothing returning *`,
      [randomUUID(), input.username, input.passwordHash, input.businessId],
    );
    return rows[0] ? toPanelUser(rows[0]) : null;
  }

  async findPanelUserByUsername(username: string) {
    const [row] = await this.db.query<Row>("select * from panel_users where username = $1", [username]);
    return row ? toPanelUser(row) : undefined;
  }

  async getPanelUser(id: string) {
    if (!UUID_RE.test(id)) return undefined;
    const [row] = await this.db.query<Row>("select * from panel_users where id = $1", [id]);
    return row ? toPanelUser(row) : undefined;
  }

  async listPanelUsers() {
    const rows = await this.db.query<Row>("select * from panel_users order by username");
    return rows.map(toPanelUser);
  }

  async deletePanelUser(id: string) {
    if (!UUID_RE.test(id)) return;
    await this.db.query("delete from panel_users where id = $1", [id]);
  }

  async setPanelUserPassword(id: string, passwordHash: string) {
    if (!UUID_RE.test(id)) return;
    await this.db.query("update panel_users set password_hash = $2, password_changed_at = now() where id = $1", [id, passwordHash]);
  }

  async saveMedia(input: Omit<Media, "id" | "createdAt">) {
    const [row] = await this.db.query<Row>(
      `insert into media (id, business_id, conversation_id, mime_type, data)
       values ($1, $2, $3, $4, $5) returning id, created_at`,
      [randomUUID(), input.businessId, input.conversationId ?? null, input.mimeType, input.data],
    );
    return { ...input, id: String(row.id), createdAt: iso(row.created_at) };
  }

  async getMedia(id: string) {
    if (!UUID_RE.test(id)) return undefined;
    const [r] = await this.db.query<Row>("select * from media where id = $1", [id]);
    if (!r) return undefined;
    return {
      id: String(r.id),
      businessId: String(r.business_id),
      conversationId: opt(r.conversation_id),
      mimeType: String(r.mime_type),
      data: Buffer.from(r.data as Uint8Array),
      createdAt: iso(r.created_at),
    };
  }

  async getBusinessSettings(businessId: string) {
    const [row] = await this.db.query<{ config: Business }>(
      "select config from business_settings where business_id = $1",
      [businessId],
    );
    return row?.config;
  }

  async saveBusinessSettings(business: Business) {
    await this.db.query(
      `insert into business_settings (business_id, config, updated_at) values ($1, $2, now())
       on conflict (business_id) do update set config = excluded.config, updated_at = now()`,
      [business.id, JSON.stringify(business)],
    );
  }

  async addPriceExample(input: NewPriceExample) {
    const [row] = await this.db.query<Row>(
      `insert into price_examples
         (id, business_id, media_ids, image_hash, customer_text, staff_reply, price_text, price_min, price_max, said_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (business_id, image_hash) do nothing
       returning *`,
      [
        randomUUID(),
        input.businessId,
        JSON.stringify(input.mediaIds),
        input.imageHash,
        input.customerText,
        input.staffReply,
        input.priceText ?? null,
        input.priceMin ?? null,
        input.priceMax ?? null,
        input.saidAt,
      ],
    );
    return row ? toPriceExample(row) : null;
  }

  async hasPriceExample(businessId: string, imageHash: string) {
    const rows = await this.db.query("select 1 from price_examples where business_id = $1 and image_hash = $2", [businessId, imageHash]);
    return rows.length > 0;
  }

  async listPriceExamples(businessId: string) {
    const rows = await this.db.query<Row>("select * from price_examples where business_id = $1 order by said_at desc", [businessId]);
    return rows.map(toPriceExample);
  }

  async updatePriceExample(businessId: string, id: string, patch: Partial<Pick<PriceExample, "included" | "priceText" | "priceMin" | "priceMax" | "staffReply" | "customerText">>) {
    if (!UUID_RE.test(id)) return false;
    const rows = await this.db.query(
      `update price_examples set
         included = coalesce($3, included),
         price_text = case when $4::boolean then $5 else price_text end,
         price_min = case when $4::boolean then $6::int else price_min end,
         price_max = case when $4::boolean then $7::int else price_max end,
         staff_reply = coalesce($8, staff_reply),
         customer_text = coalesce($9, customer_text)
       where business_id = $1 and id = $2 returning id`,
      [businessId, id, patch.included ?? null, "priceText" in patch, patch.priceText ?? null, patch.priceMin ?? null, patch.priceMax ?? null, patch.staffReply ?? null, patch.customerText ?? null],
    );
    return rows.length > 0;
  }

  async deletePriceExample(businessId: string, id: string) {
    if (!UUID_RE.test(id)) return;
    const [row] = await this.db.query<Row>(
      "delete from price_examples where business_id = $1 and id = $2 returning media_ids",
      [businessId, id],
    );
    const mediaIds = ((row?.media_ids as string[]) ?? []).filter((m) => UUID_RE.test(m));
    if (mediaIds.length > 0) {
      await this.db.query("delete from media where business_id = $1 and id = any($2::uuid[])", [businessId, mediaIds]);
    }
  }

  async saveInstagramAccount(account: InstagramAccount) {
    // Hesap başka işletmedeyse önce oradan çıkar; sonra bu işletmenin kaydını yaz.
    await this.db.query("delete from instagram_accounts where account_id = $1 and business_id <> $2", [
      account.accountId,
      account.businessId,
    ]);
    await this.db.query(
      `insert into instagram_accounts (business_id, account_id, username, sealed_token, token_expires_at, connected_at)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (business_id) do update set account_id = excluded.account_id, username = excluded.username,
         sealed_token = excluded.sealed_token, token_expires_at = excluded.token_expires_at,
         connected_at = excluded.connected_at`,
      [account.businessId, account.accountId, account.username ?? null, account.sealedToken, account.tokenExpiresAt, account.connectedAt],
    );
  }

  async getInstagramAccount(businessId: string) {
    const [row] = await this.db.query<Row>("select * from instagram_accounts where business_id = $1", [businessId]);
    return row ? toInstagramAccount(row) : undefined;
  }

  async findInstagramAccount(accountId: string) {
    const [row] = await this.db.query<Row>("select * from instagram_accounts where account_id = $1", [accountId]);
    return row ? toInstagramAccount(row) : undefined;
  }

  async listInstagramAccounts() {
    return (await this.db.query<Row>("select * from instagram_accounts order by business_id")).map(toInstagramAccount);
  }

  async deleteInstagramAccount(businessId: string) {
    await this.db.query("delete from instagram_accounts where business_id = $1", [businessId]);
  }

  async addStyleExamples(businessId: string, items: NewStyleExample[]) {
    if (items.length === 0) return { added: 0, duplicates: 0 };
    const rows = await this.db.query<Row>(
      `insert into style_examples (id, business_id, customer_text, staff_reply, hash)
       select * from unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[])
       on conflict (business_id, hash) do nothing returning id`,
      [
        items.map(() => randomUUID()),
        items.map(() => businessId),
        items.map((i) => i.customerText),
        items.map((i) => i.staffReply),
        items.map((i) => i.hash),
      ],
    );
    return { added: rows.length, duplicates: items.length - rows.length };
  }

  async listStyleExamples(businessId: string) {
    const rows = await this.db.query<Row>(
      "select * from style_examples where business_id = $1 order by created_at desc limit 2000",
      [businessId],
    );
    return rows.map(toStyleExample);
  }

  async setStyleExampleIncluded(businessId: string, id: string, included: boolean) {
    if (!UUID_RE.test(id)) return;
    await this.db.query("update style_examples set included = $3 where business_id = $1 and id = $2", [businessId, id, included]);
  }

  async updateStyleExampleText(businessId: string, id: string, staffReply: string) {
    if (!UUID_RE.test(id)) return;
    await this.db.query("update style_examples set staff_reply = $3 where business_id = $1 and id = $2", [businessId, id, staffReply]);
  }

  async deleteStyleExample(businessId: string, id: string) {
    if (!UUID_RE.test(id)) return;
    await this.db.query("delete from style_examples where business_id = $1 and id = $2", [businessId, id]);
  }

  async savePhotoQuoteEval(businessId: string, result: unknown) {
    const [row] = await this.db.query<Row>(
      "insert into photo_quote_evals (id, business_id, result) values ($1, $2, $3) returning *",
      [randomUUID(), businessId, JSON.stringify(result)],
    );
    return toEval(row);
  }

  async latestPhotoQuoteEval(businessId: string) {
    const [row] = await this.db.query<Row>(
      "select * from photo_quote_evals where business_id = $1 order by created_at desc limit 1",
      [businessId],
    );
    return row ? toEval(row) : undefined;
  }
}

function toStyleExample(r: Row): StyleExample {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    customerText: String(r.customer_text),
    staffReply: String(r.staff_reply),
    hash: String(r.hash),
    included: Boolean(r.included),
    createdAt: iso(r.created_at),
  };
}

function toEval(r: Row): PhotoQuoteEval {
  return { id: String(r.id), businessId: String(r.business_id), result: r.result, createdAt: iso(r.created_at) };
}

function toInstagramAccount(r: Row): InstagramAccount {
  return {
    businessId: String(r.business_id),
    accountId: String(r.account_id),
    username: opt(r.username),
    sealedToken: String(r.sealed_token),
    tokenExpiresAt: iso(r.token_expires_at),
    connectedAt: iso(r.connected_at),
  };
}

function toPriceExample(r: Row): PriceExample {
  const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    mediaIds: r.media_ids as string[],
    imageHash: String(r.image_hash),
    customerText: String(r.customer_text),
    staffReply: String(r.staff_reply),
    priceText: opt(r.price_text),
    priceMin: num(r.price_min),
    priceMax: num(r.price_max),
    included: Boolean(r.included),
    saidAt: iso(r.said_at),
    createdAt: iso(r.created_at),
  };
}
