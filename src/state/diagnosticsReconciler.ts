import { Severity } from '../protocol';
import { DiagnosticRecord, DiagnosticsState } from './model';

export interface DiagnosticInput {
  readonly startLine: number;
  readonly startCharacter: number;
  readonly endLine: number;
  readonly endCharacter: number;
  readonly message: string;
  readonly severity: Severity | undefined;
}

export interface UriDiagnosticsInput {
  readonly uri: string;
  readonly diagnostics: readonly DiagnosticInput[];
}

export type DiagnosticIndex = ReadonlyMap<
  string,
  ReadonlyMap<string, DiagnosticRecord>
>;

export interface DiagnosticReconciliation {
  readonly byUri: DiagnosticIndex;
  readonly diagnostics: DiagnosticsState;
  readonly added: readonly DiagnosticRecord[];
  readonly removed: readonly DiagnosticRecord[];
}

export function diagnosticId(uri: string, diagnostic: DiagnosticInput): string {
  const severity = diagnostic.severity;
  if (!severity) {
    throw new Error('unsupported diagnostics do not have stable product ids');
  }
  const value =
    `${uri}|${diagnostic.startLine}:${diagnostic.startCharacter}` +
    `-${diagnostic.endLine}:${diagnostic.endCharacter}|${diagnostic.message}|${severity}`;
  let hash = 5381;
  for (let i = 0; i < value.length; i++) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

export function reconcileDiagnostics(
  previous: DiagnosticIndex,
  updates: readonly UriDiagnosticsInput[]
): DiagnosticReconciliation {
  const byUri = new Map(previous);
  for (const update of updates) {
    const records = new Map<string, DiagnosticRecord>();
    for (const diagnostic of update.diagnostics) {
      if (!diagnostic.severity) {
        continue;
      }
      const id = diagnosticId(update.uri, diagnostic);
      records.set(id, { id, severity: diagnostic.severity });
    }
    if (records.size === 0) {
      byUri.delete(update.uri);
    } else {
      byUri.set(update.uri, records);
    }
  }

  const before = flatten(previous);
  const current = flatten(byUri);
  const added = [...current.values()].filter((record) => !before.has(record.id));
  const removed = [...before.values()].filter((record) => !current.has(record.id));
  let errors = 0;
  let warnings = 0;
  for (const record of current.values()) {
    if (record.severity === 'error') {
      errors++;
    } else {
      warnings++;
    }
  }

  return {
    byUri,
    diagnostics: { items: current, errors, warnings },
    added,
    removed,
  };
}

function flatten(index: DiagnosticIndex): Map<string, DiagnosticRecord> {
  const records = new Map<string, DiagnosticRecord>();
  for (const diagnostics of index.values()) {
    for (const [id, record] of diagnostics) {
      records.set(id, record);
    }
  }
  return records;
}
