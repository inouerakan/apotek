const messageOf = ({ valueMissing, typeMismatch }) =>
  valueMissing ? "Isian ini wajib diisi." : typeMismatch ? "Formatnya belum benar." : "Isian ini belum benar.";

/**
 * Pesan bawaan browser mengikuti bahasa Windows atau Android, sehingga bisa muncul dalam bahasa Inggris.
 * Pesan pengganti dilepas pada ketikan atau klik berikutnya, supaya isian yang diisi lewat tombol (misalnya
 * "Uang pas") tidak tetap dianggap salah.
 */
export function translateValidation() {
  const translated = new Set();
  const release = () => {
    for (const field of translated) field.setCustomValidity("");
    translated.clear();
  };
  for (const type of ["input", "keydown", "click"]) document.addEventListener(type, release, true);
  document.addEventListener(
    "invalid",
    ({ target }) => {
      if (target.validity.customError) return;
      target.setCustomValidity(messageOf(target.validity));
      translated.add(target);
    },
    true
  );
}
