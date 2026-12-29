import { isAndroid, isTauriRuntime } from "./runtime";

const PX_TO_MM = 25.4 / 96;

/** WebView Android tidak punya window.print(); di sana dokumen dibagikan sebagai PDF. */
export const canPrint = () => typeof window.print === "function" && !(isTauriRuntime() && isAndroid());

/**
 * Mencetak satu dokumen. Salinannya diletakkan di #print-portal-root, dan CSS print menyembunyikan yang lain.
 *
 * - `paper: "A4"` atau `"A4 landscape"`: margin halaman 0, supaya browser tidak punya tempat untuk mencetak tanggal,
 *   judul, dan alamat aplikasi. Jarak tepinya ada di .print-letter; bagian <thead> dokumen berulang di setiap halaman.
 * - `paper: 58 | 80`: kertas gulung selebar itu (mm), dengan tinggi mengikuti isi struk.
 */
export function printDocument(node, paper) {
  const portal = document.createElement("div");
  portal.id = "print-portal-root";
  portal.append(node.cloneNode(true));

  const pageRule = document.createElement("style");
  pageRule.textContent =
    typeof paper === "string"
      ? `@page { size: ${paper}; margin: 0; }`
      : `@page { size: ${paper}mm ${Math.ceil(node.offsetHeight * PX_TO_MM) + 6}mm; margin: 0; }`;

  document.body.append(portal);
  document.head.append(pageRule);
  document.body.classList.add("printing-document");

  return new Promise((resolve) => {
    const cleanUp = () => {
      window.removeEventListener("afterprint", cleanUp);
      document.body.classList.remove("printing-document");
      portal.remove();
      pageRule.remove();
      resolve();
    };
    window.addEventListener("afterprint", cleanUp);
    window.print();
  });
}
