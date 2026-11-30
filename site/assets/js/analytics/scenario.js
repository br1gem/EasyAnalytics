export function scenario(total, target, income) {
  if (!(total.visits > 0) || !Number.isFinite(target) || target < 0 || target > 100) return null;
  // Preserve the decimal rate at half-booking boundaries (e.g. 250 × 64.6%).
  const [mantissa, exponent = '0'] = String(target).split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  const denominator = 100n * 10n ** BigInt(fraction.length - Number(exponent));
  const numerator = BigInt(total.visits) * BigInt(whole + fraction);
  const projected = Number((2n * numerator + denominator) / (2n * denominator));
  const delta = projected - total.confirmed_bookings;
  const validIncome = Number.isFinite(income) && income >= 0 && income <= 1_000_000;
  return { projected, delta, revenue: validIncome ? projected * income : null, revenueDelta: validIncome ? delta * income : null };
}
