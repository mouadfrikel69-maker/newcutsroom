import { spawn } from "node:child_process";

export interface PythonCommand {
  command: string;
  prefix: string[];
}

export function pythonCandidates(
  platform: NodeJS.Platform = process.platform,
  env: Record<string, string | undefined> = process.env,
): PythonCommand[] {
  const list: PythonCommand[] = [];
  if (env.PYTHON_BIN) list.push({ command: env.PYTHON_BIN, prefix: [] });
  if (platform === "win32") {
    list.push({ command: "python", prefix: [] });
    list.push({ command: "py", prefix: ["-3"] });
    list.push({ command: "python3", prefix: [] });
  } else {
    list.push({ command: "python3", prefix: [] });
    list.push({ command: "python", prefix: [] });
  }
  return list;
}

function probe(candidate: PythonCommand, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(candidate.command, [...candidate.prefix, ...args], {
        stdio: "ignore",
        windowsHide: true,
      });
    } catch {
      done(false);
      return;
    }
    const timer = setTimeout(() => {
      child.kill();
      done(false);
    }, 8000);
    child.on("error", () => {
      clearTimeout(timer);
      done(false);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      done(code === 0);
    });
  });
}

const cache = new Map<string, Promise<PythonCommand | null>>();

export function findPython(moduleName?: string): Promise<PythonCommand | null> {
  const key = moduleName || "";
  const existing = cache.get(key);
  if (existing) return existing;
  const pending = (async () => {
    const args = moduleName ? ["-c", `import ${moduleName}`] : ["-c", "pass"];
    for (const candidate of pythonCandidates()) {
      if (await probe(candidate, args)) return candidate;
    }
    return null;
  })();
  cache.set(key, pending);
  return pending;
}

export function findExecutable(command: string, args: string[]): Promise<boolean> {
  return probe({ command, prefix: [] }, args);
}

export function missingPythonMessage(packageName?: string): string {
  const install = packageName ? ` then run: pip install ${packageName}` : "";
  if (process.platform === "win32") {
    return `Python 3 was not found. Install it from https://www.python.org/downloads/ (tick "Add python.exe to PATH"),${install}`;
  }
  return `Python 3 was not found. Install python3 with pip,${install}`;
}
