/** Skala sumbu dari 0 dengan langkah bulat 1, 2, atau 5 kali pangkat sepuluh. */
export function axisTicks(max) {
  const top = Math.max(4, max);
  const rough = top / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= rough);
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, index) => index * step);
}

/** Garis halus lewat setiap titik [x, y], tanpa melampaui nilai tertinggi dan terendahnya. */
export const smoothPath = (points) =>
  points
    .map(([x, y], index) => {
      if (index === 0) return `M${x} ${y}`;
      const [fromX, fromY] = points[index - 1];
      const middle = (fromX + x) / 2;
      return `C${middle} ${fromY} ${middle} ${y} ${x} ${y}`;
    })
    .join("");

/** Warna melekat pada obatnya: yang masih tampil tetap memakai warnanya, yang baru mengambil warna yang kosong. */
export function assignSlots(previous, ids, count) {
  const kept = new Map(ids.filter((id) => previous.has(id)).map((id) => [id, previous.get(id)]));
  const taken = new Set(kept.values());
  const free = Array.from({ length: count }, (_, slot) => slot).filter((slot) => !taken.has(slot));
  return new Map(ids.map((id) => [id, kept.get(id) ?? free.shift()]));
}
