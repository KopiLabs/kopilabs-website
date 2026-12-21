// Money is kept in cents; this is how it reads on screen ("$225.50").
export const money = (cents: number) => `$${(cents / 100).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
