const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatDateDDMMYYYY(dateInput: Date | string): string {
  const d = new Date(dateInput);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
}

export function formatDateShort(dateInput: Date | string): string {
  const d = new Date(dateInput);
  const day = d.getDate();
  const month = MONTHS_SHORT[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatDateDayMonth(dateInput: Date | string): string {
  const d = new Date(dateInput);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function formatExpiryMMYYYY(dateInput: Date | string): string {
  const d = new Date(dateInput);
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${month}/${d.getFullYear()}`;
}

export function formatExpiryMMYY(dateInput: Date | string): string {
  const d = new Date(dateInput);
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = String(d.getFullYear()).slice(-2);
  return `${month}/${year}`;
}

export function formatDateTimeCompact(dateInput: Date | string): string {
  const d = new Date(dateInput);
  const day = d.getDate();
  const month = MONTHS_SHORT[d.getMonth()];
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${day} ${month}, ${hours}:${minutes}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-IN").format(n);
}

export function formatRs(amount: number | string, withPrefix: boolean = true): string {
  const num = typeof amount === "string" ? Number(amount) : amount;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
  return withPrefix ? `Rs. ${formatted}` : formatted;
}
