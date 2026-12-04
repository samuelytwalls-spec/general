// Compound interest and loan amortization. Rates are annual percentages.

/**
 * Compound growth with an optional contribution at the end of each month.
 * Compounding `perYear` times a year is applied monthly through the equivalent monthly rate.
 * Returns { balance, contributions, interest, rows: [{ year, contributions, interest, balance }] }.
 */
export function compound({ principal, rate, years, perYear = 12, monthly = 0 }) {
  const im = (1 + rate / 100 / perYear) ** (perYear / 12) - 1;
  const months = Math.round(years * 12);
  let balance = principal, contributions = principal, yearInterest = 0, yearContrib = 0;
  const rows = [];
  for (let m = 1; m <= months; m++) {
    const i = balance * im;
    balance += i + monthly; contributions += monthly; yearInterest += i; yearContrib += monthly;
    if (m % 12 === 0 || m === months) {
      rows.push({ year: Math.ceil(m / 12), contributions: yearContrib, interest: yearInterest, balance });
      yearInterest = yearContrib = 0;
    }
  }
  return { balance, contributions, interest: balance - contributions, rows };
}

/** Level monthly payment for a loan; a 0% rate splits the amount evenly. */
export function monthlyPayment(amount, rate, years) {
  const r = rate / 1200, n = Math.round(years * 12);
  return r === 0 ? amount / n : amount * r / (1 - (1 + r) ** -n);
}

/**
 * Amortization schedule with an optional extra principal payment each month.
 * Returns { payment, rows: [{ month, payment, principal, interest, balance }], totalInterest, totalPaid, months }.
 */
export function amortize({ amount, rate, years, extra = 0 }) {
  const payment = monthlyPayment(amount, rate, years), r = rate / 1200, n = Math.round(years * 12);
  const rows = [];
  let balance = amount, totalInterest = 0, totalPaid = 0;
  for (let month = 1; balance > 1e-6 && month <= n; month++) {
    const interest = balance * r;
    const principal = Math.min(payment + extra - interest, balance);
    balance -= principal;
    if (balance < 0.005) balance = 0;
    totalInterest += interest; totalPaid += principal + interest;
    rows.push({ month, payment: principal + interest, principal, interest, balance });
  }
  return { payment, rows, totalInterest, totalPaid, months: rows.length };
}

/** Group monthly amortization rows into years: [{ year, payment, principal, interest, balance }]. */
export function yearly(rows) {
  const out = [];
  for (const r of rows) {
    const y = Math.ceil(r.month / 12);
    const o = out[y - 1] ||= { year: y, payment: 0, principal: 0, interest: 0, balance: 0 };
    o.payment += r.payment; o.principal += r.principal; o.interest += r.interest; o.balance = r.balance;
  }
  return out;
}
