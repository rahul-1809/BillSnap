import { describe, expect, it } from "vitest";
import { canViewExpense, type ExpenseAccessRow } from "@/lib/expense-access";
import type { SessionUser } from "@/lib/auth-helpers";

const director: SessionUser = {
  id: "dir-1",
  name: "Director One",
  email: "director@granford.test",
  role: "DIRECTOR",
};

const manager: SessionUser = {
  id: "mgr-1",
  name: "Manager One",
  email: "manager@granford.test",
  role: "MANAGER",
};

const assistant1: SessionUser = {
  id: "asst-1",
  name: "Assistant One",
  email: "asst1@granford.test",
  role: "ASSISTANT",
};

const assistant2: SessionUser = {
  id: "asst-2",
  name: "Assistant Two",
  email: "asst2@granford.test",
  role: "ASSISTANT",
};

function makeExpense(overrides: Partial<ExpenseAccessRow>): ExpenseAccessRow {
  return {
    submittedById: director.id,
    submittedByRole: "DIRECTOR",
    reviewedById: null,
    status: "PENDING",
    ...overrides,
  };
}

describe("canViewExpense", () => {
  it("allows MANAGER to view any expense including DELETED", () => {
    expect(
      canViewExpense(manager, makeExpense({ status: "PENDING" }))
    ).toBe(true);
    expect(
      canViewExpense(
        manager,
        makeExpense({
          submittedById: assistant1.id,
          submittedByRole: "ASSISTANT",
          status: "DELETED",
        })
      )
    ).toBe(true);
  });

  it("denies ASSISTANT viewing another assistant's bill", () => {
    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: assistant2.id,
          submittedByRole: "ASSISTANT",
          status: "PENDING",
        })
      )
    ).toBe(false);
  });

  it("allows ASSISTANT viewing their own bill in non-DELETED statuses", () => {
    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: assistant1.id,
          submittedByRole: "ASSISTANT",
          status: "PENDING",
        })
      )
    ).toBe(true);
    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: assistant1.id,
          submittedByRole: "ASSISTANT",
          status: "SENT_BACK",
        })
      )
    ).toBe(true);
    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: assistant1.id,
          submittedByRole: "ASSISTANT",
          status: "DELETED",
        })
      )
    ).toBe(false);
  });

  it("denies ASSISTANT viewing any DELETED bill", () => {
    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: director.id,
          submittedByRole: "DIRECTOR",
          reviewedById: assistant1.id,
          status: "DELETED",
        })
      )
    ).toBe(false);
  });

  it("allows ASSISTANT viewing Director's PENDING bill", () => {
    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: director.id,
          submittedByRole: "DIRECTOR",
          status: "PENDING",
        })
      )
    ).toBe(true);
  });

  it("allows ASSISTANT viewing Director's APPROVED bill they reviewed", () => {
    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: director.id,
          submittedByRole: "DIRECTOR",
          reviewedById: assistant1.id,
          status: "APPROVED",
        })
      )
    ).toBe(true);
  });

  it("denies ASSISTANT viewing Director's APPROVED bill reviewed by Manager or another assistant", () => {
    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: director.id,
          submittedByRole: "DIRECTOR",
          reviewedById: manager.id,
          status: "APPROVED",
        })
      )
    ).toBe(false);

    expect(
      canViewExpense(
        assistant1,
        makeExpense({
          submittedById: director.id,
          submittedByRole: "DIRECTOR",
          reviewedById: assistant2.id,
          status: "APPROVED",
        })
      )
    ).toBe(false);
  });

  it("allows DIRECTOR viewing Manager's APPROVED bill and own bills (non-DELETED)", () => {
    expect(
      canViewExpense(
        director,
        makeExpense({
          submittedById: manager.id,
          submittedByRole: "MANAGER",
          status: "APPROVED",
        })
      )
    ).toBe(true);

    expect(
      canViewExpense(
        director,
        makeExpense({
          submittedById: director.id,
          submittedByRole: "DIRECTOR",
          status: "SENT_BACK",
        })
      )
    ).toBe(true);
  });

  it("denies DIRECTOR viewing Assistant's PENDING bill or DELETED bills", () => {
    expect(
      canViewExpense(
        director,
        makeExpense({
          submittedById: assistant1.id,
          submittedByRole: "ASSISTANT",
          status: "PENDING",
        })
      )
    ).toBe(false);

    expect(
      canViewExpense(
        director,
        makeExpense({
          submittedById: manager.id,
          submittedByRole: "MANAGER",
          status: "DELETED",
        })
      )
    ).toBe(false);

    expect(
      canViewExpense(
        director,
        makeExpense({
          submittedById: director.id,
          submittedByRole: "DIRECTOR",
          status: "DELETED",
        })
      )
    ).toBe(false);
  });
});
