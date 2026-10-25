// Runs Windows PowerShell hidden, without the learner's profile or execution policy: the Office PDF export and the
// folder picker both go through here.
import { execFile } from "node:child_process";

// A run that failed: what it wrote to stderr, and whether it was stopped for taking too long.
export class PowerShellError extends Error {
  constructor(
    message: string,
    readonly stderr: string,
    readonly timedOut: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export type PowerShellOptions = {
  // Past this the run is stopped and counts as failed.
  timeoutMs: number;
  // A single-threaded apartment, which Windows dialogs need.
  sta?: boolean;
};

// Runs PowerShell with `args` after its own switches (`-File <script> …` or `-EncodedCommand <base64>`), and gives
// its stdout, or rejects with a PowerShellError.
export function runPowerShell(args: string[], { timeoutMs, sta = false }: PowerShellOptions): Promise<string> {
  const switches = ["-NoProfile", "-NonInteractive", ...(sta ? ["-STA"] : []), "-ExecutionPolicy", "Bypass"];
  return new Promise((resolveRun, reject) => {
    execFile(
      "powershell.exe",
      [...switches, ...args],
      { encoding: "utf8", timeout: timeoutMs, windowsHide: true },
      (error, stdout, stderr) => {
        if (error === null) resolveRun(stdout);
        else
          reject(new PowerShellError(stderr.trim() || error.message, stderr, error.killed === true, { cause: error }));
      },
    );
  });
}

// A script given inline, encoded as PowerShell's -EncodedCommand expects: UTF-16LE, then base64.
export function encodedCommand(script: string): string[] {
  return ["-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")];
}
