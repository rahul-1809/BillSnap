import { describe, expect, it } from "vitest";
import type {
  AiStatus,
  AuditAction,
  ExpenseStatus,
  UserRole,
} from "@/db/schema";
import type { SessionUser } from "@/lib/auth-helpers";
import { normalizeCategoryKey } from "@/lib/expense-schemas";
import {
  reviewExpenseWithStore,
  resubmitExpenseWithStore,
  softDeleteExpenseWithStore,
  type ExpenseRecord,
  type ExpenseStore,
  type ExpenseWithSubmitter,
} from "@/lib/expenses";

const DIRECTOR: SessionUser = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Vikram Director",
  email: "director@granford.test",
  role: "DIRECTOR",
};

const MANAGER: SessionUser = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Meera Manager",
  email: "manager@granford.test",
  role: "MANAGER",
};

const ASSISTANT_A: SessionUser = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Anil Assistant",
  email: "anil@granford.test",
  role: "ASSISTANT",
};

const ASSISTANT_B: SessionUser = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Priya Assistant",
  email: "priya@granford.test",
  role: "ASSISTANT",
};

interface AuditEntry {
  expenseId: string;
  actorId: string;
  action: AuditAction;
  changes: Record<string, unknown>;
  reason: string | null;
}

interface CategoryEntry {
  name: string;
  normalizedKey: string;
  isDefault: boolean;
}

function createExpense(overrides: Partial<ExpenseRecord> = {}): ExpenseRecord {
  const now = new Date("2026-12-30T10:00:00Z");
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    submittedById: DIRECTOR.id,
    reviewedById: null,
    deletedById: null,
    status: "PENDING",
    hasBill: true,
    noBillReason: null,
    billDate: "2026-12-29",
    vendorName: "Hotel Supplies Co",
    amountPaise: 250000,
    category: "Food",
    notes: "Team lunch",
    aiStatus: "SUCCESS",
    aiBillDate: "2026-12-29",
    aiVendorName: "Hotel Supplies Co",
    aiAmountPaise: 250000,
    aiSuggestedCategories: ["Food"],
    aiError: null,
    fileKey: `bills/${DIRECTOR.id}/2026/12/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`,
    fileName: "lunch.jpg",
    fileMimeType: "image/jpeg",
    fileSizeBytes: 123456,
    decisionReason: null,
    submittedAt: now,
    reviewedAt: null,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createInMemoryStore(seed: {
  users?: Array<{ id: string; name: string; role: UserRole }>;
  expenses?: ExpenseRecord[];
  categories?: CategoryEntry[];
}) {
  const users = new Map<string, { id: string; name: string; role: UserRole }>(
    (seed.users ?? [DIRECTOR, MANAGER, ASSISTANT_A, ASSISTANT_B]).map((u) => [
      u.id,
      { id: u.id, name: u.name, role: u.role },
    ])
  );
  const expenses = new Map<string, ExpenseRecord>(
    (seed.expenses ?? []).map((e) => [e.id, { ...e }])
  );
  const categories: CategoryEntry[] = [
    ...(seed.categories ?? [
      { name: "Food", normalizedKey: "food", isDefault: true },
    ]),
  ];
  const auditLogs: AuditEntry[] = [];

  const store: ExpenseStore = {
    async findExpenseWithSubmitter(
      expenseId: string
    ): Promise<ExpenseWithSubmitter | null> {
      const row = expenses.get(expenseId);
      if (!row) return null;
      const submitter = users.get(row.submittedById);
      if (!submitter) return null;
      return { expense: { ...row }, submittedByRole: submitter.role };
    },

    async findUserNameById(userId: string): Promise<string | null> {
      return users.get(userId)?.name ?? null;
    },

    async updateIfStatus(
      expenseId: string,
      expectedStatus: ExpenseStatus,
      patch: Partial<ExpenseRecord>,
      requiredSubmittedById?: string
    ): Promise<ExpenseRecord | null> {
      const current = expenses.get(expenseId);
      if (!current) return null;
      if (current.status !== expectedStatus) return null;
      if (requiredSubmittedById && current.submittedById !== requiredSubmittedById) {
        return null;
      }
      const updated: ExpenseRecord = { ...current, ...patch };
      expenses.set(expenseId, updated);
      return { ...updated };
    },

    async promoteCategory(name: string): Promise<void> {
      const normalizedKey = normalizeCategoryKey(name);
      if (categories.some((c) => c.normalizedKey === normalizedKey)) {
        return;
      }
      categories.push({
        name: name.trim(),
        normalizedKey,
        isDefault: false,
      });
    },

    async insertAuditLog(entry: AuditEntry): Promise<void> {
      auditLogs.push({ ...entry });
    },
  };

  return { store, expenses, categories, auditLogs };
}

describe("reviewExpenseWithStore", () => {
  it("enforces first-reviewer-wins on concurrent review calls", async () => {
    const expense = createExpense();
    const { store, auditLogs } = createInMemoryStore({ expenses: [expense] });

    const [first, second] = await Promise.all([
      reviewExpenseWithStore(store, {
        expenseId: expense.id,
        actor: ASSISTANT_A,
        action: "APPROVE",
        fields: {
          billDate: "2026-12-29",
          vendorName: "Hotel Supplies Co",
          amountPaise: 250000,
          category: "Food",
        },
      }),
      reviewExpenseWithStore(store, {
        expenseId: expense.id,
        actor: MANAGER,
        action: "SEND_BACK",
        reason: "Photo is blurry",
      }),
    ]);

    const outcomes = [first, second];
    const winners = outcomes.filter((r) => r.ok);
    const losers = outcomes.filter((r) => !r.ok);

    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(losers[0]).toMatchObject({
      ok: false,
      code: "CONFLICT",
      message: "Already handled by Anil Assistant",
    });
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0].action).toBe("APPROVED");
  });

  it("deduplicates category on approve and promotes genuinely new category once", async () => {
    const exp1 = createExpense({ id: "10000000-0000-4000-8000-000000000001" });
    const exp2 = createExpense({ id: "10000000-0000-4000-8000-000000000002" });
    const { store, categories } = createInMemoryStore({
      expenses: [exp1, exp2],
    });

    const r1 = await reviewExpenseWithStore(store, {
      expenseId: exp1.id,
      actor: MANAGER,
      action: "APPROVE",
      fields: {
        billDate: "2026-12-29",
        amountPaise: 15000,
        category: "  food  ",
      },
    });
    expect(r1.ok).toBe(true);
    expect(categories.filter((c) => c.normalizedKey === "food")).toHaveLength(1);

    const r2 = await reviewExpenseWithStore(store, {
      expenseId: exp2.id,
      actor: MANAGER,
      action: "APPROVE",
      fields: {
        billDate: "2026-12-29",
        amountPaise: 42000,
        category: "Office supplies",
      },
    });
    expect(r2.ok).toBe(true);
    expect(
      categories.filter((c) => c.normalizedKey === "office supplies")
    ).toHaveLength(1);
  });

  it("rejects empty or whitespace reason for SEND_BACK and REJECT", async () => {
    const expense = createExpense();
    const { store, auditLogs } = createInMemoryStore({ expenses: [expense] });

    const sendBack = await reviewExpenseWithStore(store, {
      expenseId: expense.id,
      actor: MANAGER,
      action: "SEND_BACK",
      reason: "   ",
    });
    expect(sendBack).toMatchObject({ ok: false, code: "INVALID" });

    const reject = await reviewExpenseWithStore(store, {
      expenseId: expense.id,
      actor: MANAGER,
      action: "REJECT",
      reason: "",
    });
    expect(reject).toMatchObject({ ok: false, code: "INVALID" });
    expect(auditLogs).toHaveLength(0);
  });

  it("keeps APPROVED expenses immutable via reviewExpense", async () => {
    const approved = createExpense({
      status: "APPROVED",
      reviewedById: MANAGER.id,
      reviewedAt: new Date("2026-12-30T10:05:00Z"),
    });
    const { store } = createInMemoryStore({ expenses: [approved] });

    const result = await reviewExpenseWithStore(store, {
      expenseId: approved.id,
      actor: MANAGER,
      action: "APPROVE",
      fields: {
        billDate: "2026-12-29",
        amountPaise: 99999,
        category: "Travel",
      },
    });

    expect(result).toMatchObject({
      ok: false,
      code: "CONFLICT",
      message: "Already handled by Meera Manager",
    });
  });

  it("blocks DIRECTOR from reviewing and blocks ASSISTANT from reviewing another Assistant's bill", async () => {
    const directorBill = createExpense({ submittedById: DIRECTOR.id });
    const assistantBill = createExpense({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      submittedById: ASSISTANT_A.id,
    });
    const { store } = createInMemoryStore({
      expenses: [directorBill, assistantBill],
    });

    const dirAttempt = await reviewExpenseWithStore(store, {
      expenseId: directorBill.id,
      actor: DIRECTOR,
      action: "APPROVE",
      fields: {
        billDate: "2026-12-29",
        amountPaise: 10000,
        category: "Food",
      },
    });
    expect(dirAttempt).toMatchObject({ ok: false, code: "FORBIDDEN" });

    const asstAttempt = await reviewExpenseWithStore(store, {
      expenseId: assistantBill.id,
      actor: ASSISTANT_B,
      action: "APPROVE",
      fields: {
        billDate: "2026-12-29",
        amountPaise: 10000,
        category: "Food",
      },
    });
    expect(asstAttempt).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});

describe("resubmitExpenseWithStore", () => {
  it("transitions SENT_BACK -> PENDING and preserves old fileKey in audit log when file is replaced", async () => {
    const oldKey = `bills/${DIRECTOR.id}/2026/12/11111111-1111-4111-8111-111111111112.jpg`;
    const newKey = `bills/${DIRECTOR.id}/2026/12/22222222-2222-4222-8222-222222222223.jpg`;
    const expense = createExpense({
      status: "SENT_BACK",
      submittedById: DIRECTOR.id,
      fileKey: oldKey,
      fileName: "blurry.jpg",
      decisionReason: "Please re-upload clearer photo",
    });
    const { store, auditLogs, expenses } = createInMemoryStore({
      expenses: [expense],
    });

    const result = await resubmitExpenseWithStore(store, {
      expenseId: expense.id,
      actor: DIRECTOR,
      fields: {
        category: "Food",
        notes: "Uploaded clearer copy",
      },
      file: {
        fileKey: newKey,
        fileName: "clear.jpg",
        fileMimeType: "image/jpeg",
        fileSizeBytes: 234567,
      },
      ai: {
        aiStatus: "SUCCESS" as AiStatus,
        aiBillDate: "2026-12-29",
        aiVendorName: "Hotel Supplies Co",
        aiAmountPaise: 260000,
        aiSuggestedCategories: ["Food"],
      },
    });

    expect(result.ok).toBe(true);
    expect(expenses.get(expense.id)?.status).toBe("PENDING");
    expect(expenses.get(expense.id)?.decisionReason).toBeNull();
    expect(expenses.get(expense.id)?.fileKey).toBe(newKey);
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0].action).toBe("RESUBMITTED");
    expect(auditLogs[0].changes).toMatchObject({
      fileKey: { before: oldKey, after: newKey },
      status: { before: "SENT_BACK", after: "PENDING" },
    });
  });

  it("rejects fileKey owned by another user", async () => {
    const expense = createExpense({
      status: "SENT_BACK",
      submittedById: DIRECTOR.id,
    });
    const { store } = createInMemoryStore({ expenses: [expense] });

    const result = await resubmitExpenseWithStore(store, {
      expenseId: expense.id,
      actor: DIRECTOR,
      fields: { category: "Food" },
      file: {
        fileKey: `bills/${ASSISTANT_A.id}/2026/12/22222222-2222-4222-8222-222222222223.jpg`,
        fileName: "other.jpg",
        fileMimeType: "image/jpeg",
        fileSizeBytes: 1000,
      },
    });

    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("rejects invalid calendar dates on resubmit", async () => {
    const expense = createExpense({
      status: "SENT_BACK",
      submittedById: ASSISTANT_A.id,
    });
    const { store } = createInMemoryStore({ expenses: [expense] });

    const badBillDate = await resubmitExpenseWithStore(store, {
      expenseId: expense.id,
      actor: ASSISTANT_A,
      fields: {
        billDate: "2026-02-30",
        amountPaise: 12000,
        category: "Food",
      },
    });
    expect(badBillDate).toMatchObject({ ok: false, code: "INVALID" });

    const badAiDate = await resubmitExpenseWithStore(store, {
      expenseId: expense.id,
      actor: ASSISTANT_A,
      fields: {
        billDate: "2026-02-28",
        amountPaise: 12000,
        category: "Food",
      },
      ai: {
        aiStatus: "SUCCESS",
        aiBillDate: "2026-02-30",
      },
    });
    expect(badAiDate).toMatchObject({ ok: false, code: "INVALID" });
  });

  it("allows staff to resubmit a no-bill expense with a newly attached bill and no noBillReason", async () => {
    const expense = createExpense({
      status: "SENT_BACK",
      submittedById: ASSISTANT_A.id,
      hasBill: false,
      noBillReason: "Lost receipt",
      fileKey: null,
      fileName: null,
      fileMimeType: null,
      fileSizeBytes: null,
    });
    const { store, expenses } = createInMemoryStore({ expenses: [expense] });

    const newKey = `bills/${ASSISTANT_A.id}/2026/12/33333333-3333-4333-8333-333333333334.pdf`;
    const result = await resubmitExpenseWithStore(store, {
      expenseId: expense.id,
      actor: ASSISTANT_A,
      fields: {
        billDate: "2026-12-29",
        amountPaise: 50000,
        category: "Travel",
        noBillReason: "",
      },
      file: {
        fileKey: newKey,
        fileName: "receipt.pdf",
        fileMimeType: "application/pdf",
        fileSizeBytes: 54321,
      },
    });

    expect(result.ok).toBe(true);
    expect(expenses.get(expense.id)?.status).toBe("PENDING");
    expect(expenses.get(expense.id)?.hasBill).toBe(true);
    expect(expenses.get(expense.id)?.fileKey).toBe(newKey);
  });

  it("rejects fileKey extension mismatch with fileMimeType on resubmit", async () => {
    const expense = createExpense({
      status: "SENT_BACK",
      submittedById: DIRECTOR.id,
    });
    const { store } = createInMemoryStore({ expenses: [expense] });

    const result = await resubmitExpenseWithStore(store, {
      expenseId: expense.id,
      actor: DIRECTOR,
      fields: { category: "Food" },
      file: {
        fileKey: `bills/${DIRECTOR.id}/2026/12/44444444-4444-4444-8444-444444444445.pdf`,
        fileName: "bill.jpg",
        fileMimeType: "image/jpeg",
        fileSizeBytes: 10000,
      },
    });

    expect(result).toMatchObject({ ok: false, code: "INVALID" });
  });
});

describe("softDeleteExpenseWithStore", () => {
  it("allows only MANAGER with a non-empty reason to soft-delete APPROVED expenses", async () => {
    const approved = createExpense({
      status: "APPROVED",
      reviewedById: MANAGER.id,
    });
    const { store, auditLogs, expenses } = createInMemoryStore({
      expenses: [approved],
    });

    const asstAttempt = await softDeleteExpenseWithStore(store, {
      expenseId: approved.id,
      actor: ASSISTANT_A,
      reason: "Entered twice",
    });
    expect(asstAttempt).toMatchObject({ ok: false, code: "FORBIDDEN" });

    const emptyReason = await softDeleteExpenseWithStore(store, {
      expenseId: approved.id,
      actor: MANAGER,
      reason: "   ",
    });
    expect(emptyReason).toMatchObject({ ok: false, code: "INVALID" });

    const success = await softDeleteExpenseWithStore(store, {
      expenseId: approved.id,
      actor: MANAGER,
      reason: "Duplicate entry; replaced with corrected bill",
    });
    expect(success.ok).toBe(true);
    expect(expenses.get(approved.id)?.status).toBe("DELETED");
    expect(expenses.get(approved.id)?.deletedById).toBe(MANAGER.id);
    expect(expenses.get(approved.id)?.decisionReason).toBe(
      "Duplicate entry; replaced with corrected bill"
    );
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0].action).toBe("DELETED");
  });
});
