'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {paymentRequest} from '@/services/paymentApi'

const bankOptions = ['Bank of Ceylon', "People's Bank", 'Commercial Bank', 'Hatton National Bank', 'Sampath Bank', 'Seylan Bank', 'National Savings Bank', 'DFCC Bank', 'Nations Trust Bank'];

const emptyForm = {
  holder: '',
  bank: '',
  branch: '',
  accountNumber: '',
  confirmAccountNumber: '',
};

const fieldIds = {
  holder: 'holder',
  bank: 'bank',
  branch: 'branch',
  accountNumber: 'account-number',
  confirmAccountNumber: 'confirm-account-number',
};

type FormField = keyof typeof emptyForm;
type FormErrors = Partial<Record<FormField, string>>;

const inputClass = 'w-full p-3 border rounded-sm text-sm';
const labelClass = 'block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2';
const errorClass = 'text-xs text-red-600 mt-1';
const focusClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600';

export default function PayoutAccountPage() {
  type Account={account_holder:string;bank_name:string;is_active:boolean}
 const [account,setAccount]=useState<Account>()
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 useEffect(()=>{const ctrl=new AbortController()
 paymentRequest<Account[]>('vendor/payouts/accounts',{signal:ctrl.signal}).then(rows=>setAccount(rows.find(x=>x.is_active)??rows[0])).catch(e=>{if(!ctrl.signal.aborted)setError(e.message)})
 return ()=>ctrl.abort()},[])
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const failed=!!error

  useEffect(() => {
    if (!toast) return;

    const timeout = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timeout);
  }, [toast]);

  function updateField(field: FormField, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function inputProps(field: FormField) {
    const id = fieldIds[field];
    const invalid = Boolean(errors[field]);
    const descriptions = [
      field === 'accountNumber' ? 'account-number-help' : '',
      invalid ? `${id}-error` : '',
    ].filter(Boolean).join(' ');

    return {
      id,
      autoComplete: 'off',
      className: `${inputClass} ${invalid
        ? 'border-red-500 focus:outline-2 focus:outline-offset-2 focus:outline-red-500'
        : `border-line focus:border-green-500 ${focusClass}`}`,
      value: form[field],
      'aria-invalid': invalid,
      'aria-describedby': descriptions || undefined,
    };
  }

  async function saveAccount() {
 if(busy)return
    const { bank, accountNumber, confirmAccountNumber } = form;
    const holder = form.holder.trim();
    const branch = form.branch.trim();
    const nextErrors: FormErrors = {
      holder: holder.length < 3 ? 'Enter the account holder name' : undefined,
      bank: bankOptions.includes(bank) ? undefined : 'Choose a bank',
      branch: branch ? undefined : 'Enter the branch name',
      accountNumber: /^[0-9]{6,20}$/.test(accountNumber) ? undefined : 'Enter a valid account number (6 to 20 digits)',
      confirmAccountNumber: accountNumber === confirmAccountNumber ? undefined : 'Account numbers do not match',
    };
    const firstInvalid = (Object.keys(nextErrors) as FormField[]).find((field) => nextErrors[field]);

    if (firstInvalid) {
      setErrors(nextErrors);
      document.getElementById(fieldIds[firstInvalid])?.focus();
      return;
    }

    setBusy(true)
 try{
 const row=await paymentRequest<Account>('vendor/payouts/accounts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({bank,holder,reference:JSON.stringify({branch,accountNumber})})})
 setAccount(row);setForm(emptyForm);setErrors({});setError('')
 setToast({title:'Account submitted',message:'Verification is pending.'})
 }catch(e){setError(e instanceof Error?e.message:'Submission failed')}
 finally{setBusy(false)}
  }

  return (
    <div className="max-w-6xl mx-auto p-6 bg-page">
      <header className="mb-6">
        <Link href="/vendor/payouts" className={`text-sm text-ink-600 hover:text-ink-900 ${focusClass}`}>
          ← Payouts
        </Link>
        <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1 mt-3">Payout account</h1>
        <p className="text-sm text-ink-600">
          Submit your payout account for verification.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="min-w-0 lg:col-span-2 space-y-4">
          {failed ? (
            <p className="p-4 bg-red-50 border border-red-100 rounded-sm text-xs text-red-700 leading-relaxed" role="alert">
              {error}
            </p>
          ) : (
            <p className="p-4 bg-green-50 border border-green-100 rounded-sm text-xs text-green-700" role="status">
              {account?.is_active?'Your payout account is active.':account?'Verification pending.':'A verified bank account is required for payouts.'}
            </p>
          )}

          <form
            className="bg-white p-6 rounded-sm shadow-sm border border-line space-y-4"
            aria-labelledby="update-bank-account"
            onSubmit={(event) => {
              event.preventDefault();
              saveAccount();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.target instanceof HTMLInputElement) {
                event.preventDefault();
                event.currentTarget.requestSubmit();
              }
            }}
          >
            <h2 id="update-bank-account" className="font-serif font-bold text-lg text-ink-900">Update bank account</h2>

            <div>
              <label htmlFor="holder" className={labelClass}>Account holder name</label>
              <input {...inputProps('holder')} type="text" onChange={(event) => updateField('holder', event.target.value)} />
              {errors.holder && <p id="holder-error" className={errorClass} role="alert">{errors.holder}</p>}
            </div>

            <div>
              <label htmlFor="bank" className={labelClass}>Bank</label>
              <select {...inputProps('bank')} onChange={(event) => updateField('bank', event.target.value)}>
                <option value="" disabled>Choose a bank</option>
                {bankOptions.map((bank) => <option key={bank} value={bank}>{bank}</option>)}
              </select>
              {errors.bank && <p id="bank-error" className={errorClass} role="alert">{errors.bank}</p>}
            </div>

            <div>
              <label htmlFor="branch" className={labelClass}>Branch</label>
              <input {...inputProps('branch')} type="text" onChange={(event) => updateField('branch', event.target.value)} />
              {errors.branch && <p id="branch-error" className={errorClass} role="alert">{errors.branch}</p>}
            </div>

            <div>
              <label htmlFor="account-number" className={labelClass}>Account number</label>
              <input {...inputProps('accountNumber')} type="text" inputMode="numeric"
                onChange={(event) => updateField('accountNumber', event.target.value)} />
              {errors.accountNumber && <p id="account-number-error" className={errorClass} role="alert">{errors.accountNumber}</p>}
              <p id="account-number-help" className="mt-1 text-xs text-ink-500">Your account number stays hidden after saving.</p>
            </div>

            <div>
              <label htmlFor="confirm-account-number" className={labelClass}>Confirm account number</label>
              <input {...inputProps('confirmAccountNumber')} type="text" inputMode="numeric"
                onChange={(event) => updateField('confirmAccountNumber', event.target.value)} />
              {errors.confirmAccountNumber && <p id="confirm-account-number-error" className={errorClass} role="alert">{errors.confirmAccountNumber}</p>}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-end">
              <Link href="/vendor/payouts" className={`px-5 py-2.5 border border-gray-300 text-gray-700 font-medium hover:bg-gray-50 transition-colors text-sm rounded-sm text-center ${focusClass}`}>
                Cancel
              </Link>
              <button type="button" disabled={busy} onClick={saveAccount} className={`px-5 py-2.5 bg-green-600 text-white font-medium hover:bg-[var(--color-primary-pressed)] transition-colors text-sm rounded-sm ${focusClass}`}>
                Save account
              </button>
            </div>
          </form>
        </div>

        <div className="min-w-0 space-y-4">
          <section className="bg-white p-6 rounded-sm shadow-sm border border-line">
            <h2 className="font-serif font-bold text-lg text-ink-900 mb-4">Current account</h2>
            <dl className="space-y-3 break-words text-sm text-ink-900">
              <div><dt className="text-xs text-ink-500">Account holder</dt><dd>{account?.account_holder??"—"}</dd></div>
              <div><dt className="text-xs text-ink-500">Bank</dt><dd>{account?.bank_name??"—"}</dd></div>
              <div><dt className="text-xs text-ink-500">Branch</dt><dd>Private</dd></div>
              <div><dt className="text-xs text-ink-500">Account number</dt><dd className="font-mono">Hidden</dd></div>
            </dl>
            <span className={`mt-4 inline-block px-2.5 py-1 border rounded-full text-[10px] font-medium ${
              failed ? 'bg-red-50 text-red-700 border-red-100' : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}>
              {account?.is_active?'Active':account?'Pending review':'No verified account'}
            </span>
          </section>

          <section className="bg-white p-6 rounded-sm shadow-sm border border-line">
            <h2 className="font-serif font-bold text-lg text-ink-900 mb-4">How payouts are released</h2>
            <ul className="space-y-2 text-xs text-ink-500">
              <li>Stage 1 · 20% after the client&apos;s card payment</li>
              <li>Stage 2 · 50% when you check in at the event</li>
              <li>Stage 3 · 30% after event completion</li>
              <li>Commission is shown on each released payout.</li>
            </ul>
          </section>
        </div>
      </div>

      {toast && (
        <div className="fixed top-6 right-6 left-6 sm:left-auto sm:max-w-sm z-50 rounded-sm shadow-sm px-4 py-3 text-sm flex items-start justify-between gap-3 bg-green-50 border border-green-100 text-green-600" role="status" aria-live="polite">
          <div className="min-w-0 break-words">
            <p className="font-bold">{toast.title}</p>
            <p>{toast.message}</p>
          </div>
          <button type="button" aria-label="Close message" className={`min-h-8 min-w-8 shrink-0 rounded-sm ${focusClass}`} onClick={() => setToast(null)}>✕</button>
        </div>
      )}
    </div>
  );
}
