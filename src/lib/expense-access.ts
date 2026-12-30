import type { ExpenseStatus, UserRole } from "@/db/schema";
import type { SessionUser } from "@/lib/auth-helpers";

export interface ExpenseAccessRow {
  submittedById: string;
  submittedByRole: UserRole;
  reviewedById: string | null;
  status: ExpenseStatus;
}

/**
 * Determines whether the authenticated user is allowed to view an expense record
 * or obtain a signed URL for its attached bill file.
 *
 * - MANAGER: always true (including DELETED records for audit).
 * - DIRECTOR: own non-DELETED bills OR any APPROVED company bill.
 * - ASSISTANT: own non-DELETED bills, PENDING Director bills, OR non-DELETED Director
 *   bills they personally reviewed. Never DELETED bills.
 */
export function canViewExpense(
  user: SessionUser,
  expense: ExpenseAccessRow
): boolean {
  if (user.role === "MANAGER") {
    return true;
  }

  // Deleted records are visible only to the Financial Manager
  if (expense.status === "DELETED") {
    return false;
  }

  if (user.role === "DIRECTOR") {
    return expense.submittedById === user.id || expense.status === "APPROVED";
  }

  // ASSISTANT
  if (expense.submittedById === user.id) {
    return true;
  }

  if (expense.submittedByRole === "DIRECTOR") {
    if (expense.status === "PENDING") {
      return true;
    }
    if (expense.reviewedById === user.id) {
      return true;
    }
  }

  return false;
}
