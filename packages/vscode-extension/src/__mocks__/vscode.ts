/**
 * Mock for the 'vscode' module used in tests.
 * Provides just enough API surface for unit tests to run outside VS Code.
 */
import { vi } from "vitest";

export const window = {
  showInputBox: vi.fn(),
  showQuickPick: vi.fn(),
  showInformationMessage: vi.fn(),
  showErrorMessage: vi.fn(),
  showWarningMessage: vi.fn(),
  createStatusBarItem: vi.fn(() => ({
    show: vi.fn(),
    dispose: vi.fn(),
    text: "",
    tooltip: "",
    command: "",
    backgroundColor: undefined,
  })),
  createTerminal: vi.fn(() => ({
    sendText: vi.fn(),
    show: vi.fn(),
  })),
  createWebviewPanel: vi.fn(() => ({
    reveal: vi.fn(),
    onDidDispose: vi.fn(),
    webview: { html: "" },
  })),
  withProgress: vi.fn((_opts: any, fn: any) => fn()),
  onDidChangeActiveTextEditor: vi.fn(() => ({ dispose: vi.fn() })),
  registerTreeDataProvider: vi.fn(),
};

export const workspace = {
  getConfiguration: vi.fn(() => ({
    get: vi.fn((_key: string, def: any) => def),
  })),
  workspaceFolders: [] as any[],
  onDidChangeWorkspaceFolders: vi.fn(() => ({ dispose: vi.fn() })),
  openTextDocument: vi.fn(),
};

export const commands = {
  registerCommand: vi.fn((_id: string, _handler: any) => ({ dispose: vi.fn() })),
};

export const languages = {
  registerHoverProvider: vi.fn(() => ({ dispose: vi.fn() })),
};

export const StatusBarAlignment = { Left: 1 } as const;
export const ProgressLocation = { Notification: 1 } as const;
export const ViewColumn = { Beside: 2 } as const;
export const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 } as const;
export const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 } as const;

export class ThemeIcon {
  constructor(public id: string) {}
}

export class Range {
  constructor(
    public startLine: number,
    public startCharacter: number,
    public endLine: number,
    public endCharacter: number,
  ) {}
}

export class Position {
  constructor(public line: number, public character: number) {}
}

export class Diagnostic {
  constructor(public range: Range, public message: string, public severity: number) {}
}

export class Hover {
  constructor(public contents: any) {}
}

export class MarkdownString {
  constructor(public value: string) {}
}

export class TreeItem {
  label: string;
  description?: string;
  iconPath?: any;
  command?: any;
  contextValue?: string;
  collapsibleState?: number;

  constructor(label: string, collapsibleState?: number) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}

export class EventEmitter {
  event = vi.fn();
  fire = vi.fn();
}

export const Uri = {
  joinPath: vi.fn((..._args: any[]) => ({ fsPath: "/mock/path" })),
  parse: vi.fn((s: string) => ({ fsPath: s, toString: () => s })),
};

export class Disposable {
  constructor(public dispose: () => void = () => {}) {}
}

export const CancellationToken = {
  None: { isCancellationRequested: false, onCancellationRequested: vi.fn() },
};

export class CancellationTokenSource {
  token = CancellationToken.None;
  cancel = vi.fn();
  dispose = vi.fn();
}
