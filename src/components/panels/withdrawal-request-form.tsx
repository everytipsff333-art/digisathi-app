"use client";

import { useState } from "react";
import { requestPayout } from "@/app/actions";
import { FormSubmitButton } from "@/components/panels/form-submit-button";

export function WithdrawalRequestForm({
  idempotencyKey,
}: {
  idempotencyKey: string;
}) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [method, setMethod] = useState<"UPI" | "BANK">("UPI");

  return (
    <form action={requestPayout}>
      <input name="idempotencyKey" type="hidden" value={idempotencyKey} />
      <label className="check-option withdrawal-acknowledgement">
        <input
          checked={acknowledged}
          name="acknowledge"
          onChange={(event) => setAcknowledged(event.currentTarget.checked)}
          required
          type="checkbox"
        />
        I confirm these payout details and understand that DigiSathi records
        payments but does not transfer money.
      </label>

      {acknowledged ? (
        <div className="withdrawal-fields">
          <label className="field-label">
            Payout method
            <select
              className="form-control"
              name="method"
              onChange={(event) =>
                setMethod(event.currentTarget.value as "UPI" | "BANK")
              }
              value={method}
            >
              <option value="UPI">UPI</option>
              <option value="BANK">Bank account</option>
            </select>
          </label>
          {method === "UPI" ? (
            <label className="field-label">
              UPI ID
              <input
                autoComplete="off"
                className="form-control"
                maxLength={120}
                name="upiId"
                required
              />
            </label>
          ) : (
            <div className="form-grid two-columns">
              <label className="field-label">
                Account holder name
                <input
                  autoComplete="name"
                  className="form-control"
                  maxLength={120}
                  name="accountHolderName"
                  required
                />
              </label>
              <label className="field-label">
                Bank name
                <input
                  autoComplete="organization"
                  className="form-control"
                  maxLength={120}
                  name="bankName"
                  required
                />
              </label>
              <label className="field-label">
                Account number
                <input
                  autoComplete="off"
                  className="form-control"
                  inputMode="numeric"
                  maxLength={24}
                  name="accountNumber"
                  pattern="[0-9]{6,24}"
                  required
                />
              </label>
              <label className="field-label">
                IFSC code
                <input
                  autoComplete="off"
                  className="form-control"
                  maxLength={11}
                  name="ifscCode"
                  required
                />
              </label>
            </div>
          )}
          <label className="field-label">
            Amount (INR)
            <input
              className="form-control"
              inputMode="decimal"
              max="1000000000"
              min="0.01"
              name="amount"
              placeholder="0.00"
              required
              step="0.01"
              type="number"
            />
          </label>
          <div className="form-actions">
            <FormSubmitButton>Submit withdrawal request</FormSubmitButton>
          </div>
        </div>
      ) : null}
    </form>
  );
}
