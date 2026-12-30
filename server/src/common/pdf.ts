import pdfmake from "pdfmake";
import roboto from "pdfmake/fonts/Roboto.js";

const fontFiles = new Set<string>(Object.values(roboto.Roboto));

pdfmake.setFonts(roboto);
// Isi dokumen berasal dari pengguna: PDF tidak boleh membuka URL atau berkas apa pun selain fon.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((file) => fontFiles.has(file));

export { pdfmake };

/** Tinta yang sama dengan tampilan aplikasi. */
export const INK = "#141416";
export const MUTED = "#5C5C61";
