/**
 * Pratinjau hitungan uang di layar. Server selalu menghitung ulang; ini hanya supaya angka di formulir sama
 * dengan hasil server: rupiah bulat, jumlah sampai 3 desimal, pembulatan setengah ke atas.
 */
const milli = (qty) => BigInt(Math.round(qty * 1000));
const roundHalfUp = (value, divisor) => Number((value * 2n + divisor) / (divisor * 2n));

/** jumlah x harga satuan */
export const multiplyQty = (qty, price) => roundHalfUp(milli(qty) * BigInt(price), 1000n);

/** nilai / jumlah; null bila jumlahnya nol */
export const perUnit = (amount, qty) => (qty > 0 ? roundHalfUp(BigInt(amount) * 1000n, milli(qty)) : null);
