// Schema completo da Catraca (docs/arquitetura.md, seção 3). Nenhuma migration nova depois da F01
// sem ok do orquestrador.
import { sql } from 'drizzle-orm';
import {
  bigserial, boolean, check, index, integer, pgTable, text, timestamp,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: text('role', { enum: ['participant', 'organizer'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('users_role_check', sql`${t.role} in ('participant', 'organizer')`),
    check('users_email_lower_check', sql`${t.email} = lower(${t.email})`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);

export const partnerKeys = pgTable('partner_keys', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  createdAt: createdAt(),
});

export const EVENT_STATUSES = ['draft', 'published', 'cancelled'] as const;

export const events = pgTable(
  'events',
  {
    id: text('id').primaryKey(),
    organizerId: text('organizer_id').notNull().references(() => users.id),
    name: text('name').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    venue: text('venue').notNull(),
    capacity: integer('capacity').notNull(),
    priceCents: integer('price_cents').notNull(),
    status: text('status', { enum: EVENT_STATUSES }).notNull().default('draft'),
    occupied: integer('occupied').notNull().default(0),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('events_capacity_check', sql`${t.capacity} >= 1`),
    check('events_price_cents_check', sql`${t.priceCents} > 0`),
    check('events_status_check', sql`${t.status} in ('draft', 'published', 'cancelled')`),
    check('events_occupied_check', sql`${t.occupied} >= 0 and ${t.occupied} <= ${t.capacity}`),
    index('events_organizer_id_idx').on(t.organizerId),
    index('events_status_idx').on(t.status),
  ],
);

export const TICKET_STATUSES = ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'] as const;

export const tickets = pgTable(
  'tickets',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id').notNull().references(() => events.id),
    code: text('code').notNull().unique(),
    status: text('status', { enum: TICKET_STATUSES }).notNull(),
    channel: text('channel', { enum: ['web', 'partner'] }).notNull(),
    userId: text('user_id').references(() => users.id),
    buyerEmail: text('buyer_email'),
    // preço vigente no momento da compra (R03, R12)
    priceCents: integer('price_cents').notNull(),
    checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('tickets_status_check', sql`${t.status} in ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')`),
    check('tickets_channel_check', sql`${t.channel} in ('web', 'partner')`),
    index('tickets_event_id_status_idx').on(t.eventId, t.status),
    index('tickets_user_id_idx').on(t.userId),
  ],
);

export const gatewayRequests = pgTable(
  'gateway_requests',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ticketId: text('ticket_id').notNull().unique().references(() => tickets.id),
    outcome: text('outcome', { enum: ['approved', 'declined'] }).notNull(),
    respondAt: timestamp('respond_at', { withTimezone: true }).notNull(),
    status: text('status', { enum: ['scheduled', 'delivered'] }).notNull().default('scheduled'),
    // false = resposta tardia ignorada
    applied: boolean('applied'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check('gateway_requests_outcome_check', sql`${t.outcome} in ('approved', 'declined')`),
    check('gateway_requests_status_check', sql`${t.status} in ('scheduled', 'delivered')`),
    index('gateway_requests_status_respond_at_idx').on(t.status, t.respondAt),
  ],
);
