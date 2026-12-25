import { MsDocWorkerClient } from "@file-viewer/doc";
import type { MsDocBlock, MsDocParseResult } from "@file-viewer/doc";
import { unzipSync, strFromU8 } from "fflate";
import type { ImportedText, SupportedTextFormat } from "../../domain/boardTypes";

const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;
const SUPPORTED_FORMATS = new Set<SupportedTextFormat>(["txt", "java", "md", "pdf", "docx", "doc"]);

function getFormat(fileName: string): SupportedTextFormat {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (!extension || !SUPPORTED_FORMATS.has(extension as SupportedTextFormat)) {
    throw new Error("Choose a TXT, Java, Markdown, PDF, DOCX, or DOC file.");
  }
  return extension as SupportedTextFormat;
}

function paragraphsFromBlocks(blocks: readonly MsDocBlock[]): string[] {
  const paragraphs: string[] = [];
  const visit = (block: MsDocBlock) => {
    if (block.type === "paragraph") {
      paragraphs.push(block.text);
      return;
    }
    if (block.type === "table") {
      for (const row of block.rows) {
        for (const cell of row.cells) {
          for (const nested of cell.blocks ?? cell.paragraphs) visit(nested);
        }
      }
    }
  };
  blocks.forEach(visit);
  return paragraphs;
}

async function extractLegacyDoc(file: File): Promise<string> {
  const worker = MsDocWorkerClient.create();
  try {
    const parsed: MsDocParseResult = await worker.parse(await file.arrayBuffer());
    const text = paragraphsFromBlocks(parsed.blocks).join("\n");
    if (!text.trim()) throw new Error("The DOC file did not contain readable text.");
    return text;
  } finally {
    worker.destroy();
  }
}

async function extractDocx(file: File): Promise<string> {
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const document = archive["word/document.xml"];
  if (!document) throw new Error("The DOCX file is missing its document body.");
  const xml = new DOMParser().parseFromString(strFromU8(document), "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("The DOCX document contains invalid XML.");
  const paragraphs = Array.from(xml.getElementsByTagNameNS("*", "p"));
  const text = paragraphs.map((paragraph) => {
    const parts: string[] = [];
    for (const node of Array.from(paragraph.getElementsByTagNameNS("*", "*"))) {
      switch (node.localName) {
        case "t":
          parts.push(node.textContent ?? "");
          break;
        case "tab":
          parts.push("\t");
          break;
        case "br":
          parts.push("\n");
          break;
      }
    }
    return parts.join("");
  }).join("\n");
  if (!text.trim()) throw new Error("The DOCX file did not contain readable text.");
  return text;
}

async function extractPdf(file: File): Promise<string> {
  const [{ getDocument, GlobalWorkerOptions }, workerModule] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.mjs?url"),
  ]);
  GlobalWorkerOptions.workerSrc = workerModule.default;
  const loadingTask = getDocument({ data: await file.arrayBuffer() });
  const document = await loadingTask.promise;
  const pages: string[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(
        content.items
          .flatMap((item) => "str" in item ? [item.str] : [])
          .join(" "),
      );
    }
  } finally {
    await loadingTask.destroy();
  }
  const text = pages.join("\n\n");
  if (!text.trim()) throw new Error("The PDF file did not contain readable text.");
  return text;
}

export async function importTextDocument(file: File): Promise<ImportedText> {
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error("The selected document is larger than 50 MB.");
  const format = getFormat(file.name);
  let text: string;
  switch (format) {
    case "txt":
    case "java":
    case "md":
      text = await file.text();
      break;
    case "pdf":
      text = await extractPdf(file);
      break;
    case "docx":
      text = await extractDocx(file);
      break;
    case "doc":
      text = await extractLegacyDoc(file);
      break;
  }
  if (!text.trim()) throw new Error("The selected document is empty.");
  return { text, sourceName: file.name, format };
}
