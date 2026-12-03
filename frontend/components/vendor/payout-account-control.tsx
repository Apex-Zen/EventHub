"use client";

import { useEffect, useState, type FormEvent } from "react";

type PayoutAccount = {
  accountHolder: string;
  accountNumber: string;
  bank: string;
};

const ACCOUNT_STORAGE_KEY = "eventhub-payout-account";
const DEFAULT_ACCOUNT: PayoutAccount = {
  accountHolder: "Kasun Fernando",
  accountNumber: "",
  bank: "Commercial Bank",
};

function isPayoutAccount(value: unknown): value is PayoutAccount {
  if (typeof value !== "object" || value === null) return false;
  return (
    "accountHolder" in value &&
    typeof value.accountHolder === "string" &&
    "accountNumber" in value &&
    typeof value.accountNumber === "string" &&
    "bank" in value &&
    typeof value.bank === "string"
  );
}

export function PayoutAccountControl() {
  const [accountOpen, setAccountOpen] = useState(false);
  const [account, setAccount] = useState(DEFAULT_ACCOUNT);
  const [savedAccount, setSavedAccount] = useState<PayoutAccount | null>(null);
  const [accountMessage, setAccountMessage] = useState("");
  const [retryMessage, setRetryMessage] = useState("");

  useEffect(() => {
    try {
      const storedAccount = window.localStorage.getItem(ACCOUNT_STORAGE_KEY);
      if (!storedAccount) return;

      const parsedAccount: unknown = JSON.parse(storedAccount);
      if (!isPayoutAccount(parsedAccount)) {
        setAccountMessage("Saved payout account data is invalid. Please update it.");
        return;
      }

      setAccount(parsedAccount);
      setSavedAccount(parsedAccount);
    } catch (error) {
      console.error("Unable to load the saved payout account.", error);
      setAccountMessage("Unable to load the saved payout account.");
    }
  }, []);

  function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const updatedAccount: PayoutAccount = {
      accountHolder: String(formData.get("accountHolder")),
      accountNumber: String(formData.get("accountNumber")),
      bank: String(formData.get("bank")),
    };

    try {
      window.localStorage.setItem(
        ACCOUNT_STORAGE_KEY,
        JSON.stringify(updatedAccount),
      );
    } catch (error) {
      console.error("Unable to save the payout account.", error);
      setAccountMessage("Unable to save payout account changes. Please try again.");
      return;
    }

    setAccount(updatedAccount);
    setSavedAccount(updatedAccount);
    setAccountMessage("Payout account updated.");
    setRetryMessage("");
    setAccountOpen(false);
  }

  function retryFailedPayout() {
    if (!savedAccount) return;

    const accountDigits = savedAccount.accountNumber.replace(/\D/g, "");
    const accountEnding = accountDigits.slice(-4);
    const destination = accountEnding
      ? `${savedAccount.bank} account ending in ${accountEnding}`
      : `${savedAccount.bank} account`;
    setAccountMessage("");
    setRetryMessage(
      `Retry requested for Fonseka anniversary using ${savedAccount.accountHolder}'s ${destination}.`,
    );
  }

  return (
    <>
      <button
        className="outline-button"
        type="button"
        onClick={() => setAccountOpen(true)}
      >
        Payout account
      </button>

      {accountOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAccountOpen(false);
          }}
        >
          <section
            className="account-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-title"
          >
            <button
              className="dialog-close"
              type="button"
              onClick={() => setAccountOpen(false)}
              aria-label="Close dialog"
            >
              ×
            </button>
            <h2 id="account-title">Payout account</h2>
            <p>Manage the bank account used for your vendor payouts.</p>
            <form onSubmit={saveAccount}>
              <label>
                Account holder
                <input
                  name="accountHolder"
                  value={account.accountHolder}
                  onChange={(event) => {
                    setAccount({ ...account, accountHolder: event.target.value });
                    setSavedAccount(null);
                    setAccountMessage("");
                  }}
                  required
                />
              </label>
              <label>
                Bank account
                <input
                  name="accountNumber"
                  value={account.accountNumber}
                  onChange={(event) => {
                    setAccount({ ...account, accountNumber: event.target.value });
                    setSavedAccount(null);
                    setAccountMessage("");
                  }}
                  placeholder="Enter bank account number"
                  required
                />
              </label>
              <label>
                Bank
                <select
                  name="bank"
                  value={account.bank}
                  onChange={(event) => {
                    setAccount({ ...account, bank: event.target.value });
                    setSavedAccount(null);
                    setAccountMessage("");
                  }}
                >
                  <option>Commercial Bank</option>
                  <option>Bank of Ceylon</option>
                  <option>People&apos;s Bank</option>
                  <option>Other</option>
                </select>
              </label>
              <button className="primary-button" type="submit">
                Save payout account
              </button>
            </form>
          </section>
        </div>
      )}

      {accountMessage && <div className="toast" role="status">{accountMessage}</div>}
      {savedAccount && (
        <button className="text-button" type="button" onClick={retryFailedPayout}>
          Retry failed payout
        </button>
      )}
      {retryMessage && <div className="toast" role="status">{retryMessage}</div>}
    </>
  );
}
