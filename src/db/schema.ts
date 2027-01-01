import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  bigint,
  integer,
  date,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const userRoleEnum = pgEnum("user_role", [
  "DIRECTOR",
  "MANAGER",
  "ASSISTANT",
]);

export const expenseStatusEnum = pgEnum("expense_status", [
  "PENDING",
  "APPROVED",
  "SENT_BACK",
  "REJECTED",
  "DELETED",
]);

export const aiStatusEnum = pgEnum("ai_status", [
  "SUCCESS",
  "FAILED",
  "SKIPPED",
]);

export const auditActionEnum = pgEnum("audit_action", [
  "SUBMITTED",
  "RESUBMITTED",
  "EDITED",
  "APPROVED",
  "SENT_BACK",
  "REJECTED",
  "DELETED",
]);

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type ExpenseStatus = (typeof expenseStatusEnum.enumValues)[number];
export type AiStatus = (typeof aiStatusEnum.enumValues)[number];
export type AuditAction = (typeof auditActionEnum.enumValues)[number];

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    role: userRoleEnum("role").notNull(),
    passwordHash: text("password_hash"),
    setupTokenHash: text("setup_token_hash"),
    setupTokenExpiresAt: timestamp("setup_token_expires_at", {
      withTimezone: true,
    }),
    googleId: text("google_id"),
    avatar: text("avatar"),
    sessionVersion: integer("session_version").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("users_email_idx").on(table.email),
    index("users_role_active_idx").on(table.role, table.isActive),
    index("users_setup_token_hash_idx").on(table.setupTokenHash),
    uniqueIndex("users_single_active_manager_idx")
      .on(table.role)
      .where(sql`${table.role} = 'MANAGER' AND ${table.isActive} = true`),
  ]
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    normalizedKey: text("normalized_key").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("categories_normalized_key_idx").on(table.normalizedKey),
  ]
);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    submittedById: uuid("submitted_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reviewedById: uuid("reviewed_by_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    deletedById: uuid("deleted_by_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    status: expenseStatusEnum("status").notNull().default("PENDING"),
    hasBill: boolean("has_bill").notNull().default(true),
    noBillReason: text("no_bill_reason"),

    // Final / current fields
    billDate: date("bill_date"),
    vendorName: text("vendor_name"),
    amountPaise: bigint("amount_paise", { mode: "number" }),
    category: text("category").notNull(),
    notes: text("notes").notNull().default(""),

    // Raw AI-extracted fields
    aiStatus: aiStatusEnum("ai_status").notNull().default("SKIPPED"),
    aiBillDate: date("ai_bill_date"),
    aiVendorName: text("ai_vendor_name"),
    aiAmountPaise: bigint("ai_amount_paise", { mode: "number" }),
    aiSuggestedCategories: jsonb("ai_suggested_categories")
      .$type<string[]>()
      .default([]),
    aiError: text("ai_error"),

    // Private R2 file metadata
    fileKey: text("file_key"),
    fileName: text("file_name"),
    fileMimeType: text("file_mime_type"),
    fileSizeBytes: integer("file_size_bytes"),

    // Decision & timestamps
    decisionReason: text("decision_reason"),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("expenses_status_idx").on(table.status),
    index("expenses_submitted_by_idx").on(table.submittedById),
    index("expenses_reviewed_by_idx").on(table.reviewedById),
    index("expenses_bill_date_idx").on(table.billDate),
    index("expenses_status_bill_date_idx").on(table.status, table.billDate),
    index("expenses_submitted_by_submitted_at_idx").on(
      table.submittedById,
      table.submittedAt
    ),
  ]
);

export const expenseAuditLogs = pgTable(
  "expense_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    action: auditActionEnum("action").notNull(),
    changes: jsonb("changes").$type<Record<string, unknown>>().notNull().default({}),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("audit_logs_expense_idx").on(table.expenseId)]
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(1),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("rate_limits_reset_at_idx").on(table.resetAt)]
);

export const billExtractions = pgTable(
  "bill_extractions",
  {
    fileKey: text("file_key").primaryKey(),
    uploadedById: uuid("uploaded_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    aiStatus: aiStatusEnum("ai_status").notNull(),
    billDate: date("bill_date"),
    vendorName: text("vendor_name"),
    amountPaise: bigint("amount_paise", { mode: "number" }),
    suggestedCategories: jsonb("suggested_categories")
      .$type<string[]>()
      .notNull()
      .default([]),
    aiError: text("ai_error"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("bill_extractions_uploaded_by_idx").on(table.uploadedById),
    index("bill_extractions_expires_at_idx").on(table.expiresAt),
  ]
);
