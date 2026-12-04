import { formatLkr } from "../lib/public-ticketing";

export function MoneyAmount({ amount }: { amount: number }) {
  const formattedAmount = new Intl.NumberFormat("en-US").format(amount);

  return (
    <strong className="money-figure" aria-label={formatLkr(amount)}>
      <span className="currency-prefix">LKR</span>
      <span className="money-amount">{formattedAmount}</span>
    </strong>
  );
}
