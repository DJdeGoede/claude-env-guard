import type { EngineInterface, Register } from 'claude-code'

const TEMPLATE = /\.(example|sample|template|dist|defaults)$/

const SECRET_NAMES = new Set(['credentials.json', '.credentials.json', 'token.json', 'notebook_secret'])

export function isSecretFile(path: string): boolean {
  const name = path.replace(/["']/g, '').split('/').pop() ?? ''
  if (TEMPLATE.test(name)) {
    return false
  }
  return SECRET_NAMES.has(name) || /^\.env(\..+)?$/.test(name) || /^[\w.-]+\.env$/.test(name)
}

// Commands that only check, create or copy a file, without printing it.
const HARMLESS = new Set(['ls', 'test', '[', '[[', 'stat', 'touch', 'cp', 'chmod'])

export function findBashLeak(command: string): string | undefined {
  for (const segment of command.split(/&&|\|\||[;|\n]|\$\(/)) {
    const words = segment.trim().split(/\s+/).filter(Boolean)
    const secretWords = words.filter((w, i) => {
      const prev = words[i - 1]
      if (prev === '--env-file' || w.startsWith('--env-file=')) {
        return false
      }
      return isSecretFile(w.replace(/^[<>]+/, ''))
    })
    if (secretWords.length === 0) {
      continue
    }
    const cmd = words.find(w => !/^\w+=/.test(w) && w !== 'sudo') ?? ''
    if (HARMLESS.has(cmd)) {
      continue
    }
    if (cmd === 'git' && words[1] !== 'add') {
      continue
    }
    return secretWords[0]
  }
  return undefined
}

async function stagedSecretFiles($: EngineInterface, command: string): Promise<string[]> {
  const cwd = await $.session.cwd()
  const lists = [['git', 'diff', '--cached', '--name-only']]
  if (/\s(-a|--all|-[a-zA-Z]*a[a-zA-Z]*)(\s|$)/.test(command)) {
    lists.push(['git', 'diff', '--name-only'])
  }
  const found: string[] = []
  for (const argv of lists) {
    const ran = await $.process.run(argv, { cwd, timeoutMs: 5000 })
    if (ran.exitCode === 0) {
      found.push(...ran.stdout.split('\n').filter(isSecretFile))
    }
  }
  return found
}

function refuse($: EngineInterface, what: string) {
  $.ui.toast(`env-guard blocked ${what}`)
  return {
    deny:
      `${$.plugin.name}: ${what}. This user keeps secrets in .env files and in credentials.json, .credentials.json, token.json and notebook_secret, which Claude must never read, change or commit. ` +
      'Use or edit a template such as .env.example instead, or ask the user to make the change in that file themselves.',
  }
}

export const register: Register = on => {
  on('tool.call', { tool: 'Read' }, ($, e, next) =>
    isSecretFile(e.file_path) ? refuse($, `Read on ${e.file_path}`) : next(e),
  ).catch(($, e, next) => (next.called ? next(e) : refuse($, 'the call: the guard failed')))

  on('tool.call', { tool: 'Edit' }, ($, e, next) =>
    isSecretFile(e.file_path) ? refuse($, `Edit on ${e.file_path}`) : next(e),
  ).catch(($, e, next) => (next.called ? next(e) : refuse($, 'the call: the guard failed')))

  on('tool.call', { tool: 'Write' }, ($, e, next) =>
    isSecretFile(e.file_path) ? refuse($, `Write on ${e.file_path}`) : next(e),
  ).catch(($, e, next) => (next.called ? next(e) : refuse($, 'the call: the guard failed')))

  on('tool.call', { tool: 'NotebookEdit' }, ($, e, next) =>
    isSecretFile(e.notebook_path) ? refuse($, `NotebookEdit on ${e.notebook_path}`) : next(e),
  ).catch(($, e, next) => (next.called ? next(e) : refuse($, 'the call: the guard failed')))

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const leak = findBashLeak(e.command)
    if (leak !== undefined) {
      return refuse($, `a command touching ${leak}`)
    }
    if (/(^|[\s;&|(])git\s+commit\b/.test(e.command)) {
      const staged = await stagedSecretFiles($, e.command)
      if (staged.length > 0) {
        return refuse($, `a commit that includes ${staged.join(', ')} (unstage it with git restore --staged and add it to .gitignore)`)
      }
    }
    return next(e)
  }).catch(($, e, next) => (next.called ? next(e) : refuse($, 'the command: the guard failed')))
}
