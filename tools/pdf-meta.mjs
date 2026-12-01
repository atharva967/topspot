// Sets a PDF's document properties (title, subject, keywords/tags, author) so they show in file properties,
// PDF readers and search. Usage: node tools/pdf-meta.mjs FILE.pdf --title "..." --subject "..." --tags "a,b"
import { readFileSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";

const [file, ...rest] = process.argv.slice(2);
const opt = (name) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : "";
};

const pdf = await PDFDocument.load(readFileSync(file), { updateMetadata: false });
pdf.setTitle(`TopSpot · ${opt("title")}`, { showInWindowTitleBar: true });
pdf.setSubject(opt("subject"));
pdf.setKeywords(["TopSpot", ...opt("tags").split(",").map((t) => t.trim()).filter(Boolean)]);
pdf.setAuthor("TechnoTribes");
pdf.setCreator("TopSpot docs (tools/make-pdfs.ps1)");
pdf.setProducer("Microsoft Edge + pdf-lib");
pdf.setLanguage("en");
const now = new Date();
pdf.setCreationDate(now);
pdf.setModificationDate(now);
writeFileSync(file, await pdf.save());
console.log(`meta: ${file} · ${pdf.getPageCount()} pages`);
