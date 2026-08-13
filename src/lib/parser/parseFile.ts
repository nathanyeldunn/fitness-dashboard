import ExcelJS from "exceljs";
import { detectWorkbook } from "./detect";
import type { WorkbookProposal } from "./types";

export interface ParsedWorkbook {
  workbook: ExcelJS.Workbook;
  proposal: WorkbookProposal;
}

export async function parseWorkbookFile(file: File): Promise<ParsedWorkbook> {
  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const proposal = detectWorkbook(workbook, file.name);
  return { workbook, proposal };
}
