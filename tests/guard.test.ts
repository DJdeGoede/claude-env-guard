import { expect, test } from 'claude-code/testing'

import { findBashLeak, isSecretFile } from '../hooks/register'

test('secret env files are recognised, templates are not', () => {
  for (const p of ['.env', '/repo/.env', '.env.local', '.env.production', 'prod.env', '".env"']) {
    expect(isSecretFile(p)).toBe(true)
  }
  for (const p of ['.env.example', '.env.sample', '.env.template', 'src/env.py', '.envrc', '.venv', 'environment.yml']) {
    expect(isSecretFile(p)).toBe(false)
  }
})

test('other secret files are recognised, look-alikes are not', () => {
  for (const p of [
    'credentials.json',
    '/repo/credentials.json',
    '~/.claude/.credentials.json',
    'token.json',
    '/home/u/.local/share/jupyter/notebook_secret',
  ]) {
    expect(isSecretFile(p)).toBe(true)
  }
  for (const p of ['credentials.json.example', 'credentials.py', 'tokens.json', 'token.py', 'notebook_secret.md']) {
    expect(isSecretFile(p)).toBe(false)
  }
})

test('bash commands that print or stage other secret files are caught, harmless ones pass', () => {
  for (const cmd of ['cat credentials.json', 'cat ~/.claude/.credentials.json', 'git add token.json', 'jq . token.json']) {
    expect(findBashLeak(cmd)).toBeDefined()
  }
  for (const cmd of ['ls -la credentials.json token.json', 'git rm --cached token.json', 'test -f ~/.claude/.credentials.json']) {
    expect(findBashLeak(cmd)).toBeUndefined()
  }
})

test('Read on token.json is denied', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  on('ui.toast', () => ({ value: undefined }))
  const denied = await $.tool.call({ tool: 'Read', file_path: '/repo/token.json' })
  expect(denied.deny).toContain('token.json')
})

test('bash commands that print or stage .env are caught', () => {
  for (const cmd of [
    'cat .env',
    'grep KEY .env.local',
    'cd bookcli && head -5 .env',
    'git add .env',
    'git add -f .env.production',
    'source .env && echo $TOKEN',
    'python x.py < .env',
  ]) {
    expect(findBashLeak(cmd)).toBeDefined()
  }
})

test('harmless commands pass', () => {
  for (const cmd of [
    'cat .env.example',
    'cp .env.example .env',
    'ls -la .env',
    'test -f .env && echo yes',
    'uv run --env-file .env pytest',
    'docker compose --env-file=.env up -d',
    'git status',
    'git rm --cached .env',
    'echo ok',
  ]) {
    expect(findBashLeak(cmd)).toBeUndefined()
  }
})

test('Read on .env is denied, on .env.example allowed', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  on('ui.toast', () => ({ value: undefined }))
  const denied = await $.tool.call({ tool: 'Read', file_path: '/repo/.env' })
  expect(denied.deny).toContain('.env')
  const allowed = await $.tool.call({ tool: 'Read', file_path: '/repo/.env.example' })
  expect(allowed.deny).toBeUndefined()
})

test('a commit with a staged .env is denied', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('process.run', () => ({
    value: { exitCode: 0, stdout: 'app.py\n.env\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  const ran = await $.tool.call({ tool: 'Bash', command: 'git commit -m "wip"' })
  expect(ran.deny).toContain('.env')
})

test('a clean commit runs', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('process.run', () => ({
    value: { exitCode: 0, stdout: 'app.py\n.env.example\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  const ran = await $.tool.call({ tool: 'Bash', command: 'git commit -m "wip"' })
  expect(ran.deny).toBeUndefined()
})
