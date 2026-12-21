import { formatLkr } from "../../frontend/app/lib/public-ticketing";

export function MoneyAmount({ amount }: { amount: number }) {
  const formattedAmount = new Intl.NumberFormat("en-US").format(amount);
  return (
    <span className="money-amount">
      <span className="currency-prefix">LKR</span>
      {formattedAmount}
    </span>
  );
}