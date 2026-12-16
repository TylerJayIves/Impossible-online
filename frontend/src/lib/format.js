/** Formats an amount as pounds, e.g. 2700 -> "£2,700". */
export const money = (n) => `£${Number(n || 0).toLocaleString("en-GB")}`;
