import { ParserResult } from '../../parsers/types/parser-output.row';

export function buildParserAudit(
  result: ParserResult,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    parserId: result.parserId,
    parserVersion: result.parserVersion,
    periodKey: result.periodKey,
    rowCount: result.rowCount,
    totalAmount: result.totalAmount,
    failedRowCount: result.failedRows.length,
    failedRowSample: result.failedRows.slice(0, 5),
    hasSummaryOnly: Boolean(result.summaryPayload),
    ...extra,
  };
}
